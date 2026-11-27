"""Validate inbound golden synthesis payloads."""

from __future__ import annotations

from pydantic import ValidationError

from app.contracts.schemas import GoldenSynthesisRequest


class ContractValidationError(Exception):
    def __init__(self, contract: str, error: ValidationError, raw: object) -> None:
        self.contract = contract
        self.issues = error.errors()
        self.raw = raw
        super().__init__(contract)


def parse_synthesis_submit_payload(body: object) -> GoldenSynthesisRequest:
    try:
        return GoldenSynthesisRequest.model_validate(body)
    except ValidationError as err:
        raise ContractValidationError("GoldenSynthesisRequest", err, body) from err
