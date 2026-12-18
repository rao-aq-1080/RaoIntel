from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BASE_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=[str(ROOT_DIR / ".env"), str(BASE_DIR / ".env")],
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Supabase PostgreSQL
    SUPABASE_URL: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""

    # Primary AI Provider: Groq
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "openai/gpt-oss-120b"

    # Fallback AI Provider: OpenRouter
    OPENROUTER_API_KEY: str = ""
    OPENROUTER_MODEL: str = "openrouter/free"

    # Provider Routing
    PRIMARY_PROVIDER: str = "groq"
    FALLBACK_PROVIDER: str = "openrouter"
    ENABLE_FALLBACK: bool = True
    LLM_TIMEOUT_SECONDS: int = 45
    LLM_MAX_RETRIES: int = 2

    # Web Research
    SEARCH_API_KEY: str = ""
    SEARCH_PROVIDER: str = "auto"

    # Application
    APP_ENV: str = "development"
    BACKEND_URL: str = "http://localhost:8000"
    FRONTEND_URL: str = "http://localhost:5173"
    MAX_UPLOAD_SIZE_MB: int = 20

    @property
    def is_supabase_configured(self) -> bool:
        return bool(self.SUPABASE_URL.strip() and self.SUPABASE_SERVICE_ROLE_KEY.strip())

    @property
    def is_groq_configured(self) -> bool:
        return bool(self.GROQ_API_KEY.strip())

    @property
    def is_openrouter_configured(self) -> bool:
        return bool(self.OPENROUTER_API_KEY.strip())


settings = Settings()
