"""Pydantic models mirroring shared JSON Schemas in repo-root contracts/."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

ExecutionStatus = Literal["queued", "running", "completed", "failed", "cancelled"]
SynthesisStatus = Literal[
    "queued", "parsing", "generating", "ready_for_review", "failed", "cancelled"
]


class AgentConfig(BaseModel):
    model_config = ConfigDict(extra="allow")

    organization_id: str = Field(min_length=1)
    model_id: str = Field(min_length=1)
    provider_id: str = Field(min_length=1)
    inference_settings: dict[str, Any] | None = None
    api_base_url: str | None = None
    api_key: str | None = None
    adapter: str | None = None


class EvalConfig(BaseModel):
    model_config = ConfigDict(extra="allow")

    matching_mode: Literal["ordered", "flexible", "dag"] | None = None
    timeout_seconds: int | None = Field(default=None, ge=1)
    max_retries: int = Field(default=2, ge=0)
    max_agent_steps: int | None = Field(default=None, ge=1, le=100)
    max_tokens: int | None = Field(default=None, ge=1)
    max_cost_usd: float | None = Field(default=None, gt=0)
    budget: dict[str, Any] | None = None
    metrics: list[str] | None = None
    metadata: dict[str, Any] | None = None
    judge: dict[str, Any] | None = None
    # Pinned workspace prompt: {template_id, version, body}. Rendered per case by prompt_render.
    prompt: dict[str, Any] | None = None


class EvalRunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    run_id: str = Field(min_length=1)
    dataset: dict[str, Any]
    agent_config: AgentConfig
    eval_config: EvalConfig | None = None


class ModelMeta(BaseModel):
    model_config = ConfigDict(extra="allow")

    model_id: str
    display_name: str
    provider_id: str
    pricing: dict[str, float] | None = None
    latency_p50_ms: float | None = None
    api_base_url: str | None = None
    api_key: str | None = None
    adapter: str | None = None
    inference_id: str | None = None
    provider_slug: str | None = None
    # OpenRouter hosts the org allows for this model. Set only for OpenRouter models while the org
    # has a hosting provider list; requests then go only to these hosts, with no fallback.
    hosting_only: list[str] | None = None


class EvalSubmitPayload(EvalRunRequest):
    """Eval run request extended with multi-model fields accepted by the mock."""

    model_config = ConfigDict(extra="forbid")

    model_ids: list[str] = Field(min_length=1)
    runs_per_sample: int = Field(default=1, ge=1)
    models: list[ModelMeta] | None = None


class GoldenSynthesisDocumentRef(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_id: str = Field(min_length=1)
    original_name: str = Field(min_length=1)
    mime_type: str | None = None
    download_url: str = Field(min_length=1)


class ExtractionField(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1)
    type: Literal["text", "number", "money", "date", "list"]


class GoldenSynthesisOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_goldens_per_context: int = Field(default=2, ge=1, le=20)
    include_expected_output: bool = True
    source_files: list[str] | None = None
    context_chunks: int = Field(default=6, ge=5, le=10)
    unanswerable_share: float = Field(default=0.15, ge=0, le=0.5)
    multi_hop_share: float = Field(default=0.2, ge=0, le=0.5)
    field_schema: list[ExtractionField] | None = Field(default=None, max_length=50)
    extraction_prompt: str | None = None
    criteria_description: str | None = Field(default=None, min_length=1, max_length=2000)
    task_label: str | None = Field(default=None, max_length=100)
    case_prompt: str | None = Field(default=None, min_length=1, max_length=20000)
    case_context: str | None = Field(default=None, max_length=40000)
    case_count: int | None = Field(default=None, ge=1, le=5)


class SynthesisModel(BaseModel):
    model_config = ConfigDict(extra="forbid")

    inference_id: str = Field(min_length=1)
    display_name: str | None = None
    provider_slug: str | None = None
    api_base_url: str | None = None
    api_key: str | None = None
    adapter: str | None = None


class GoldenSynthesisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_id: str = Field(min_length=1)
    organization_id: str = Field(min_length=1)
    mode: Literal["from_contexts", "from_documents", "from_images", "draft_criteria", "draft_cases"]
    provider: str = Field(min_length=1)
    contexts: list[list[str]] | None = None
    documents: list[GoldenSynthesisDocumentRef] | None = None
    options: GoldenSynthesisOptions | None = None
    model: SynthesisModel | None = None


class GoldenDraftSample(BaseModel):
    model_config = ConfigDict(extra="allow")

    input: str
    expected_output: str
    context: list[str] | None = None
    source_file: str | None = None
    question_type: Literal["lookup", "multi_hop", "numeric", "conflict", "unanswerable"] | None = (
        None
    )
    answerable: bool | None = None
    answer_chunks: list[int] | None = None
    document_id: str | None = None
    extracted_fields: dict[str, Any] | None = None


class BackendResultRow(BaseModel):
    model_id: str
    sample_index: int
    run_index: int
    input: str
    expected_output: str
    actual_output: str
    scores: dict[str, float]
    metadata: dict[str, float | str]
    evaluator_evidence: dict[str, Any] | None = None


class BackendModelSummary(BaseModel):
    model_id: str
    scores: dict[str, float]
    rank: int


class StoredJobResults(BaseModel):
    summary: dict[str, list[BackendModelSummary]]
    results: list[BackendResultRow]


class QuickCompareRunModel(BaseModel):
    model_config = ConfigDict(extra="forbid")

    inference_id: str = Field(min_length=1)
    display_name: str | None = None
    provider_slug: str | None = None
    api_base_url: str | None = None
    api_key: str | None = None
    adapter: str | None = None
    output_modalities: list[Literal["text", "image", "audio", "video"]] | None = Field(
        default=None, min_length=1
    )
    # See ModelMeta.hosting_only.
    hosting_only: list[str] | None = Field(default=None, min_length=1)


class QuickCompareAttachment(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1)
    mime_type: str = Field(min_length=1)
    url: str = Field(min_length=1)


class QuickCompareRunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_id: str = Field(min_length=1)
    organization_id: str = Field(min_length=1)
    prompt: str = Field(min_length=1)
    context: str | None = None
    attachments: list[QuickCompareAttachment] | None = Field(default=None, max_length=1)
    models: list[QuickCompareRunModel] = Field(min_length=1)
    metadata: dict[str, Any] | None = None


class ProviderUsage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    prompt_tokens: int | None = Field(default=None, ge=0)
    completion_tokens: int | None = Field(default=None, ge=0)
    total_tokens: int | None = Field(default=None, ge=0)
    cached_tokens: int | None = Field(default=None, ge=0)
    reasoning_tokens: int | None = Field(default=None, ge=0)
    cost_usd: float | None = Field(default=None, ge=0)
    finish_reason: str | None = None
    native_finish_reason: str | None = None
    generation_id: str | None = None
    model: str | None = None
    provider: str | None = None


class GeneratedAsset(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["image", "audio", "video"]
    url: str = Field(min_length=1)
    mime_type: str | None = None
    alt: str | None = None
    poster_url: str | None = None


class QuickCompareRunOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    inference_id: str = Field(min_length=1)
    text: str | None = None
    assets: list[GeneratedAsset] | None = None
    latency_ms: float | None = None
    token_count: int | None = Field(default=None, ge=0)
    usage: ProviderUsage | None = None
    error: str | None = None


class JobStatusResponse(BaseModel):
    job_id: str
    status: ExecutionStatus
    progress: float | None = None
    message: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    error_message: str | None = None


class QuickCompareStatusCallback(BaseModel):
    """Push to the control plane. Mirrors contracts/quick-compare-status-callback.schema.json."""

    model_config = ConfigDict(extra="forbid")

    job_id: str = Field(min_length=1)
    run_id: str | None = Field(default=None, min_length=1)
    status: ExecutionStatus
    progress: float | None = Field(default=None, ge=0, le=1)
    message: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    error_message: str | None = None
    outputs: list[QuickCompareRunOutput] | None = None


class SynthesisStatusResponse(BaseModel):
    job_id: str
    status: SynthesisStatus
    progress: float | None = None
    message: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    error_message: str | None = None
