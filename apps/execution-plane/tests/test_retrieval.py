"""Retrieval (embedding) benchmark cases: parsing, scoring, the embeddings call and a full run."""

from __future__ import annotations

from datetime import UTC, datetime

import httpx
import pytest

from app.config import Settings
from app.contracts.schemas import ModelMeta
from app.jobs.benchmarks.benchmark_engine import BenchmarkEngine, MetricValidationError
from app.jobs.benchmarks.benchmark_runtime import BenchmarkRuntime
from app.jobs.benchmarks.dataset_normalizer import DatasetNormalizer
from app.jobs.benchmarks.job_registry import JobRegistry
from app.jobs.benchmarks.retrieval_scoring import rank_corpus, score_retrieval
from app.jobs.benchmarks.submit_payload import parse_eval_submit_payload
from app.providers.inference_client import (
    InferenceError,
    MockInferenceClient,
    ProviderInferenceClient,
)

CORPUS = [
    {"id": "refunds", "text": "Refunds are issued to the original card within five business days."},
    {"id": "shipping", "text": "Standard shipping takes three to seven days across the country."},
    {
        "id": "passwords",
        "text": "Reset your password from the sign-in page using the emailed link.",
    },
    {"id": "invoices", "text": "Download invoices from Billing, then choose the month you need."},
]


def _case(case_id: str, query: str, relevant: list[str], **changes: object) -> dict:
    case = {
        "id": case_id,
        "kind": "retrieval",
        "input": {"query": query},
        "context": {"corpus": CORPUS},
        "expected": {"type": "equals", "value": {"relevant_ids": relevant}},
        "environment": {},
        "metadata": {},
        "tags": ["retrieval"],
    }
    case.update(changes)
    return case


def test_scores_recall_mrr_and_ndcg_with_binary_relevance() -> None:
    assert score_retrieval(["a"], ["a", "b", "c"]) == {
        "recall_at_5": 1.0,
        "mrr": 1.0,
        "ndcg_at_5": 1.0,
    }
    second = score_retrieval(["b"], ["a", "b", "c"])
    assert second["mrr"] == 0.5
    assert second["ndcg_at_5"] == pytest.approx(0.6309, abs=1e-4)
    assert score_retrieval(["a", "z"], ["a", "b"])["recall_at_5"] == 0.5
    assert score_retrieval(["z"], ["a", "b", "c", "d", "e", "z"]) == {
        "recall_at_5": 0.0,
        "mrr": 0.1667,
        "ndcg_at_5": 0.0,
    }
    assert score_retrieval(["a"], []) == {"recall_at_5": 0.0, "mrr": 0.0, "ndcg_at_5": 0.0}


def test_ranks_by_cosine_and_keeps_corpus_order_on_ties() -> None:
    assert rank_corpus([1.0, 0.0], [("x", [0.0, 1.0]), ("y", [1.0, 0.1]), ("z", [0.0, 1.0])]) == [
        "y",
        "x",
        "z",
    ]


def test_normalizer_reads_retrieval_cases_and_rejects_broken_ones() -> None:
    dataset = DatasetNormalizer.normalize(
        {
            "samples": [
                _case("ok", "How long do refunds take?", ["refunds"]),
                _case("unknown-id", "q", ["nope"]),
                _case("no-corpus", "q", ["refunds"], context={}),
                _case("no-query", "q", ["refunds"], input={"text": "q"}),
            ]
        }
    )
    assert [record.id for record in dataset.records] == ["ok"]
    record = dataset.records[0]
    assert record.relevant_ids == ("refunds",)
    assert [doc_id for doc_id, _ in record.corpus] == [
        "refunds",
        "shipping",
        "passwords",
        "invoices",
    ]
    assert len(dataset.warnings) == 3


def test_retrieval_metrics_apply_only_to_retrieval_cases() -> None:
    retrieval = DatasetNormalizer.normalize(
        {"samples": [_case("r", "refunds?", ["refunds"])]}
    ).records
    BenchmarkEngine.validate_metrics(["recall_at_5", "mrr", "ndcg_at_5"], retrieval)
    with pytest.raises(MetricValidationError, match="retrieval cases are scored"):
        BenchmarkEngine.validate_metrics(["accuracy"], retrieval)
    text = DatasetNormalizer.normalize(
        {
            "samples": [
                {
                    "id": "t",
                    "kind": "text_generation",
                    "input": "hi",
                    "expected": {"type": "equals", "value": "hello"},
                    "environment": {},
                    "metadata": {},
                    "tags": ["t"],
                }
            ]
        }
    ).records
    with pytest.raises(MetricValidationError, match="only retrieval cases"):
        BenchmarkEngine.validate_metrics(["mrr"], text)


