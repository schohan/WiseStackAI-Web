"""Validate inbound Quick Compare submit payloads."""

from __future__ import annotations

from pydantic import ValidationError

from app.contracts.schemas import QuickCompareRunRequest


class ContractValidationError(Exception):
    def __init__(self, contract: str, error: ValidationError, raw: object) -> None:
        self.contract = contract
        self.issues = error.errors()
        self.raw = raw
        super().__init__(contract)


def parse_quick_compare_submit_payload(body: object) -> QuickCompareRunRequest:
    try:
        return QuickCompareRunRequest.model_validate(body)
    except ValidationError as err:
        raise ContractValidationError("QuickCompareRunRequest", err, body) from err
