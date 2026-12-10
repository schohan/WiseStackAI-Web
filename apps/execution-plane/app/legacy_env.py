"""Environment variables renamed with the product vocabulary (matcher -> Quick Compare,
evaluation -> benchmark). The old names are no longer read, so settings would be lost
silently; loading settings refuses them instead, naming the replacement."""

from __future__ import annotations

from collections.abc import Mapping

RENAMED = {
    "FEATURE_OPENROUTER_MODEL_MATCHER": "FEATURE_OPENROUTER_QUICK_COMPARE",
    "EXEC_FEATURE_OPENROUTER_MODEL_MATCHER": "EXEC_FEATURE_OPENROUTER_QUICK_COMPARE",
    "FEATURE_OPENROUTER_TRIALS": "FEATURE_OPENROUTER_QUICK_COMPARE",
    "EXEC_FEATURE_OPENROUTER_TRIALS": "EXEC_FEATURE_OPENROUTER_QUICK_COMPARE",
}

RENAMED_PREFIXES = (("EVALUATION_", "BENCHMARK_"), ("EXEC_EVALUATION_", "EXEC_BENCHMARK_"))


class LegacyEnvError(ValueError):
    pass


def legacy_env_problems(env: Mapping[str, str]) -> list[str]:
    problems: list[str] = []
    for key in sorted(env):
        renamed = RENAMED.get(key)
        if renamed is None:
            for old, new in RENAMED_PREFIXES:
                if key.startswith(old):
                    renamed = new + key[len(old) :]
                    break
        if renamed:
            problems.append(f"{key} is now {renamed}")
    return problems


def assert_no_legacy_env(env: Mapping[str, str]) -> None:
    problems = legacy_env_problems(env)
    if problems:
        raise LegacyEnvError(
            "Rename these environment variables; the old names are no longer read: "
            + "; ".join(problems)
            + "."
        )
