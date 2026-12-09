"""Application settings loaded from environment variables."""

import re
from typing import Annotated, Literal

from pydantic import BeforeValidator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_MB = 1024 * 1024
_GB = 1024 * 1024 * 1024
_LOG_SIZE = re.compile(r"^(\d+)\s*(mb|gb)$", re.IGNORECASE)


def parse_log_max_bytes(value: object) -> int:
    """Accept 10MB, 10mb, 1GB, or a positive byte count."""
    if isinstance(value, bool):
        raise TypeError("log max size must look like 10MB or 1GB")
    if isinstance(value, int):
        if value < 1:
            raise ValueError("log max size must be at least 1 byte")
        return value
    if isinstance(value, str):
        text = value.strip()
        sized = _LOG_SIZE.fullmatch(text)
        if sized:
            amount = int(sized.group(1))
            if amount < 1:
                raise ValueError("log max size must be at least 1MB or 1GB")
            unit = sized.group(2).lower()
            return amount * (_MB if unit == "mb" else _GB)
        if text.isdigit():
            amount = int(text)
            if amount < 1:
                raise ValueError("log max size must be at least 1 byte")
            return amount
    raise ValueError("log max size must look like 10MB or 1GB")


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
    # stdout | file | splunk. file rotates; splunk is HTTP Event Collector.
    log_sink: Literal["stdout", "file", "splunk"] = "stdout"
    log_dir: str = "./logs"
    log_file_name: str = "execution-plane.log"
    log_max_bytes: Annotated[int, BeforeValidator(parse_log_max_bytes)] = 10_485_760
    log_backup_count: int = 10
    splunk_hec_url: str = ""
    splunk_hec_token: str = ""
    splunk_hec_index: str = "main"
    splunk_hec_source: str = "execution-plane"
    splunk_hec_sourcetype: str = "wisestack:workflow"
    splunk_hec_verify_tls: bool = True
    host: str = "0.0.0.0"
    port: int = 8001
    max_concurrent_records_per_run: int = 8
    feature_openrouter_quick_compare: bool = False
    openrouter_api_key: str | None = None
    openrouter_chat_url: str = "https://openrouter.ai/api/v1/chat/completions"
    openrouter_http_referer: str = "https://wisestackai.com"
    openrouter_app_title: str = "WiseStackAI Quick Compare"
    openrouter_timeout_ms: int = 60_000
    # Where this process runs. Unset counts as production, so the test-only settings below
    # stay off unless a deployment says otherwise. The VPS compose file sets it from the
    # release's environment, which an env file cannot override.
    environment: Literal["development", "test", "staging", "production"] = "production"
    # Test setting: when set, every LLM call (all models, judges, embeddings) goes to this
    # OpenAI-compatible server instead of OpenRouter or a direct provider. See
    # app/providers/llm_routing.py. Example: http://192.168.1.50:11434/v1
    llm_override_url: str | None = None
    # Generous: a local GPU decoding ~15-20 tokens/s needs minutes for a long answer.
    llm_override_timeout_ms: int = 600_000
    # The one model every overridden call uses, whatever models the run selected.
    # Unset: picked from the server's GET /models.
    llm_override_model: str | None = None
    # Runtime jobs must select an adapter explicitly.  Production defaults to
    # live; tests and local fixtures opt into the deterministic test adapter.
    inference_mode: Literal["mock", "live"] = "live"
    agent_max_steps: int = 8
    synthesis_mode: Literal["mock", "live"] = "mock"
    job_database_url: str = "mongodb://localhost:27017/execution_plane"
    job_seal_key: str | None = None
    job_lease_seconds: int = 60
    # First try plus DEFAULT retries (2). Matches src/lib/job-retries.ts.
    unit_max_attempts: int = 3
    control_plane_url: str = ""
    callback_max_attempts: int = 8
    callback_poll_seconds: float = 1.0

    @model_validator(mode="after")
    def _no_llm_override_in_production(self) -> "Settings":
        if self.environment == "production" and (self.llm_override_url or "").strip():
            raise ValueError(
                "EXEC_LLM_OVERRIDE_URL is a test setting and is refused in production. "
                "Unset it, or set EXEC_ENVIRONMENT to development, test or staging "
                "(an unset EXEC_ENVIRONMENT counts as production)."
            )
        return self

    @classmethod
    def from_env(cls) -> "Settings":
        """Load settings, falling back to unprefixed env vars used by the web stack."""
        import os

        from app.legacy_env import assert_no_legacy_env

        assert_no_legacy_env(os.environ)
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
        log_sink = os.getenv("EXEC_LOG_SINK") or os.getenv("LOG_SINK")
        if log_sink:
            data["log_sink"] = log_sink
        log_dir = os.getenv("EXEC_LOG_DIR") or os.getenv("LOG_DIR")
        if log_dir:
            data["log_dir"] = log_dir
        log_file_name = os.getenv("EXEC_LOG_FILE_NAME") or os.getenv("LOG_FILE_NAME")
        if log_file_name:
            data["log_file_name"] = log_file_name
        log_max_bytes = os.getenv("EXEC_LOG_MAX_BYTES") or os.getenv("LOG_FILE_MAX_BYTES")
        if log_max_bytes:
            data["log_max_bytes"] = log_max_bytes
        log_backup_count = os.getenv("EXEC_LOG_BACKUP_COUNT") or os.getenv("LOG_FILE_BACKUP_COUNT")
        if log_backup_count:
            data["log_backup_count"] = int(log_backup_count)
        splunk_url = os.getenv("EXEC_SPLUNK_HEC_URL") or os.getenv("SPLUNK_HEC_URL")
        if splunk_url:
            data["splunk_hec_url"] = splunk_url
        splunk_token = os.getenv("EXEC_SPLUNK_HEC_TOKEN") or os.getenv("SPLUNK_HEC_TOKEN")
        if splunk_token:
            data["splunk_hec_token"] = splunk_token
        splunk_index = os.getenv("EXEC_SPLUNK_HEC_INDEX") or os.getenv("SPLUNK_HEC_INDEX")
        if splunk_index:
            data["splunk_hec_index"] = splunk_index
        splunk_source = os.getenv("EXEC_SPLUNK_HEC_SOURCE") or os.getenv("SPLUNK_HEC_SOURCE")
        if splunk_source:
            data["splunk_hec_source"] = splunk_source
        splunk_sourcetype = os.getenv("EXEC_SPLUNK_HEC_SOURCETYPE") or os.getenv(
            "SPLUNK_HEC_SOURCETYPE"
        )
        if splunk_sourcetype:
            data["splunk_hec_sourcetype"] = splunk_sourcetype
        splunk_verify = os.getenv("EXEC_SPLUNK_HEC_VERIFY_TLS")
        if splunk_verify is None:
            splunk_verify = os.getenv("SPLUNK_HEC_VERIFY_TLS")
        if splunk_verify is not None:
            data["splunk_hec_verify_tls"] = splunk_verify.strip().lower() in {
                "1",
                "true",
                "yes",
                "on",
            }
        host = os.getenv("EXEC_HOST") or os.getenv("MOCK_EXECUTION_PLANE_HOST")
        if host:
            data["host"] = host
        port_raw = os.getenv("EXEC_PORT") or os.getenv("MOCK_EXECUTION_PLANE_PORT")
        if port_raw:
            data["port"] = int(port_raw)
        flag = None
        for key in (
            "FEATURE_OPENROUTER_QUICK_COMPARE",
            "EXEC_FEATURE_OPENROUTER_QUICK_COMPARE",
        ):
            if os.getenv(key) is not None:
                flag = os.getenv(key)
                break
        if flag is not None:
            data["feature_openrouter_quick_compare"] = flag in ("true", "1")
        api_key = os.getenv("EXEC_OPENROUTER_API_KEY") or os.getenv("OPENROUTER_API_KEY")
        if api_key:
            data["openrouter_api_key"] = api_key
        chat_url = os.getenv("EXEC_OPENROUTER_CHAT_URL") or os.getenv("OPENROUTER_CHAT_URL")
        if chat_url:
            data["openrouter_chat_url"] = chat_url
        referer = os.getenv("EXEC_OPENROUTER_HTTP_REFERER") or os.getenv("OPENROUTER_HTTP_REFERER")
        if referer:
            data["openrouter_http_referer"] = referer
        title = os.getenv("EXEC_OPENROUTER_APP_TITLE") or os.getenv("OPENROUTER_APP_TITLE")
        if title:
            data["openrouter_app_title"] = title
        timeout_raw = os.getenv("EXEC_OPENROUTER_TIMEOUT_MS") or os.getenv("OPENROUTER_TIMEOUT_MS")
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
        or bool(settings.feature_openrouter_quick_compare)
    )


def llm_override_active(settings: Settings) -> bool:
    return bool((settings.llm_override_url or "").strip())


def is_openrouter_quick_compare_enabled(settings: Settings) -> bool:
    return bool(
        settings.feature_openrouter_quick_compare
        and (settings.openrouter_api_key or llm_override_active(settings))
    )


def should_run_live_quick_compare(settings: Settings, models: list[object]) -> bool:
    if not settings.feature_openrouter_quick_compare:
        return False
    if settings.openrouter_api_key or llm_override_active(settings):
        return True
    return any(getattr(model, "api_key", None) for model in models)


def get_settings() -> Settings:
    return Settings.from_env()
