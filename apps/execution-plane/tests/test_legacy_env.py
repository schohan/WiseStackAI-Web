import pytest

from app.config import Settings
from app.legacy_env import LegacyEnvError, legacy_env_problems


def test_names_the_replacement_for_each_old_variable() -> None:
    assert legacy_env_problems(
        {
            "EXEC_EVALUATION_TIMEOUT": "30",
            "EVALUATION_BACKEND_URL": "x",
            "EXEC_FEATURE_OPENROUTER_TRIALS": "1",
            "EXEC_FEATURE_OPENROUTER_QUICK_COMPARE": "1",
        }
    ) == [
        "EVALUATION_BACKEND_URL is now BENCHMARK_BACKEND_URL",
        "EXEC_EVALUATION_TIMEOUT is now EXEC_BENCHMARK_TIMEOUT",
        "EXEC_FEATURE_OPENROUTER_TRIALS is now EXEC_FEATURE_OPENROUTER_QUICK_COMPARE",
    ]


def test_settings_refuse_old_names(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FEATURE_OPENROUTER_MODEL_MATCHER", "true")
    with pytest.raises(LegacyEnvError, match="FEATURE_OPENROUTER_QUICK_COMPARE"):
        Settings.from_env()


def test_settings_load_with_current_names(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("EXEC_FEATURE_OPENROUTER_QUICK_COMPARE", "true")
    assert Settings.from_env().feature_openrouter_quick_compare is True
