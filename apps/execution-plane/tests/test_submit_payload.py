"""Contract validation for eval and synthesis submit payloads."""

from __future__ import annotations

import pytest

from app.jobs.evaluations.submit_payload import (
    ContractValidationError as EvalContractValidationError,
)
from app.jobs.evaluations.submit_payload import parse_eval_submit_payload
from app.jobs.synthesis.synthesis_submit_payload import (
    ContractValidationError as SynthesisContractValidationError,
)
from app.jobs.synthesis.synthesis_submit_payload import (
    parse_synthesis_submit_payload,
)
from tests.conftest import eval_submit_body, synthesis_body


def test_parse_eval_submit_payload_accepts_extended_fields() -> None:
    payload = parse_eval_submit_payload(eval_submit_body("job_unit_001"))
    assert payload.run_id == "job_unit_001"
    assert payload.model_ids == ["model_a", "model_b"]
    assert payload.runs_per_sample == 1
    assert payload.models is not None
    assert len(payload.models) == 2


def test_parse_eval_submit_payload_rejects_missing_model_ids() -> None:
    body = eval_submit_body("job_unit_002")
    del body["model_ids"]
    with pytest.raises(EvalContractValidationError) as exc_info:
        parse_eval_submit_payload(body)
    assert exc_info.value.contract == "EvalSubmitPayload"


def test_parse_eval_submit_payload_rejects_invalid_base_contract() -> None:
    with pytest.raises(EvalContractValidationError) as exc_info:
        parse_eval_submit_payload({"run_id": "x"})
    assert exc_info.value.contract == "EvalRunRequest"


def test_parse_synthesis_submit_payload_accepts_from_contexts() -> None:
    payload = parse_synthesis_submit_payload(synthesis_body("syn_unit_001"))
    assert payload.job_id == "syn_unit_001"
    assert payload.mode == "from_contexts"
    assert payload.contexts is not None
    assert len(payload.contexts) == 1


def test_parse_synthesis_submit_payload_accepts_from_documents() -> None:
    body = {
        "job_id": "syn_doc_001",
        "organization_id": "org_fixture",
        "mode": "from_documents",
        "provider": "deepeval",
        "documents": [
            {
                "document_id": "doc_1",
                "original_name": "handbook.pdf",
                "download_url": "https://example.com/handbook.pdf",
            }
        ],
        "options": {"max_goldens_per_context": 1, "include_expected_output": True},
    }
    payload = parse_synthesis_submit_payload(body)
    assert payload.mode == "from_documents"
    assert payload.documents is not None
    assert payload.documents[0].original_name == "handbook.pdf"


def test_parse_synthesis_submit_payload_rejects_invalid_mode() -> None:
    body = synthesis_body("syn_bad")
    body["mode"] = "invalid"
    with pytest.raises(SynthesisContractValidationError):
        parse_synthesis_submit_payload(body)
