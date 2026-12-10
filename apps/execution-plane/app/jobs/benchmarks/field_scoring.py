"""Field-by-field scoring for extraction datasets (receipts, invoices, forms).

A dataset declares its fields once: name plus type (text, number, money, date, list).
Each case expects a JSON object. A model's answer is parsed as JSON and compared field by field
after normalizing values by type, so "$12.50" matches 12.5 and "04/03/2026" can match 2026-03-04.

Scores per case:
- field_accuracy: share of declared fields the model got right.
- line_item_f1: mean F1 over list fields (items matched after normalizing).
- field:<name>: 1.0 or 0.0 for each field, so results can show accuracy per field.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal

FieldType = Literal["text", "number", "money", "date", "list"]
FIELD_TYPES: frozenset[str] = frozenset({"text", "number", "money", "date", "list"})
FIELD_SCORE_PREFIX = "field:"
FIELD_METRICS = frozenset({"field_accuracy", "line_item_f1"})


@dataclass(frozen=True)
class FieldSpec:
    name: str
    type: FieldType


def parse_field_schema(raw: Any) -> list[FieldSpec]:
    """Read `dataset.field_schema`. Unknown types fall back to text; bad entries are skipped."""
    if not isinstance(raw, list):
        return []
    fields: list[FieldSpec] = []
    seen: set[str] = set()
    for entry in raw:
        if not isinstance(entry, dict):
            continue
        name = entry.get("name")
        if not isinstance(name, str) or not name.strip() or name in seen:
            continue
        field_type = entry.get("type") if entry.get("type") in FIELD_TYPES else "text"
        seen.add(name)
        fields.append(FieldSpec(name=name, type=field_type))  # type: ignore[arg-type]
    return fields


# ── JSON extraction ────────────────────────────────────────────────────

_FENCE = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL | re.IGNORECASE)


def parse_json_object(text: Any) -> dict[str, Any] | None:
    """The first JSON object in a model answer, allowing code fences and leading prose."""
    if isinstance(text, dict):
        return text
    if not isinstance(text, str):
        return None
    candidates = [match.group(1) for match in _FENCE.finditer(text)] + [text]
    for candidate in candidates:
        stripped = candidate.strip()
        try:
            value = json.loads(stripped)
        except (ValueError, TypeError):
            start, end = stripped.find("{"), stripped.rfind("}")
            if start == -1 or end <= start:
                continue
            try:
                value = json.loads(stripped[start : end + 1])
            except (ValueError, TypeError):
                continue
        if isinstance(value, dict):
            return value
    return None


def _lookup(obj: dict[str, Any], name: str) -> tuple[bool, Any]:
    if name in obj:
        return True, obj[name]
    lowered = name.casefold()
    for key, value in obj.items():
        if isinstance(key, str) and key.casefold() == lowered:
            return True, value
    return False, None


# ── Normalizers ────────────────────────────────────────────────────────


def normalize_text(value: Any) -> str:
    text = (
        value
        if isinstance(value, str)
        else json.dumps(value, sort_keys=True) if value is not None else ""
    )
    text = re.sub(r"\s+", " ", text.casefold()).strip()
    return text.rstrip(".,;:")


def _to_number(value: Any, *, money: bool) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if not isinstance(value, str):
        return None
    text = value.strip()
    negative = text.startswith("-") or (text.startswith("(") and text.endswith(")"))
    digits = re.sub(r"[^0-9.,]", "", text)
    if not digits or not re.search(r"\d", digits):
        return None
    if money and "," in digits and "." in digits:
        decimal = "." if digits.rfind(".") > digits.rfind(",") else ","
        thousands = "," if decimal == "." else "."
        digits = digits.replace(thousands, "").replace(decimal, ".")
    elif money and "," in digits and re.search(r",\d{2}$", digits) and digits.count(",") == 1:
        digits = digits.replace(",", ".")
    else:
        digits = digits.replace(",", "")
    try:
        number = float(digits)
    except ValueError:
        return None
    return -number if negative else number


_DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%Y.%m.%d",
    "%d %b %Y",
    "%d %B %Y",
    "%b %d %Y",
    "%B %d %Y",
    "%b %d, %Y",
    "%B %d, %Y",
    "%d-%b-%Y",
    "%Y%m%d",
)
_NUMERIC_DATE = re.compile(r"^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$")


def date_candidates(value: Any) -> set[str]:
    """ISO dates a value could mean. An ambiguous day/month date yields both readings."""
    if not isinstance(value, str):
        return set()
    text = re.sub(r"\s+", " ", value.strip())
    text = re.split(r"[T ]\d{1,2}:\d{2}", text)[0].strip()
    found: set[str] = set()
    numeric = _NUMERIC_DATE.match(text)
    if numeric:
        first, second, year = (int(part) for part in numeric.groups())
        if year < 100:
            year += 2000
        for day, month in ((first, second), (second, first)):
            try:
                found.add(datetime(year, month, day).date().isoformat())
            except ValueError:
                continue
        return found
    for fmt in _DATE_FORMATS:
        try:
            found.add(datetime.strptime(text, fmt).date().isoformat())
        except ValueError:
            continue
    return found


def _canonical_item_value(value: Any) -> str:
    number = _to_number(value, money=True)
    if number is not None:
        return f"{round(number, 4):g}"
    return normalize_text(value)


def _canonical_item(item: Any) -> str:
    if isinstance(item, dict):
        parts = sorted(
            (str(key).casefold(), _canonical_item_value(value)) for key, value in item.items()
        )
        return json.dumps(parts)
    return _canonical_item_value(item)


def list_f1(expected: Any, actual: Any) -> float:
    """F1 over list items after normalizing each item. Two empty lists score 1."""
    expected_items = expected if isinstance(expected, list) else []
    actual_items = actual if isinstance(actual, list) else []
    if not expected_items and not actual_items:
        return 1.0
    expected_counts = Counter(_canonical_item(item) for item in expected_items)
    actual_counts = Counter(_canonical_item(item) for item in actual_items)
    overlap = sum((expected_counts & actual_counts).values())
    if overlap == 0:
        return 0.0
    precision = overlap / sum(actual_counts.values())
    recall = overlap / sum(expected_counts.values())
    return round(2 * precision * recall / (precision + recall), 4)


def field_matches(field_type: FieldType, expected: Any, actual: Any) -> bool:
    if field_type == "list":
        return list_f1(expected, actual) == 1.0
    if field_type in ("number", "money"):
        money = field_type == "money"
        want, got = _to_number(expected, money=money), _to_number(actual, money=money)
        if want is None or got is None:
            return normalize_text(expected) == normalize_text(actual)
        places = 2 if money else 6
        return round(want, places) == round(got, places)
    if field_type == "date":
        want, got = date_candidates(expected), date_candidates(actual)
        if want and got:
            return bool(want & got)
        return normalize_text(expected) == normalize_text(actual)
    return normalize_text(expected) == normalize_text(actual)


# ── Scores ─────────────────────────────────────────────────────────────


def score_fields(
    fields: list[FieldSpec],
    expected_output: Any,
    actual_output: Any,
) -> dict[str, float]:
    """Per-case field scores. Empty when the case has no expected object or no declared field."""
    expected = parse_json_object(expected_output)
    if not fields or expected is None:
        return {}
    actual = parse_json_object(actual_output) or {}
    scores: dict[str, float] = {}
    list_scores: list[float] = []
    correct = 0
    counted = 0
    for spec in fields:
        present, want = _lookup(expected, spec.name)
        if not present:
            continue
        _, got = _lookup(actual, spec.name)
        counted += 1
        if spec.type == "list":
            f1 = list_f1(want, got)
            list_scores.append(f1)
            ok = f1 == 1.0
        else:
            ok = field_matches(spec.type, want, got)
        correct += 1 if ok else 0
        scores[f"{FIELD_SCORE_PREFIX}{spec.name}"] = 1.0 if ok else 0.0
    if counted == 0:
        return {}
    scores["field_accuracy"] = round(correct / counted, 4)
    if list_scores:
        scores["line_item_f1"] = round(sum(list_scores) / len(list_scores), 4)
    return scores


def summary_score_keys(metrics: list[str], row_scores: dict[str, float]) -> list[str]:
    """Requested metrics plus per-field keys, so summaries carry accuracy per field."""
    extra = [key for key in row_scores if key.startswith(FIELD_SCORE_PREFIX) and key not in metrics]
    return [*metrics, *extra]
