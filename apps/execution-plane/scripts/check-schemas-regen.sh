#!/usr/bin/env bash
# Compare regenerated bindings with the checked-in directory when present.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "${SCRIPT_DIR}/.."

GENERATED=app/contracts/schemas_generated
if [[ ! -d "${GENERATED}" ]]; then
  echo "Generated bindings are optional. Run scripts/generate-schemas.sh to create them."
  exit 0
fi

TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT
bash scripts/generate-schemas.sh "${TMP}/generated" >/dev/null

if ! diff -ru --exclude=__pycache__ "${GENERATED}" "${TMP}/generated"; then
  echo "Generated bindings are out of date. Run scripts/generate-schemas.sh."
  exit 1
fi

echo "Generated bindings are up to date"
