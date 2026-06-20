#!/usr/bin/env bash
# Regenerate Pydantic models from repo-root contracts/*.schema.json
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
CONTRACTS="${ROOT}/contracts"
OUTPUT="$(cd "$(dirname "$0")/.." && pwd)/app/core/schemas_generated.py"

if ! command -v datamodel-codegen >/dev/null 2>&1; then
  echo "Install dev deps first: pip install -e '.[dev]'"
  exit 1
fi

datamodel-codegen \
  --input "${CONTRACTS}" \
  --input-file-type jsonschema \
  --output "${OUTPUT}" \
  --output-model-type pydantic_v2.BaseModel \
  --use-schema-description \
  --use-field-description \
  --target-python-version 3.12

echo "Generated ${OUTPUT}"
