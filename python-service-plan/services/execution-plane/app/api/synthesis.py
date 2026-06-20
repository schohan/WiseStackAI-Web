"""
Synthesis API routes for the FastAPI execution plane.

Mirrors mock routes in wisestackai-web/mocks/execution-plane:
  POST /internal/synthesis/run
  GET  /internal/synthesis/status/{job_id}
  GET  /internal/synthesis/results/{job_id}
  POST /internal/synthesis/cancel/{job_id}
"""

from __future__ import annotations

import asyncio
from typing import Any

import httpx
from fastapi import APIRouter, BackgroundTasks, HTTPException

from app.adapters.base_synthesis_adapter import SynthesisOptions
from app.adapters.deepeval_synthesis_adapter import DeepEvalSynthesisAdapter
from app.core.document_chunker import ParsedDocument, document_to_contexts, parse_plain_text

router = APIRouter(prefix="/internal/synthesis", tags=["synthesis"])

# In-memory job store (replace with Redis in production)
_JOBS: dict[str, dict[str, Any]] = {}


def _get_adapter(provider: str):
    if provider == "deepeval":
        adapter = DeepEvalSynthesisAdapter()
        if not adapter.is_available():
            raise HTTPException(status_code=503, detail="deepeval not installed")
        return adapter
    raise HTTPException(status_code=400, detail=f"unknown provider: {provider}")


async def _fetch_document(url: str) -> bytes:
    async with httpx.AsyncClient(timeout=60) as client:
        res = await client.get(url)
        res.raise_for_status()
        return res.content


async def _run_synthesis(job_id: str, payload: dict[str, Any]) -> None:
    _JOBS[job_id]["status"] = "parsing"
    _JOBS[job_id]["progress"] = 0.2

    contexts: list[list[str]] = payload.get("contexts") or []
    options_raw = payload.get("options") or {}
    options = SynthesisOptions(
        max_goldens_per_context=int(options_raw.get("max_goldens_per_context", 2)),
        include_expected_output=bool(options_raw.get("include_expected_output", True)),
        source_files=options_raw.get("source_files"),
    )

    if payload.get("mode") == "from_documents":
        docs = payload.get("documents") or []
        contexts = []
        source_files: list[str] = []
        for doc in docs:
            data = await _fetch_document(doc["download_url"])
            text = parse_plain_text(data)
            chunks = document_to_contexts(
                ParsedDocument(original_name=doc["original_name"], text=text)
            )
            contexts.append(chunks)
            source_files.append(doc["original_name"])
        options.source_files = source_files

    _JOBS[job_id]["status"] = "generating"
    _JOBS[job_id]["progress"] = 0.6

    adapter = _get_adapter(payload.get("provider", "deepeval"))
    drafts = await asyncio.to_thread(
        adapter.synthesize_from_contexts, contexts, options=options
    )

    _JOBS[job_id]["status"] = "ready_for_review"
    _JOBS[job_id]["progress"] = 1.0
    _JOBS[job_id]["draft_samples"] = [
        {
            "input": d.input,
            "expected_output": d.expected_output,
            "context": d.context,
            "source_file": d.source_file,
        }
        for d in drafts
    ]


@router.post("/run", status_code=202)
async def run_synthesis(payload: dict[str, Any], background: BackgroundTasks):
    job_id = payload.get("job_id")
    if not job_id:
        raise HTTPException(status_code=422, detail="job_id required")
    _JOBS[job_id] = {"status": "queued", "progress": 0.0}
    background.add_task(_run_synthesis, job_id, payload)
    return {"job_id": job_id, "status": "queued"}


@router.get("/status/{job_id}")
async def synthesis_status(job_id: str):
    job = _JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="not_found")
    return {"job_id": job_id, **job}


@router.get("/results/{job_id}")
async def synthesis_results(job_id: str):
    job = _JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="not_found")
    if job.get("status") != "ready_for_review":
        raise HTTPException(status_code=409, detail="results_not_ready")
    return {
        "job_id": job_id,
        "status": "ready_for_review",
        "draft_samples": job.get("draft_samples", []),
    }


@router.post("/cancel/{job_id}")
async def synthesis_cancel(job_id: str):
    job = _JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="not_found")
    job["status"] = "cancelled"
    return {"job_id": job_id, "cancelled": True}
