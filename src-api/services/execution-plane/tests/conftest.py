"""Shared pytest fixtures."""

from __future__ import annotations

from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient

from app.config import Settings
from app.main import create_app


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(
        internal_service_token="test-token",
        default_scenario="success-fast",
        log_level="WARNING",
        inference_mode="mock",
        job_database_url=f"sqlite+aiosqlite:///{tmp_path}/jobs.db",
    )


@pytest.fixture
async def client(settings: Settings) -> AsyncIterator[AsyncClient]:
    app = create_app(settings)
    app.state.settings = settings
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as http_client:
            yield http_client


AUTH_HEADERS = {
    "authorization": "Bearer test-token",
    "content-type": "application/json",
}


def eval_submit_body(job_id: str, **overrides: object) -> dict:
    body = {
        "run_id": job_id,
        "dataset": {
            "samples": [
                {
                    "id": "math-2-plus-2",
                    "kind": "text_generation",
                    "input": "What is 2+2?",
                    "expected": {"type": "equals", "value": "4"},
                    "environment": {},
                    "metadata": {},
                    "tags": ["math"],
                }
            ],
        },
        "agent_config": {
            "organization_id": "org_fixture",
            "model_id": "model_a",
            "provider_id": "openai",
        },
        "model_ids": ["model_a", "model_b"],
        "runs_per_sample": 1,
        "eval_config": {"metrics": ["accuracy"], "metadata": {"mock_scenario": "success-fast"}},
        "models": [
            {"model_id": "model_a", "display_name": "Model A", "provider_id": "openai"},
            {"model_id": "model_b", "display_name": "Model B", "provider_id": "openai"},
        ],
    }
    body.update(overrides)
    return body


def runtime_submit_body(job_id: str, *, sample_count: int = 5, model_count: int = 3) -> dict:
    model_ids = [f"model_{index}" for index in range(model_count)]
    return {
        "run_id": job_id,
        "dataset": {
            "samples": [
                {
                    "id": f"question-{index}",
                    "kind": "agent",
                    "input": f"Question {index}?",
                    "expected": {
                        "type": "equals",
                        "value": {
                            "expected_tools": [
                                {
                                    "tool_name": "answer",
                                    "arguments": {"value": f"Answer {index}"},
                                }
                            ]
                        },
                    },
                    "environment": {},
                    "metadata": {},
                    "tags": ["runtime"],
                }
                for index in range(sample_count)
            ]
        },
        "agent_config": {
            "organization_id": "org_fixture",
            "model_id": model_ids[0],
            "provider_id": "openai",
        },
        "model_ids": model_ids,
        "runs_per_sample": 1,
        "eval_config": {
            "metrics": ["tool_accuracy", "completion_rate", "task_success_rate"],
            "matching_mode": "flexible",
        },
        "models": [
            {
                "model_id": model_id,
                "display_name": f"Model {model_id[-1]}",
                "provider_id": "openai",
            }
            for model_id in model_ids
        ],
    }


def synthesis_body(job_id: str) -> dict:
    return {
        "job_id": job_id,
        "organization_id": "org_fixture",
        "mode": "from_contexts",
        "provider": "deepeval",
        "contexts": [
            ["Water freezes at 0 degrees Celsius.", "The chemical formula for water is H2O."],
        ],
        "options": {"max_goldens_per_context": 2, "include_expected_output": True},
    }


def model_matcher_body(job_id: str, scenario: str = "success-fast") -> dict:
    return {
        "job_id": job_id,
        "organization_id": "org_fixture",
        "prompt": "Explain gravity in one sentence.",
        "models": [
            {"inference_id": "acme/alpha", "display_name": "Alpha", "provider_slug": "acme"},
            {"inference_id": "acme/beta", "display_name": "Beta", "provider_slug": "acme"},
        ],
        "metadata": {"mock_scenario": scenario},
    }