@pytest.mark.asyncio
async def test_provider_embed_posts_to_embeddings_and_orders_vectors_by_index() -> None:
    seen: dict[str, object] = {}

    async def transport(url, json_body, headers, timeout_s):  # type: ignore[no-untyped-def]
        del timeout_s
        seen.update(url=url, body=json_body, auth=headers["authorization"])
        return httpx.Response(
            200,
            json={
                "data": [
                    {"index": 1, "embedding": [0.0, 1.0]},
                    {"index": 0, "embedding": [1.0, 0.0]},
                ],
                "usage": {"prompt_tokens": 7, "total_tokens": 7, "cost": 0.00001},
            },
        )

    client = ProviderInferenceClient(
        Settings(inference_mode="live", openrouter_api_key="sk-test"), transport=transport
    )
    model = ModelMeta(
        model_id="m",
        display_name="Embed",
        provider_id="p",
        inference_id="openai/text-embedding-3-small",
    )
    response = await client.embed(model=model, texts=["first", "second"])
    assert seen["url"] == "https://openrouter.ai/api/v1/embeddings"
    assert seen["body"] == {"model": "openai/text-embedding-3-small", "input": ["first", "second"]}
    assert seen["auth"] == "Bearer sk-test"
    assert response.vectors == [[1.0, 0.0], [0.0, 1.0]]
    assert response.token_count == 7 and response.cost_from_provider


@pytest.mark.asyncio
async def test_provider_embed_explains_a_chat_model_that_returns_no_vectors() -> None:
    async def transport(url, json_body, headers, timeout_s):  # type: ignore[no-untyped-def]
        del url, json_body, headers, timeout_s
        return httpx.Response(200, json={"choices": []})

    client = ProviderInferenceClient(
        Settings(inference_mode="live", openrouter_api_key="sk-test"), transport=transport
    )
    model = ModelMeta(
        model_id="m", display_name="Chatty", provider_id="p", inference_id="openai/gpt-4o"
    )
    with pytest.raises(InferenceError, match="Is it an embedding model") as err:
        await client.embed(model=model, texts=["q"])
    assert err.value.permanent


class _CountingEmbedder(MockInferenceClient):
    def __init__(self) -> None:
        super().__init__(run_id="run_retrieval")
        self.texts: list[str] = []

    async def embed(self, *, model, texts):  # type: ignore[no-untyped-def]
        self.texts.extend(texts)
        return await super().embed(model=model, texts=texts)


@pytest.mark.asyncio
async def test_runtime_ranks_each_case_and_embeds_the_shared_corpus_once_per_model() -> None:
    payload = parse_eval_submit_payload(
        {
            "run_id": "run_retrieval",
            "dataset": {
                "samples": [
                    _case("refund", "How many days until refunds reach my card?", ["refunds"]),
                    _case(
                        "password",
                        "I forgot my password, how do I reset it from sign-in?",
                        ["passwords"],
                    ),
                    _case(
                        "invoice",
                        "Where do I download last month's invoices in Billing?",
                        ["invoices"],
                    ),
                ]
            },
            "agent_config": {
                "organization_id": "org",
                "model_id": "embed_a",
                "provider_id": "openai",
            },
            "model_ids": ["embed_a", "embed_b"],
            "runs_per_sample": 1,
            "eval_config": {"metrics": ["recall_at_5", "mrr", "ndcg_at_5"]},
            "models": [
                {"model_id": "embed_a", "display_name": "Embed A", "provider_id": "openai"},
                {"model_id": "embed_b", "display_name": "Embed B", "provider_id": "openai"},
            ],
        }
    )
    registry = JobRegistry()
    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )
    inference = _CountingEmbedder()
    await BenchmarkRuntime(
        payload=payload,
        registry=registry,
        abort_event=entry.abort_event,
        max_concurrent_records=4,
        inference=inference,
    ).run()

    stored = registry.get(payload.run_id).results
    assert stored is not None
    assert len(stored.results) == 6
    relevant_by_index = {0: ["refunds"], 1: ["passwords"], 2: ["invoices"]}
    for row in stored.results:
        assert set(row.scores) == {"recall_at_5", "mrr", "ndcg_at_5"}
        evidence = row.evaluator_evidence or {}
        assert sorted(evidence["ranked_ids"]) == ["invoices", "passwords", "refunds", "shipping"]
        assert evidence["relevant_ids"] == relevant_by_index[row.sample_index]
    # The mock vectors follow shared words, so the relevant document comes first.
    assert all(row.scores["mrr"] == 1.0 for row in stored.results)
    # 4 corpus texts once per model, plus one query per case per model.
    assert len(inference.texts) == 2 * 4 + 6
