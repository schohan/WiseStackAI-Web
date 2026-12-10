"""Rotating files and Splunk HEC for workflow logs."""

from __future__ import annotations

import json
import logging
from pathlib import Path

import pytest
import structlog

from app.config import Settings, parse_log_max_bytes
from app.observability.logging_setup import configure_logging, resolve_log_dir
from app.observability.workflow_log import workflow_scope


@pytest.fixture(autouse=True)
def restore_stdout_logs():
    yield
    configure_logging(Settings(log_level="WARNING", log_sink="stdout"))


def _read_json_lines(directory: Path) -> list[dict]:
    rows: list[dict] = []
    for path in sorted(directory.iterdir()):
        text = path.read_text(encoding="utf-8").strip()
        if not text:
            continue
        for line in text.splitlines():
            rows.append(json.loads(line))
    return rows


def test_file_sink_keeps_workflow_ids_and_redacts_secrets(tmp_path: Path) -> None:
    configure_logging(
        Settings(
            log_level="INFO",
            log_sink="file",
            log_dir=str(tmp_path),
            log_file_name="execution-plane.log",
            log_max_bytes=1_000_000,
            log_backup_count=2,
        )
    )
    with workflow_scope(workflow="benchmark", org_id="org_1", run_id="run_1", job_id="run_1"):
        structlog.get_logger().info(
            "workflow_started",
            phase="run",
            api_key="sk-live",
            model_count=2,
        )
    structlog.get_logger().info("after_workflow")
    logging.getLogger().handlers[-1].flush()

    rows = _read_json_lines(tmp_path)
    started = next(row for row in rows if row["event"] == "workflow_started")
    assert started["workflow"] == "benchmark"
    assert started["org_id"] == "org_1"
    assert started["run_id"] == "run_1"
    assert started["job_id"] == "run_1"
    assert started["service"] == "execution-plane"
    assert started["api_key"] == "[redacted]"
    assert started["model_count"] == 2
    after = next(row for row in rows if row["event"] == "after_workflow")
    assert "org_id" not in after


def test_file_rotation_keeps_only_the_configured_count(tmp_path: Path) -> None:
    max_bytes = 1200
    configure_logging(
        Settings(
            log_level="INFO",
            log_sink="file",
            log_dir=str(tmp_path),
            log_file_name="execution-plane.log",
            log_max_bytes=max_bytes,
            log_backup_count=2,
        )
    )
    log = structlog.get_logger()
    for index in range(25):
        log.info("workflow_started", phase="run", seq=index, pad="x" * 80)
    logging.getLogger().handlers[-1].flush()

    names = sorted(path.name for path in tmp_path.iterdir())
    assert names == ["execution-plane.log", "execution-plane.log.1", "execution-plane.log.2"]
    for path in tmp_path.iterdir():
        assert path.stat().st_size <= max_bytes


def test_splunk_sink_posts_an_event_without_the_token(monkeypatch: pytest.MonkeyPatch) -> None:
    bodies: list[str] = []

    def fake_post(**kwargs: object) -> int:
        bodies.append(str(kwargs["body"]))
        assert kwargs["token"] == "super-secret-token"
        assert kwargs["url"] == "https://splunk.example:8088/services/collector/event"
        return 200

    monkeypatch.setattr("app.observability.logging_setup.post_hec", fake_post)
    configure_logging(
        Settings(
            log_level="INFO",
            log_sink="splunk",
            splunk_hec_url="https://splunk.example:8088/services/collector/event",
            splunk_hec_token="super-secret-token",
            splunk_hec_index="wisestack",
            splunk_hec_source="execution-plane",
        )
    )
    with workflow_scope(workflow="synthesis", org_id="org_9", job_id="job_9"):
        structlog.get_logger().info("workflow_started", phase="run")
    logging.getLogger().handlers[-1].flush()

    assert len(bodies) == 1
    assert "super-secret-token" not in bodies[0]
    payload = json.loads(bodies[0])
    assert payload["index"] == "wisestack"
    assert payload["source"] == "execution-plane"
    assert payload["sourcetype"] == "wisestack:workflow"
    assert payload["event"]["workflow"] == "synthesis"
    assert payload["event"]["org_id"] == "org_9"
    assert payload["event"]["job_id"] == "job_9"


def test_splunk_sink_requires_a_token() -> None:
    with pytest.raises(ValueError, match="EXEC_SPLUNK_HEC_TOKEN"):
        configure_logging(
            Settings(
                log_sink="splunk",
                splunk_hec_url="https://splunk.example/services/collector/event",
            )
        )


def test_backup_count_must_be_positive() -> None:
    with pytest.raises(ValueError, match="log_backup_count"):
        configure_logging(Settings(log_sink="file", log_backup_count=0, log_dir="logs"))


def test_log_max_bytes_accepts_mb_and_gb() -> None:
    ten_mb = 10 * 1024 * 1024
    one_gb = 1024**3
    assert parse_log_max_bytes("10MB") == ten_mb
    assert parse_log_max_bytes("10mb") == ten_mb
    assert parse_log_max_bytes("10 MB") == ten_mb
    assert parse_log_max_bytes("1gb") == one_gb
    assert parse_log_max_bytes("1GB") == one_gb
    assert parse_log_max_bytes("4096") == 4096
    assert Settings(log_max_bytes="10mb").log_max_bytes == ten_mb
    assert Settings(log_max_bytes="1GB").log_max_bytes == one_gb


def test_log_max_bytes_rejects_unknown_units() -> None:
    with pytest.raises(ValueError, match="10MB or 1GB"):
        parse_log_max_bytes("10tb")
    with pytest.raises(ValueError, match="1MB or 1GB"):
        parse_log_max_bytes("0MB")


def test_relative_log_dir_resolves_from_the_service_root(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    service = tmp_path / "apps" / "execution-plane"
    service.mkdir(parents=True)
    shared = tmp_path / "logs"
    monkeypatch.setattr("app.observability.logging_setup.log_dir_base", lambda: service)
    assert resolve_log_dir("../../logs") == shared.resolve()

    configure_logging(
        Settings(
            log_level="INFO",
            log_sink="file",
            log_dir="../../logs",
            log_file_name="execution-plane.log",
            log_max_bytes=1_000_000,
            log_backup_count=2,
        )
    )
    structlog.get_logger().info("workflow_started", phase="run")
    logging.getLogger().handlers[-1].flush()
    assert (shared / "execution-plane.log").is_file()


def test_absolute_log_dir_stays_put(tmp_path: Path) -> None:
    assert resolve_log_dir(str(tmp_path)) == tmp_path


def test_log_file_name_cannot_be_a_path(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="log_file_name"):
        configure_logging(
            Settings(
                log_sink="file",
                log_dir=str(tmp_path),
                log_file_name="../execution-plane.log",
            )
        )
