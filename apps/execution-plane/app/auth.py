"""Bearer token authentication for internal routes."""

from __future__ import annotations

import hmac

from fastapi import Header, HTTPException


def require_bearer(authorization: str | None = Header(default=None), *, token: str) -> None:
    if not authorization:
        raise HTTPException(
            status_code=401,
            detail={"error": "unauthorized", "reason": "missing_authorization"},
        )
    parts = authorization.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise HTTPException(
            status_code=401,
            detail={"error": "unauthorized", "reason": "invalid_authorization_scheme"},
        )
    if not hmac.compare_digest(parts[1], token):
        raise HTTPException(
            status_code=401,
            detail={"error": "unauthorized", "reason": "invalid_token"},
        )
