"""Validate inbound trial submit payloads."""

from __future__ import annotations

from pydantic import ValidationError

from app.core.schemas import TrialRunRequest


class ContractValidationError(Exception):
    def __init__(self, contract: str, error: ValidationError, raw: object) -> None:
        self.contract = contract
        self.issues = error.errors()
        self.raw = raw
        super().__init__(contract)


def parse_trial_submit_payload(body: object) -> TrialRunRequest:
    try:
        return TrialRunRequest.model_validate(body)
    except ValidationError as err:
        raise ContractValidationError("TrialRunRequest", err, body) from err
