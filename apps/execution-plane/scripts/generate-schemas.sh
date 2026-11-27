#!/usr/bin/env bash
# Regenerate Pydantic models from repo-root contracts/*.schema.json
set -euo pipefail

SERVICE_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CONTRACTS="${SERVICE_DIR}/../../contracts"
OUTPUT="${1:-${SERVICE_DIR}/app/contracts/schemas_generated}"

if ! command -v datamodel-codegen >/dev/null 2>&1; then
  echo "Install dev deps first: pip install -e '.[dev]'"
  exit 1
fi

SCHEMA_WORK="$(mktemp -d)"
trap 'rm -rf "$SCHEMA_WORK"' EXIT
SCHEMA_INPUT="${SCHEMA_WORK}/contracts"
mkdir -p "${SCHEMA_INPUT}"
cp "${CONTRACTS}"/*.schema.json "${SCHEMA_INPUT}/"
mkdir -p "${OUTPUT}"

datamodel-codegen \
  --input "${SCHEMA_INPUT}" \
  --input-file-type jsonschema \
  --output "${OUTPUT}" \
  --disable-timestamp \
  --output-model-type pydantic_v2.BaseModel \
  --use-schema-description \
  --use-field-description \
  --target-python-version 3.12

echo "Generated ${OUTPUT}"
