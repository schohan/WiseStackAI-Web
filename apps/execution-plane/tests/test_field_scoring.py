"""Field-by-field extraction scoring: normalizers, metrics, aggregation and ranking."""

from app.contracts.schemas import BackendModelSummary
from app.jobs.benchmarks.benchmark_engine import BenchmarkEngine, RecordScore
from app.jobs.benchmarks.dataset_normalizer import NormalizedRecord
from app.jobs.benchmarks.field_scoring import (
    FieldSpec,
    date_candidates,
    field_matches,
    list_f1,
    parse_field_schema,
    parse_json_object,
    score_fields,
)
from app.jobs.benchmarks.model_ranking import _quality

RECEIPT = [
    FieldSpec("merchant", "text"),
    FieldSpec("date", "date"),
    FieldSpec("total", "money"),
    FieldSpec("line_items", "list"),
]
EXPECTED = {
    "merchant": "Blue Bottle Coffee",
    "date": "2026-03-04",
    "total": "12.50",
    "line_items": [{"name": "Latte", "price": 5.5}, {"name": "Croissant", "price": 7}],
}


def test_parse_field_schema_skips_bad_entries_and_defaults_type() -> None:
    fields = parse_field_schema(
        [
            {"name": "total", "type": "money"},
            {"name": "note", "type": "weird"},
            {"type": "date"},
            "x",
        ]
    )
    assert fields == [FieldSpec("total", "money"), FieldSpec("note", "text")]
    assert parse_field_schema(None) == []


def test_parse_json_object_handles_fences_and_prose() -> None:
    assert parse_json_object('Here you go:\n```json\n{"total": 5}\n```') == {"total": 5}
    assert parse_json_object('The answer is {"total": 5}.') == {"total": 5}
    assert parse_json_object("no json") is None


def test_money_number_text_and_date_normalizers() -> None:
    assert field_matches("money", "12.50", "$12.5")
    assert field_matches("money", "1,234.56", "1.234,56 EUR")
    assert field_matches("money", "12,50", "12.50")
    assert not field_matches("money", "12.50", "12.05")
    assert field_matches("number", "3", 3.0)
    assert field_matches("text", "Blue Bottle Coffee", "  blue bottle coffee. ")
    assert field_matches("date", "2026-03-04", "March 4, 2026")
    # Ambiguous numeric dates count when either reading matches.
    assert field_matches("date", "2026-03-04", "04/03/2026")
    assert field_matches("date", "2026-03-04", "03/04/2026")
    assert date_candidates("31/01/2026") == {"2026-01-31"}


def test_list_f1_matches_items_after_normalizing() -> None:
    assert list_f1(["a", "b"], ["B", "a"]) == 1.0
    assert list_f1([{"name": "Latte", "price": 5.5}], [{"price": "5.50", "name": "latte"}]) == 1.0
    assert list_f1(["a", "b"], ["a"]) == 0.6667
    assert list_f1([], []) == 1.0
    assert list_f1(["a"], []) == 0.0


def test_score_fields_reports_each_field_and_overall_accuracy() -> None:
    answer = (
        '```json\n{"merchant": "BLUE BOTTLE COFFEE", "date": "04/03/2026", "total": "$12.50",'
        ' "line_items": [{"name": "Latte", "price": "5.50"}]}\n```'
    )
    scores = score_fields(RECEIPT, EXPECTED, answer)
    assert scores["field:merchant"] == 1.0
    assert scores["field:date"] == 1.0
    assert scores["field:total"] == 1.0
    assert scores["field:line_items"] == 0.0
    assert scores["field_accuracy"] == 0.75
    assert scores["line_item_f1"] == 0.6667


def test_score_fields_counts_only_fields_the_case_expects() -> None:
    scores = score_fields(RECEIPT, {"total": "9.99"}, '{"total": 9.99, "merchant": "x"}')
    assert scores == {"field:total": 1.0, "field_accuracy": 1.0}
    assert score_fields(RECEIPT, "not json", '{"total": 1}') == {}
    assert score_fields([], EXPECTED, "{}") == {}


def test_engine_adds_field_scores_and_summaries_carry_them() -> None:
    record = NormalizedRecord(
        index=0,
        input="Receipt text",
        expected_output='{"merchant": "Blue Bottle Coffee", "total": "12.50"}',
        kind="structured_output",
        raw_expected={
            "type": "equals",
            "value": {"merchant": "Blue Bottle Coffee", "total": "12.50"},
        },
    )
    fields = [FieldSpec("merchant", "text"), FieldSpec("total", "money")]
    good = BenchmarkEngine.score(
        record=record,
        actual_output='{"merchant": "blue bottle coffee", "total": 12.5}',
        actual_tools=[],
        metrics=["field_accuracy"],
        field_schema=fields,
    )
    assert good.scores == {"field:merchant": 1.0, "field:total": 1.0, "field_accuracy": 1.0}
    half = BenchmarkEngine.score(
        record=record,
        actual_output='{"merchant": "Peet\'s", "total": 12.5}',
        actual_tools=[],
        metrics=["field_accuracy"],
        field_schema=fields,
    )
    run = BenchmarkEngine.aggregate([good, half], ["field_accuracy"])
    assert run.scores == {"field_accuracy": 0.75, "field:merchant": 0.5, "field:total": 1.0}


def test_field_metrics_without_a_schema_score_nothing() -> None:
    record = NormalizedRecord(index=0, input="x", expected_output='{"total": 1}')
    score = BenchmarkEngine.score(
        record=record, actual_output='{"total": 1}', actual_tools=[], metrics=["field_accuracy"]
    )
    assert score == RecordScore(scores={}, matched_tools=0, expected_tools=0)


def test_ranking_uses_field_accuracy_and_ignores_per_field_keys() -> None:
    assert _quality({"field_accuracy": 0.8, "field:total": 0.0, "formatCompliance": 1.0}) == 0.8
    assert _quality({"formatCompliance": 1.0, "field:total": 0.0}) == 1.0
    _ = BackendModelSummary  # summary rows reuse the same score maps
