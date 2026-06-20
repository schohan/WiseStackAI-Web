#!/usr/bin/env bash
# Fail CI if datamodel-codegen output drifts from committed schemas_generated.py
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "${SCRIPT_DIR}/.."

if [[ ! -f app/core/schemas_generated.py ]]; then
  echo "schemas_generated.py not committed yet — run scripts/generate-schemas.sh"
  exit 0
fi

TMP="$(mktemp)"
cp app/core/schemas_generated.py "${TMP}"
bash scripts/generate-schemas.sh >/dev/null

if ! diff -q app/core/schemas_generated.py "${TMP}" >/dev/null; then
  echo "schemas_generated.py is out of date — run scripts/generate-schemas.sh"
  diff -u "${TMP}" app/core/schemas_generated.py || true
  rm "${TMP}"
  exit 1
fi

rm "${TMP}"
echo "schemas_generated.py is up to date"
