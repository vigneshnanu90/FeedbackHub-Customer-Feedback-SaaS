"""FastAPI application entrypoint: middleware, exception handlers and router wiring."""

import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded

from app.config import settings
from app.exceptions import AppException
from app.rate_limit import limiter
from app.routers import analytics, auth, forms, public, responses, sentiment, sharing

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("app")

API_PREFIX = "/api/v1"


def rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    """Return 429 ``{"detail": ...}`` when a slowapi limit is hit."""
    logger.info("Rate limit exceeded for %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=429,
        content={"detail": f"Rate limit exceeded: {exc.detail}"},
        headers={"Retry-After": "60"},
    )


def app_exception_handler(request: Request, exc: AppException) -> JSONResponse:
    """Serialize ``AppException`` subclasses as ``{"detail": message, "code": CODE}``."""
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "code": exc.code})


def create_app() -> FastAPI:
    """Build and configure the FastAPI application."""
    # Interactive docs / OpenAPI schema are disabled in production to reduce attack surface.
    docs_enabled = not settings.is_production
    application = FastAPI(
        title=settings.APP_NAME,
        version="1.0.0",
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
    )

    application.state.limiter = limiter
    application.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)  # type: ignore[arg-type]
    application.add_exception_handler(AppException, app_exception_handler)  # type: ignore[arg-type]

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Content-Disposition"],
    )

    for module in (auth, forms, sharing, public, responses, sentiment, analytics):
        application.include_router(module.router, prefix=API_PREFIX)

    @application.get("/health", tags=["health"])
    def health() -> dict[str, str]:
        """Liveness probe."""
        return {"status": "healthy"}

    logger.info("%s started (environment=%s)", settings.APP_NAME, settings.ENVIRONMENT)
    return application


app = create_app()
