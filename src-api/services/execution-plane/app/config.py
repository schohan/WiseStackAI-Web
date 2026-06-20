"""Application settings loaded from environment variables."""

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
        return cls(**data)


def get_settings() -> Settings:
    return Settings.from_env()
