"""Validate inbound eval submit payloads."""

from __future__ import annotations

from pydantic import ValidationError

from app.contracts.schemas import EvalRunRequest, EvalSubmitPayload, ModelMeta


class ContractValidationError(Exception):
    def __init__(self, contract: str, error: ValidationError, raw: object) -> None:
        self.contract = contract
        self.issues = error.errors()
        self.raw = raw
        super().__init__(contract)


def parse_eval_submit_payload(body: object) -> EvalSubmitPayload:
    if not isinstance(body, dict):
        raise ContractValidationError(
            "EvalSubmitPayload",
            ValidationError.from_exception_data("EvalSubmitPayload", []),
            body,
        )

    base_body = {
        key: body[key]
        for key in ("run_id", "dataset", "agent_config", "eval_config")
        if key in body
    }
    try:
        base = EvalRunRequest.model_validate(base_body)
    except ValidationError as err:
        raise ContractValidationError("EvalRunRequest", err, body) from err

    model_ids = body.get("model_ids")
    if (
        not isinstance(model_ids, list)
        or not model_ids
        or not all(isinstance(m, str) and m for m in model_ids)
    ):
        raise ContractValidationError(
            "EvalSubmitPayload",
            ValidationError.from_exception_data(
                "EvalSubmitPayload",
                [
                    {
                        "type": "missing",
                        "loc": ("model_ids",),
                        "msg": "Field required",
                        "input": body,
                    }
                ],
            ),
            body,
        )

    runs_per_sample = body.get("runs_per_sample", 1)
    if not isinstance(runs_per_sample, int) or runs_per_sample < 1:
        runs_per_sample = 1

    models: list[ModelMeta] | None = None
    raw_models = body.get("models")
    if isinstance(raw_models, list):
        models = [ModelMeta.model_validate(m) for m in raw_models]

    return EvalSubmitPayload(
        run_id=base.run_id,
        dataset=base.dataset,
        agent_config=base.agent_config,
        eval_config=base.eval_config,
        model_ids=model_ids,
        runs_per_sample=runs_per_sample,
        models=models,
    )
