import time
from dataclasses import dataclass, field
from typing import Any, Optional
import httpx

from app.config import settings


@dataclass
class ProviderHealth:
    name: str
    configured: bool
    healthy: bool = True
    total_calls: int = 0
    failed_calls: int = 0
    avg_latency_ms: float = 0.0
    last_error: Optional[str] = None
    last_checked: Optional[str] = None


@dataclass
class LLMResponse:
    content: str
    provider: str
    model: str
    latency_ms: int
    usage: dict[str, Any] = field(default_factory=dict)
    fallback_triggered: bool = False
    error: Optional[str] = None


class ProviderError(Exception):
    def __init__(self, message: str, error_type: str = "provider_error", retryable: bool = True):
        super().__init__(message)
        self.error_type = error_type
        self.retryable = retryable


class ProviderManager:
    """
    Centralized AI Provider Manager for RAOINTEL.
    - Primary: Groq
    - Fallback: OpenRouter
    - Tracks provider health, latency, usage, and handles automatic failover
      without switching providers for invalid user input or business-rule errors.
    """

    def __init__(self) -> None:
        self.primary_provider = settings.PRIMARY_PROVIDER
        self.fallback_provider = settings.FALLBACK_PROVIDER
        self.enable_fallback = settings.ENABLE_FALLBACK
        self.groq_model = settings.GROQ_MODEL
        self.openrouter_model = settings.OPENROUTER_MODEL

        self.health: dict[str, ProviderHealth] = {
            "groq": ProviderHealth(name="groq", configured=settings.is_groq_configured),
            "openrouter": ProviderHealth(name="openrouter", configured=settings.is_openrouter_configured),
        }

    def get_status(self) -> dict[str, Any]:
        return {
            "primary_provider": self.primary_provider,
            "fallback_provider": self.fallback_provider,
            "enable_fallback": self.enable_fallback,
            "models": {
                "groq": self.groq_model,
                "openrouter": self.openrouter_model,
            },
            "providers": {
                k: {
                    "name": v.name,
                    "configured": v.configured,
                    "healthy": v.healthy,
                    "total_calls": v.total_calls,
                    "failed_calls": v.failed_calls,
                    "avg_latency_ms": round(v.avg_latency_ms, 1),
                    "last_error": v.last_error,
                }
                for k, v in self.health.items()
            },
        }

    def update_config(
        self,
        primary_provider: Optional[str] = None,
        fallback_provider: Optional[str] = None,
        enable_fallback: Optional[bool] = None,
        groq_model: Optional[str] = None,
        openrouter_model: Optional[str] = None,
    ) -> dict[str, Any]:
        if primary_provider in ("groq", "openrouter"):
            self.primary_provider = primary_provider
        if fallback_provider in ("groq", "openrouter"):
            self.fallback_provider = fallback_provider
        if enable_fallback is not None:
            self.enable_fallback = enable_fallback
        if groq_model:
            self.groq_model = groq_model
        if openrouter_model:
            self.openrouter_model = openrouter_model
        return self.get_status()

    async def _call_provider(
        self,
        provider: str,
        messages: list[dict[str, str]],
        temperature: float = 0.2,
        max_tokens: int = 1400,
    ) -> LLMResponse:
        if provider == "groq":
            api_key = settings.GROQ_API_KEY
            model = self.groq_model
            url = "https://api.groq.com/openai/v1/chat/completions"
            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            }
        elif provider == "openrouter":
            api_key = settings.OPENROUTER_API_KEY
            model = self.openrouter_model
            url = "https://openrouter.ai/api/v1/chat/completions"
            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "HTTP-Referer": settings.FRONTEND_URL,
                "X-Title": "RAOINTEL Agentic BI Platform",
            }
        else:
            raise ProviderError(f"Unsupported provider: {provider}", "config_error", retryable=False)

        if not api_key or not api_key.strip():
            raise ProviderError(f"{provider} API key is not configured in .env", "not_configured", retryable=True)

        payload = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }

        h = self.health[provider]
        start = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=settings.LLM_TIMEOUT_SECONDS) as client:
                resp = await client.post(url, headers=headers, json=payload)

            latency_ms = int((time.perf_counter() - start) * 1000)
            if resp.status_code == 429:
                raise ProviderError(f"{provider} rate limit exceeded (429)", "rate_limit", retryable=True)
            if resp.status_code in (401, 403):
                raise ProviderError(f"{provider} authentication failed ({resp.status_code})", "auth_error", retryable=True)
            if resp.status_code >= 500:
                raise ProviderError(f"{provider} server error ({resp.status_code})", "server_error", retryable=True)
            if resp.status_code == 400:
                raise ProviderError(f"{provider} bad request: {resp.text[:200]}", "invalid_input", retryable=False)

            data = resp.json()
            content = data["choices"][0]["message"]["content"]
            usage = data.get("usage", {})

            h.total_calls += 1
            h.healthy = True
            h.last_error = None
            h.avg_latency_ms = (
                ((h.avg_latency_ms * (h.total_calls - 1)) + latency_ms) / h.total_calls
            )
            return LLMResponse(
                content=content,
                provider=provider,
                model=model,
                latency_ms=latency_ms,
                usage=usage,
            )
        except ProviderError as exc:
            h.failed_calls += 1
            h.healthy = False
            h.last_error = str(exc)
            raise
        except Exception as exc:
            h.failed_calls += 1
            h.healthy = False
            h.last_error = str(exc)
            raise ProviderError(f"{provider} request failed: {exc}", "network_error", retryable=True)

    async def complete(
        self,
        messages: list[dict[str, str]],
        temperature: float = 0.2,
        max_tokens: int = 1400,
    ) -> LLMResponse:
        """
        Execute completion using primary provider (Groq) with automatic fallback to OpenRouter.
        Raises ProviderError if all configured providers fail.
        """
        primary = self.primary_provider
        fallback = self.fallback_provider

        try:
            return await self._call_provider(primary, messages, temperature, max_tokens)
        except ProviderError as primary_err:
            if not primary_err.retryable:
                raise
            if not self.enable_fallback or fallback == primary:
                raise
            try:
                res = await self._call_provider(fallback, messages, temperature, max_tokens)
                res.fallback_triggered = True
                return res
            except ProviderError as fallback_err:
                raise ProviderError(
                    f"Both primary ({primary}: {primary_err}) and fallback ({fallback}: {fallback_err}) failed.",
                    error_type="all_providers_failed",
                    retryable=False,
                )


provider_manager = ProviderManager()
