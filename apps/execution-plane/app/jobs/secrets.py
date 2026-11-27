"""Seal provider API keys before they are written to the job database."""

from __future__ import annotations

import base64
import hashlib
from typing import Any

from cryptography.fernet import Fernet, InvalidToken

_PREFIX = "fernet:"


def fernet_for(secret: str | None) -> Fernet | None:
    if not secret or not secret.strip():
        return None
    digest = hashlib.sha256(secret.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def seal_secrets(value: Any, fernet: Fernet | None) -> Any:
    if isinstance(value, dict):
        sealed: dict[str, Any] = {}
        for key, item in value.items():
            if key == "api_key" and isinstance(item, str) and item and fernet is not None:
                if item.startswith(_PREFIX):
                    sealed[key] = item
                else:
                    token = fernet.encrypt(item.encode()).decode()
                    sealed[key] = f"{_PREFIX}{token}"
            else:
                sealed[key] = seal_secrets(item, fernet)
        return sealed
    if isinstance(value, list):
        return [seal_secrets(item, fernet) for item in value]
    return value


def unseal_secrets(value: Any, fernet: Fernet | None) -> Any:
    if isinstance(value, dict):
        opened: dict[str, Any] = {}
        for key, item in value.items():
            if key == "api_key" and isinstance(item, str) and item.startswith(_PREFIX) and fernet:
                token = item[len(_PREFIX) :]
                try:
                    opened[key] = fernet.decrypt(token.encode()).decode()
                except InvalidToken:
                    opened[key] = item
            else:
                opened[key] = unseal_secrets(item, fernet)
        return opened
    if isinstance(value, list):
        return [unseal_secrets(item, fernet) for item in value]
    return value


def strip_secrets(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: strip_secrets(item) for key, item in value.items() if key != "api_key"}
    if isinstance(value, list):
        return [strip_secrets(item) for item in value]
    return value


def redact_secrets(value: Any) -> Any:
    if isinstance(value, dict):
        redacted: dict[str, Any] = {}
        for key, item in value.items():
            if key == "api_key" and item:
                redacted[key] = "[redacted]"
            else:
                redacted[key] = redact_secrets(item)
        return redacted
    if isinstance(value, list):
        return [redact_secrets(item) for item in value]
    return value
