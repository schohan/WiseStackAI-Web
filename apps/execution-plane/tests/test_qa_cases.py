import random
import zipfile
from io import BytesIO

from app.jobs.synthesis.qa_cases import (
    QaTask,
    assemble_context,
    chunk_text,
    extract_docx_text,
    plan_tasks,
    question_mix,
    task_prompt,
)


def _docx(paragraphs: list[str]) -> bytes:
    ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    body = "".join(f"<w:p><w:r><w:t>{p}</w:t></w:r></w:p>" for p in paragraphs)
    xml = f'<?xml version="1.0"?><w:document xmlns:w="{ns}"><w:body>{body}</w:body></w:document>'
    buffer = BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("word/document.xml", xml)
    return buffer.getvalue()


def test_extract_docx_text_reads_paragraphs():
    assert (
        extract_docx_text(_docx(["Refund policy", "Refunds take 14 days."]))
        == "Refund policy\n\nRefunds take 14 days."
    )


def test_chunk_text_merges_short_paragraphs_and_splits_long_ones():
    text = "\n\n".join(["Short one."] * 3 + ["A sentence here. " * 80])
    chunks = chunk_text(text, target=200)
    assert chunks[0] == "Short one.\nShort one.\nShort one."
    assert len(chunks) > 2
    assert all(len(chunk) <= 400 for chunk in chunks)


def test_chunk_text_falls_back_to_line_breaks():
    assert chunk_text("line one\nline two", target=5) == ["line one", "line two"]


def test_question_mix_matches_shares_and_spreads_types():
    mix = question_mix(20, 0.15, 0.2, chunk_count=10)
    assert mix.count("unanswerable") == 3
    assert mix.count("multi_hop") == 4
    assert mix.count("lookup") == 13
    assert "unanswerable" in mix[:10]
    assert question_mix(4, 0.15, 0.5, chunk_count=1).count("multi_hop") == 0


def test_plan_tasks_uses_two_distinct_chunks_for_multi_hop():
    tasks = plan_tasks(["multi_hop", "lookup", "unanswerable"], 3, random.Random(1))
    assert len(set(tasks[0].source_chunks)) == 2
    assert all(len(task.source_chunks) == 1 for task in tasks[1:])


def test_assemble_context_hides_answer_among_distractors():
    documents = [[f"a{i}" for i in range(6)], [f"b{i}" for i in range(6)]]
    context, positions = assemble_context(QaTask("lookup", (2,)), 0, documents, 6, random.Random(3))
    assert len(context) == 6
    assert [context[p] for p in positions] == ["a2"]
    # Same-document distractors come first, so all of document 0 is used before document 1.
    assert sum(chunk.startswith("a") for chunk in context) == 6


def test_assemble_context_multi_hop_and_unanswerable():
    documents = [[f"a{i}" for i in range(4)], [f"b{i}" for i in range(4)]]
    context, positions = assemble_context(
        QaTask("multi_hop", (0, 3)), 0, documents, 5, random.Random(2)
    )
    assert sorted(context[p] for p in positions) == ["a0", "a3"]
    context, positions = assemble_context(
        QaTask("unanswerable", (1,)), 0, documents, 5, random.Random(2)
    )
    assert positions == []
    assert "a1" not in context and len(context) == 5


def test_task_prompt_lists_only_the_passages_it_needs():
    prompt = task_prompt(
        [QaTask("multi_hop", (0, 2)), QaTask("unanswerable", (4,))],
        ["c0", "c1", "c2", "c3", "c4"],
        "faq.md",
    )
    assert "needs both P1 and P3" in prompt
    assert "stated only in P5" in prompt
    assert "P1: c0" in prompt and "P5: c4" in prompt
    assert "P2: c1" not in prompt


async def test_live_synthesis_builds_rag_drafts_from_documents():
    import asyncio
    from datetime import UTC, datetime

    from app.config import Settings
    from app.contracts.schemas import GoldenSynthesisRequest
    from app.jobs.synthesis.synthesis_job_registry import SynthesisJobRegistry
    from app.jobs.synthesis.synthesis_live_runner import run_live_synthesis
    from app.providers.inference_client import InferenceResponse

    text = "\n\n".join(f"Section {i}. " + "Detail sentence. " * 50 for i in range(8))
    prompts: list[str] = []

    async def fetch(url: str) -> tuple[int, bytes, str | None]:
        del url
        return 200, text.encode(), "text/plain"

    class _Chat:
        async def complete(self, **kwargs):  # type: ignore[no-untyped-def]
            prompts.append(kwargs["prompt"])
            rows = ",".join(f'{{"input":"Q{i}?","expected_output":"A{i}."}}' for i in range(5))
            return InferenceResponse(
                text=f"[{rows}]", tool_calls=[], latency_ms=1, token_count=4, cost=0.0
            )

    payload = GoldenSynthesisRequest.model_validate(
        {
            "job_id": "syn_rag",
            "organization_id": "org_fixture",
            "mode": "from_documents",
            "provider": "deepeval",
            "documents": [
                {
                    "document_id": "d1",
                    "original_name": "guide.txt",
                    "download_url": "https://files.example/g",
                }
            ],
            "options": {
                "max_goldens_per_context": 5,
                "unanswerable_share": 0.2,
                "multi_hop_share": 0.2,
                "context_chunks": 5,
            },
            "model": {
                "inference_id": "openai/gpt-4o-mini",
                "api_key": "sk-test",
                "adapter": "openrouter",
            },
        }
    )
    registry = SynthesisJobRegistry(None)
    registry.register(
        job_id="syn_rag",
        status="queued",
        started_at=datetime.now(UTC),
        request=payload,
        scenario_name="live",
    )
    await run_live_synthesis(
        payload=payload,
        registry=registry,
        abort_event=asyncio.Event(),
        settings=Settings(synthesis_mode="live"),
        store=None,
        fetch=fetch,
        client=_Chat(),  # type: ignore[arg-type]
    )
    entry = registry.get("syn_rag")
    assert entry is not None and entry.status == "ready_for_review"
    drafts = entry.draft_samples or []
    assert [d.question_type for d in drafts].count("unanswerable") == 1
    assert [d.question_type for d in drafts].count("multi_hop") == 1
    for draft in drafts:
        assert len(draft.context or []) == 5
        expected_answers = {"lookup": 1, "multi_hop": 2, "unanswerable": 0}[
            draft.question_type or ""
        ]
        assert len(draft.answer_chunks or []) == expected_answers
        assert draft.answerable is (draft.question_type != "unanswerable")
    unanswerable = next(d for d in drafts if d.question_type == "unanswerable")
    assert unanswerable.expected_output == "The provided context does not contain the answer."
    assert "Tasks:" in prompts[0]
