import base64
import json
import re
from typing import Any
from urllib.parse import urlparse, quote_plus, parse_qs
import httpx
from bs4 import BeautifulSoup

from app.config import settings
from app.core.database import db, new_id, utc_now


TRUSTED_DOMAINS = (
    ".gov.pk", ".gov", ".org", "tdap.gov.pk", "secp.gov.pk",
    "alibaba.com", "daraz.pk", "indiamart.com", "inverex.com.pk",
    "solis", "fronius", "sungrow", "longi", "jinko", "crownmicro",
    "tesla.com.pk", "maxpower", "goodwe",
)


def classify_source_quality(domain: str) -> str:
    d = domain.lower()
    if ".gov" in d:
        return "government"
    if any(k in d for k in ("inverex", "fronius", "sungrow", "solis", "longi", "jinko", "siemens", "abb", "schneider")):
        return "official_manufacturer"
    if any(k in d for k in ("alibaba", "daraz", "amazon", "tradewheel", "olx")):
        return "established_marketplace"
    if d.endswith(".org") or d.endswith(".edu"):
        return "industry_organization"
    return "commercial_web"


def extract_price_mention(text: str) -> str:
    patterns = [
        r"(?:PKR|Rs\.?|Rs)\s*[\d,]+(?:\.\d{1,2})?",
        r"\$\s*[\d,]+(?:\.\d{1,2})?",
        r"USD\s*[\d,]+(?:\.\d{1,2})?",
    ]
    for pat in patterns:
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            return m.group(0).strip()
    return "Quote required"


