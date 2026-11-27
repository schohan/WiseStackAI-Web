"""Validate inbound model matcher submit payloads."""

from __future__ import annotations

from pydantic import ValidationError

from app.contracts.schemas import ModelMatcherRunRequest


class ContractValidationError(Exception):
    def __init__(self, contract: str, error: ValidationError, raw: object) -> None:
        self.contract = contract
        self.issues = error.errors()
        self.raw = raw
        super().__init__(contract)


def parse_model_matcher_submit_payload(body: object) -> ModelMatcherRunRequest:
    try:
        return ModelMatcherRunRequest.model_validate(body)
    except ValidationError as err:
        raise ContractValidationError("ModelMatcherRunRequest", err, body) from err
