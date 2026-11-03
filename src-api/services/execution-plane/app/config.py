"""Application settings loaded from environment variables."""

from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="EXEC_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    internal_service_token: str = "dev-token"
    default_scenario: str = "success-realistic"
    log_level: str = "INFO"
    host: str = "0.0.0.0"
    port: int = 8001
    max_concurrent_records_per_run: int = 8
    feature_openrouter_model_matcher: bool = False
    openrouter_api_key: str | None = None
    openrouter_chat_url: str = "https://openrouter.ai/api/v1/chat/completions"
    openrouter_http_referer: str = "https://wisestackai.com"
    openrouter_app_title: str = "WiseStackAI Model Matcher"
    openrouter_timeout_ms: int = 60_000
    # Runtime jobs must select an adapter explicitly.  Production defaults to
    # live; tests and local fixtures opt into the deterministic test adapter.
    inference_mode: Literal["mock", "live"] = "live"
    agent_max_steps: int = 8
    synthesis_mode: Literal["mock", "live"] = "mock"
    job_database_url: str = "sqlite+aiosqlite:///./data/jobs.db"
    job_seal_key: str | None = None
    job_lease_seconds: int = 60
    # First try plus DEFAULT retries (2). Matches src/lib/job-retries.ts.
    unit_max_attempts: int = 3
    control_plane_url: str = ""
    callback_max_attempts: int = 8
    callback_poll_seconds: float = 1.0

    @classmethod
    def from_env(cls) -> "Settings":
        """Load settings, falling back to unprefixed env vars used by the web stack."""
        import os

        data: dict[str, object] = {}
        token = os.getenv("EXEC_INTERNAL_SERVICE_TOKEN") or os.getenv("INTERNAL_SERVICE_TOKEN")
        if token:
            data["internal_service_token"] = token
        scenario = os.getenv("EXEC_DEFAULT_SCENARIO") or os.getenv("MOCK_DEFAULT_SCENARIO")
        if scenario:
            data["default_scenario"] = scenario
        log_level = os.getenv("EXEC_LOG_LEVEL") or os.getenv("MOCK_LOG_LEVEL")
        if log_level:
            data["log_level"] = log_level
        host = os.getenv("EXEC_HOST") or os.getenv("MOCK_EXECUTION_PLANE_HOST")
        if host:
            data["host"] = host
        port_raw = os.getenv("EXEC_PORT") or os.getenv("MOCK_EXECUTION_PLANE_PORT")
        if port_raw:
            data["port"] = int(port_raw)
        flag = None
        for key in (
            "FEATURE_OPENROUTER_MODEL_MATCHER",
            "EXEC_FEATURE_OPENROUTER_MODEL_MATCHER",
            "FEATURE_OPENROUTER_TRIALS",
            "EXEC_FEATURE_OPENROUTER_TRIALS",
        ):
            if os.getenv(key) is not None:
                flag = os.getenv(key)
                break
        if flag is not None:
            data["feature_openrouter_model_matcher"] = flag in ("true", "1")
        api_key = os.getenv("EXEC_OPENROUTER_API_KEY") or os.getenv("OPENROUTER_API_KEY")
        if api_key:
            data["openrouter_api_key"] = api_key
        chat_url = os.getenv("EXEC_OPENROUTER_CHAT_URL") or os.getenv("OPENROUTER_CHAT_URL")
        if chat_url:
            data["openrouter_chat_url"] = chat_url
        referer = os.getenv("EXEC_OPENROUTER_HTTP_REFERER") or os.getenv(
            "OPENROUTER_HTTP_REFERER"
        )
        if referer:
            data["openrouter_http_referer"] = referer
        title = os.getenv("EXEC_OPENROUTER_APP_TITLE") or os.getenv("OPENROUTER_APP_TITLE")
        if title:
            data["openrouter_app_title"] = title
        timeout_raw = os.getenv("EXEC_OPENROUTER_TIMEOUT_MS") or os.getenv(
            "OPENROUTER_TIMEOUT_MS"
        )
        if timeout_raw:
            data["openrouter_timeout_ms"] = int(timeout_raw)
        control_plane = os.getenv("EXEC_CONTROL_PLANE_URL") or os.getenv("CONTROL_PLANE_URL")
        if control_plane:
            data["control_plane_url"] = control_plane
        inference_mode = os.getenv("EXEC_INFERENCE_MODE")
        if inference_mode:
            data["inference_mode"] = inference_mode
        agent_max_steps = os.getenv("EXEC_AGENT_MAX_STEPS")
        if agent_max_steps:
            data["agent_max_steps"] = int(agent_max_steps)
        return cls(**data)


def live_secrets_required(settings: Settings) -> bool:
    return (
        settings.inference_mode == "live"
        or settings.synthesis_mode == "live"
        or bool(settings.feature_openrouter_model_matcher)
    )


def is_openrouter_model_matcher_enabled(settings: Settings) -> bool:
    return bool(settings.feature_openrouter_model_matcher and settings.openrouter_api_key)


def should_run_live_model_matcher(settings: Settings, models: list[object]) -> bool:
    if not settings.feature_openrouter_model_matcher:
        return False
    if settings.openrouter_api_key:
        return True
    return any(getattr(model, "api_key", None) for model in models)


def get_settings() -> Settings:
    return Settings.from_env()
