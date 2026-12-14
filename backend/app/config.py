"""Application settings loaded from environment variables / .env file."""

from functools import cached_property

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Placeholder values shipped in defaults / .env.example files. The app refuses to
# start in production while any of these (or a short secret) is configured.
PLACEHOLDER_SECRET_KEYS: frozenset[str] = frozenset(
    {
        "dev-secret-key-change-in-production",
        "change-me-to-a-long-random-string",
        "change-me-to-a-long-random-secret",
        "your-secret-key-change-in-production",
        "change-me",
        "changeme",
        "secret",
    }
)
PLACEHOLDER_SALTS: frozenset[str] = frozenset(
    {"change-me", "change-me-to-a-random-salt", "changeme", "salt", ""}
)
MIN_SECRET_KEY_LENGTH = 32


class Settings(BaseSettings):
    """Typed application configuration."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "FeedbackHub"
    ENVIRONMENT: str = "development"

    # Database (SQLite fallback lets the app run without Postgres in local dev/tests)
    DATABASE_URL: str = "sqlite:///./feedbackhub.db"

    # Auth
    SECRET_KEY: str = "dev-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # Google OAuth
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:8000/api/v1/auth/google/callback"

    # OpenAI (empty key => sentiment analysis is skipped)
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    OPENAI_TIMEOUT_SECONDS: float = 20.0

    # Public links / QR codes
    FRONTEND_URL: str = "http://localhost:5173"
    IP_HASH_SALT: str = "change-me"

    # CORS: comma-separated extra origins (FRONTEND_URL is always allowed)
    CORS_ORIGINS: str = "http://localhost:5173,http://localhost:3000"

    # Rate limits (slowapi syntax)
    RATE_LIMIT_AUTH: str = "5/minute"
    # Generous default: a whole venue on shared Wi-Fi often appears as one public IP.
    RATE_LIMIT_PUBLIC_SUBMIT: str = "60/minute"
    RATE_LIMIT_ANALYZE: str = "10/minute"
    RATE_LIMIT_ENABLED: bool = True

    # Email (post-MVP)
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    EMAIL_FROM: str = "noreply@feedbackhub.app"

    # Uploads (post-MVP)
    UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_MB: int = 5

    @model_validator(mode="after")
    def _reject_placeholder_secrets_in_production(self) -> "Settings":
        """Refuse to start in production with placeholder or weak secrets."""
        if self.ENVIRONMENT.lower() != "production":
            return self
        key = self.SECRET_KEY.strip()
        if key.lower() in PLACEHOLDER_SECRET_KEYS or len(key) < MIN_SECRET_KEY_LENGTH:
            raise ValueError(
                "SECRET_KEY must be a random value of at least "
                f"{MIN_SECRET_KEY_LENGTH} characters in production (placeholder detected)"
            )
        if self.IP_HASH_SALT.strip().lower() in PLACEHOLDER_SALTS:
            raise ValueError("IP_HASH_SALT must be changed from its placeholder value in production")
        return self

    @property
    def is_production(self) -> bool:
        """True when ENVIRONMENT is production."""
        return self.ENVIRONMENT.lower() == "production"

    @cached_property
    def allowed_origins(self) -> list[str]:
        """CORS origins: FRONTEND_URL plus any configured extras, de-duplicated."""
        origins = [self.FRONTEND_URL, *[o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]]
        return list(dict.fromkeys(origins))

    @property
    def google_oauth_enabled(self) -> bool:
        """True when Google OAuth credentials are configured."""
        return bool(self.GOOGLE_CLIENT_ID and self.GOOGLE_CLIENT_SECRET)

    @property
    def openai_enabled(self) -> bool:
        """True when an OpenAI API key is configured."""
        return bool(self.OPENAI_API_KEY)

    @property
    def is_sqlite(self) -> bool:
        """True when running against SQLite."""
        return self.DATABASE_URL.startswith("sqlite")


settings = Settings()