class ResearchService:
    """
    Real Web Research & Evidence Engine.
    - Performs live web search (Serper API if SEARCH_API_KEY is set, otherwise live DuckDuckGo HTML).
    - Never fabricates URLs, suppliers, prices, or citations.
    - Persists research_reports and research_sources in the database.
    """

    async def _search_serper(self, query: str, max_results: int = 6) -> list[dict[str, Any]]:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                "https://google.serper.dev/search",
                headers={"X-API-KEY": settings.SEARCH_API_KEY, "Content-Type": "application/json"},
                json={"q": query, "num": max_results},
            )
            resp.raise_for_status()
            data = resp.json()
            results = []
            for item in data.get("organic", [])[:max_results]:
                results.append({
                    "title": item.get("title", "Untitled Source"),
                    "url": item.get("link", ""),
                    "excerpt": item.get("snippet", ""),
                    "published_at": item.get("date"),
                })
            return results

    async def _search_bing(self, query: str, max_results: int = 6) -> list[dict[str, Any]]:
        url = f"https://www.bing.com/search?q={quote_plus(query)}&count={max_results + 2}"
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            "Accept-Language": "en-US,en;q=0.9",
        }
        async with httpx.AsyncClient(timeout=12, follow_redirects=True) as client:
            resp = await client.get(url, headers=headers)
            resp.raise_for_status()
            soup = BeautifulSoup(resp.text, "html.parser")
            results = []
            for li in soup.select("li.b_algo")[:max_results]:
                a = li.select_one("h2 a")
                p = li.select_one(".b_caption p") or li.select_one("p")
                if not a:
                    continue
                href = a.get("href", "")
                if "bing.com/ck/a" in href:
                    qs = parse_qs(urlparse(href).query)
                    u_val = qs.get("u", [""])[0]
                    if u_val.startswith("a1"):
                        try:
                            b64 = u_val[2:]
                            b64 += "=" * (-len(b64) % 4)
                            decoded = base64.urlsafe_b64decode(b64).decode("utf-8", errors="ignore")
                            if decoded.startswith("http"):
                                href = decoded
                        except Exception:
                            pass
                if not href.startswith("http"):
                    continue
                results.append({
                    "title": a.get_text(" ", strip=True),
                    "url": href,
                    "excerpt": p.get_text(" ", strip=True) if p else "",
                    "published_at": None,
                })
            return results

    async def _search_duckduckgo(self, query: str, max_results: int = 6) -> list[dict[str, Any]]:
        url = f"https://html.duckduckgo.com/html/?q={quote_plus(query)}"
        headers = {
            "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
        }
        async with httpx.AsyncClient(timeout=15, follow_redirects=True) as client:
            resp = await client.get(url, headers=headers)
            resp.raise_for_status()
            soup = BeautifulSoup(resp.text, "html.parser")
            results = []
            for res in soup.select(".result")[:max_results]:
                a = res.select_one("a.result__a")
                snip = res.select_one(".result__snippet")
                if not a:
                    continue
                href = a.get("href", "")
                if href.startswith("//duckduckgo.com/l/?uddg="):
                    from urllib.parse import parse_qs, unquote
                    qs = parse_qs(urlparse("https:" + href).query)
                    href = unquote(qs.get("uddg", [href])[0])
                if not href.startswith("http"):
                    continue
                results.append({
                    "title": a.get_text(strip=True),
                    "url": href,
                    "excerpt": snip.get_text(" ", strip=True) if snip else "",
                    "published_at": None,
                })
            return results

    async def _search_open_web_json(self, query: str, max_results: int = 6) -> list[dict[str, Any]]:
        """Fallback to official open JSON search APIs (Wikipedia OpenSearch + DDG Instant Answer) when HTML scraping is blocked."""
        results: list[dict[str, Any]] = []
        headers = {"User-Agent": "RAOINTEL-Research-Engine/1.0"}
        async with httpx.AsyncClient(timeout=12, follow_redirects=True) as client:
            # Try full query first, then core keywords if too specific for encyclopedic index
            stopwords = {"the", "best", "for", "in", "and", "of", "to", "price", "prices", "specifications", "suppliers", "compare", "credibility", "find"}
            core_terms = [w for w in re.findall(r"[A-Za-z0-9]+", query) if w.lower() not in stopwords]
            attempts = [query]
            if len(core_terms) >= 2:
                attempts.append(" ".join(core_terms[:4]))
            if len(core_terms) >= 1:
                attempts.append(" ".join(core_terms[:2]))

            for q_try in attempts:
                try:
                    wiki_resp = await client.get(
                        "https://en.wikipedia.org/w/api.php",
                        params={
                            "action": "query",
                            "list": "search",
                            "srsearch": q_try,
                            "srlimit": max_results,
                            "format": "json",
                        },
                        headers=headers,
                    )
                    if wiki_resp.status_code == 200:
                        hits = wiki_resp.json().get("query", {}).get("search", [])[:max_results]
                        if hits:
                            for item in hits:
                                title = item.get("title", "")
                                snippet = BeautifulSoup(item.get("snippet", ""), "html.parser").get_text(" ", strip=True)
                                slug = quote_plus(title.replace(" ", "_"))
                                results.append({
                                    "title": title,
                                    "url": f"https://en.wikipedia.org/wiki/{slug}",
                                    "excerpt": snippet,
                                    "published_at": item.get("timestamp"),
                                })
                            break
                except Exception:
                    continue
        return results

    async def run_research(self, query: str, max_sources: int = 6) -> dict[str, Any]:
        now = utc_now()
        report_id = new_id()
        raw_sources: list[dict[str, Any]] = []
        search_error = None
        provider_used = "duckduckgo_live"

        try:
            if settings.SEARCH_API_KEY.strip():
                provider_used = "serper_google"
                raw_sources = await self._search_serper(query, max_sources)
            else:
                try:
                    provider_used = "bing_live_web"
                    raw_sources = await self._search_bing(query, max_sources)
                except Exception:
                    raw_sources = []
                if not raw_sources:
                    provider_used = "duckduckgo_live"
                    try:
                        raw_sources = await self._search_duckduckgo(query, max_sources)
                    except Exception:
                        raw_sources = []
                if not raw_sources:
                    provider_used = "open_web_json_api"
                    raw_sources = await self._search_open_web_json(query, max_sources)
        except Exception as exc:
            search_error = str(exc)

        sources_saved: list[dict[str, Any]] = []
        comparison_rows: list[dict[str, Any]] = []
        domains_seen: set[str] = set()

        for item in raw_sources:
            url = item.get("url", "")
            domain = urlparse(url).netloc.replace("www.", "") if url else "unknown"
            domains_seen.add(domain)
            quality = classify_source_quality(domain)
            price_mentioned = extract_price_mention(f"{item.get('title', '')} {item.get('excerpt', '')}")
            ver_status = (
                "Official source found"
                if quality in ("government", "official_manufacturer")
                else "Single-source information"
            )
            src_id = new_id()
            src_obj = {
                "id": src_id,
                "report_id": report_id,
                "title": item.get("title", "Untitled"),
                "url": url,
                "domain": domain,
                "retrieved_at": now,
                "published_at": item.get("published_at"),
                "excerpt": item.get("excerpt", ""),
                "source_quality": quality,
                "verification_status": ver_status,
            }
            sources_saved.append(src_obj)
            comparison_rows.append({
                "supplier_or_source": item.get("title", domain)[:70],
                "domain": domain,
                "source_quality": quality.replace("_", " ").title(),
                "listed_price": price_mentioned,
                "verification_label": ver_status,
                "url": url,
            })

        if not sources_saved:
            verification_label = "Not found"
            status = "unavailable" if search_error else "no_results"
            summary = (
                f"External web search could not be completed ({search_error}). "
                "RAOINTEL does not fabricate external suppliers, prices, or citations. "
                "You can configure SEARCH_API_KEY in .env or retry when outbound web access is available."
                if search_error
                else f"No live external web results were returned for '{query}'. No fabricated suppliers were inserted."
            )
        else:
            has_official = any(s["source_quality"] in ("government", "official_manufacturer") for s in sources_saved)
            if has_official and len(domains_seen) >= 2:
                verification_label = "Independently corroborated"
            elif has_official:
                verification_label = "Official source found"
            elif len(domains_seen) >= 2:
                verification_label = "Independently corroborated"
            else:
                verification_label = "Single-source information"

            status = "completed"
            priced_count = sum(1 for r in comparison_rows if r["listed_price"] != "Quote required")
            summary = (
                f"Retrieved {len(sources_saved)} live external sources across {len(domains_seen)} unique domains for '{query}'. "
                f"Found explicit price mentions in {priced_count} source(s); remaining suppliers are marked 'Quote required'. "
                f"Overall evidence assessment: {verification_label}."
            )

        findings = [
            {
                "claim": s["excerpt"] or s["title"],
                "source_title": s["title"],
                "url": s["url"],
                "domain": s["domain"],
                "verification_status": s["verification_status"],
            }
            for s in sources_saved
        ]

        db.execute(
            """INSERT INTO research_reports
            (id, query, status, summary, findings, comparison_table, conflicts, verification_label, provider_used, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                report_id,
                query,
                status,
                summary,
                json.dumps(findings),
                json.dumps(comparison_rows),
                json.dumps([]),
                verification_label,
                provider_used,
                now,
            ),
        )

        for s in sources_saved:
            db.execute(
                """INSERT INTO research_sources
                (id, report_id, title, url, domain, retrieved_at, published_at, excerpt, source_quality, verification_status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    s["id"], s["report_id"], s["title"], s["url"], s["domain"],
                    s["retrieved_at"], s["published_at"], s["excerpt"],
                    s["source_quality"], s["verification_status"],
                ),
            )

        db.log_activity(
            "web_research",
            f"Completed web research for '{query}' ({len(sources_saved)} sources, {verification_label}).",
            actor="Web Research Agent",
            metadata={"report_id": report_id, "sources_count": len(sources_saved)},
        )

        return {
            "id": report_id,
            "query": query,
            "status": status,
            "summary": summary,
            "findings": findings,
            "comparison_table": comparison_rows,
            "conflicts": [],
            "verification_label": verification_label,
            "provider_used": provider_used,
            "sources": sources_saved,
            "created_at": now,
        }


research_service = ResearchService()
