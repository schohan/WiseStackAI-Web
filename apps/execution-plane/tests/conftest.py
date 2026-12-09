"""Shared pytest fixtures."""

from __future__ import annotations

from collections.abc import AsyncIterator
from os import environ
from urllib.parse import urlsplit, urlunsplit
from uuid import uuid4

import pytest
import structlog
from httpx import ASGITransport, AsyncClient
from pymongo import AsyncMongoClient

from app.config import Settings
from app.main import create_app

# Tests build their own settings. A developer's apps/execution-plane/.env (live modes,
# EXEC_LLM_OVERRIDE_URL pointing at a LAN server) must not leak into them.
Settings.model_config["env_file"] = None


@pytest.fixture(autouse=True)
def reset_structlog():
    yield
    structlog.reset_defaults()


@pytest.fixture
async def mongo_job_uri() -> AsyncIterator[str]:
    base = urlsplit(environ.get("EXEC_TEST_MONGO_URL", "mongodb://127.0.0.1:27017"))
    database = f"execution_plane_test_{uuid4().hex}"
    uri = urlunsplit(base._replace(path=f"/{database}"))
    async with AsyncMongoClient(uri, serverSelectionTimeoutMS=3000) as mongo:
        await mongo.admin.command("ping")
        try:
            yield uri
        finally:
            await mongo.drop_database(database)


@pytest.fixture
def settings(mongo_job_uri: str) -> Settings:
    return Settings(
        internal_service_token="test-token",
        default_scenario="success-fast",
        log_level="WARNING",
        inference_mode="mock",
        job_database_url=mongo_job_uri,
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


def quick_compare_body(job_id: str, scenario: str = "success-fast") -> dict:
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
