"""Stdout, rotating files, or Splunk HEC.

A system admin picks one sink. File mode rotates when the active file
reaches max_bytes and keeps only backup_count completed files.
"""

from __future__ import annotations

import json
import logging
import os
import queue
import socket
import ssl
import sys
import threading
import urllib.error
import urllib.request
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any

import structlog

from app.config import Settings

_SECRET_NAMES = {
    "api_key",
    "apikey",
    "authorization",
    "password",
    "secret",
    "token",
    "credential",
    "credentials",
    "hec_token",
}
_SECRET_SUFFIXES = (
    "_api_key",
    "_token",
    "_secret",
    "_password",
    "_credential",
    "_credentials",
)
_HANDLER_MARK = "_wisestack_log"
_HOSTNAME = socket.gethostname()


def _is_secret(key: str) -> bool:
    name = key.lower().replace("-", "_")
    return name in _SECRET_NAMES or name.endswith(_SECRET_SUFFIXES)


def _redact_value(value: object, depth: int = 0) -> object:
    if depth > 4:
        return value
    if isinstance(value, dict):
        cleaned: dict[object, object] = {}
        for key, item in value.items():
            if isinstance(key, str) and _is_secret(key):
                cleaned[key] = "[redacted]"
            else:
                cleaned[key] = _redact_value(item, depth + 1)
        return cleaned
    if isinstance(value, list):
        return [_redact_value(item, depth + 1) for item in value[:100]]
    return value


def redact_event(_logger: object, _method: str, event_dict: dict[str, Any]) -> dict[str, Any]:
    for key in list(event_dict):
        if _is_secret(str(key)):
            event_dict[key] = "[redacted]"
        else:
            event_dict[key] = _redact_value(event_dict[key])
    return event_dict


def add_process_context(
    _logger: object,
    _method: str,
    event_dict: dict[str, Any],
) -> dict[str, Any]:
    event_dict.setdefault("service", "execution-plane")
    event_dict.setdefault("host", _HOSTNAME)
    event_dict.setdefault("pid", os.getpid())
    return event_dict


def validate_log_settings(settings: Settings) -> None:
    if settings.log_max_bytes < 1:
        raise ValueError("log_max_bytes must be a positive number of bytes")
    if settings.log_backup_count < 1:
        raise ValueError("log_backup_count must be at least 1")
    if settings.log_sink == "file":
        name = settings.log_file_name.strip()
        if not name or Path(name).name != name:
            raise ValueError("log_file_name must be a file name, not a path")
    if settings.log_sink == "splunk":
        url = settings.splunk_hec_url.strip()
        if not url.startswith(("https://", "http://")):
            raise ValueError("EXEC_SPLUNK_HEC_URL must be an http(s) URL when log sink is splunk")
        if not settings.splunk_hec_token.strip():
            raise ValueError("EXEC_SPLUNK_HEC_TOKEN is required when log sink is splunk")


def post_hec(
    *,
    url: str,
    token: str,
    body: str,
    verify_tls: bool,
    timeout: float,
) -> int:
    request = urllib.request.Request(
        url,
        data=body.encode("utf-8"),
        headers={
            "Authorization": f"Splunk {token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    context = ssl.create_default_context()
    if not verify_tls:
        context.check_hostname = False
        context.verify_mode = ssl.CERT_NONE
    try:
        with urllib.request.urlopen(request, timeout=timeout, context=context) as response:
            response.read()
            return int(response.status)
    except urllib.error.HTTPError as err:
        raise RuntimeError(f"splunk hec returned HTTP {err.code}") from None


class SplunkHecHandler(logging.Handler):
    """Queue HEC events so a slow Splunk does not stall a workflow."""

    def __init__(
        self,
        *,
        url: str,
        token: str,
        index: str,
        source: str,
        sourcetype: str,
        verify_tls: bool = True,
        timeout: float = 3.0,
        queue_size: int = 5000,
    ) -> None:
        super().__init__()
        self.url = url
        self.token = token
        self.index = index.strip()
        self.source = source
        self.sourcetype = sourcetype
        self.verify_tls = verify_tls
        self.timeout = timeout
        self._queue: queue.Queue[dict[str, object]] = queue.Queue(maxsize=queue_size)
        self._stop = threading.Event()
        self._dropped = 0
        self._failures = 0
        self._thread = threading.Thread(target=self._run, name="splunk-log", daemon=True)
        self._thread.start()

    def emit(self, record: logging.LogRecord) -> None:
        try:
            line = self.format(record).strip()
            event: object = json.loads(line) if line.startswith("{") else line
            payload: dict[str, object] = {
                "event": event,
                "source": self.source,
                "sourcetype": self.sourcetype,
            }
            if self.index:
                payload["index"] = self.index
            self._queue.put_nowait(payload)
        except queue.Full:
            self._dropped += 1
            self._note_failure(f"splunk log queue full; dropped {self._dropped}")
        except Exception:  # noqa: BLE001 — a bad record must not break the workflow
            self.handleError(record)

    def flush(self) -> None:
        super().flush()
        self._queue.join()

    def close(self) -> None:
        self._stop.set()
        self._thread.join(timeout=5)
        super().close()

    def _run(self) -> None:
        while not self._stop.is_set() or not self._queue.empty():
            try:
                payload = self._queue.get(timeout=0.2)
            except queue.Empty:
                continue
            try:
                body = json.dumps(payload, separators=(",", ":"))
                post_hec(
                    url=self.url,
                    token=self.token,
                    body=body,
                    verify_tls=self.verify_tls,
                    timeout=self.timeout,
                )
            except Exception as err:  # noqa: BLE001 — delivery failure must not stop the worker
                self._note_failure(str(err))
            finally:
                self._queue.task_done()

    def _note_failure(self, message: str) -> None:
        self._failures += 1
        if self._failures == 1 or self._failures % 100 == 0:
            sys.stderr.write(f"splunk log delivery failed: {message}\n")


def _shared_processors() -> list[Any]:
    return [
        structlog.contextvars.merge_contextvars,
        add_process_context,
        redact_event,
        structlog.processors.add_log_level,
        structlog.processors.TimeStamper(fmt="iso"),
    ]


def _close_our_handlers() -> None:
    root = logging.getLogger()
    for handler in list(root.handlers):
        if getattr(handler, _HANDLER_MARK, False):
            root.removeHandler(handler)
            handler.close()


class ByteRotatingFileHandler(RotatingFileHandler):
    """Rotate using the file's byte size.

    The stdlib handler measures a text-mode stream with tell(), which is not
    a byte count. A single event larger than the cap is kept whole; the next
    event starts a new file.
    """

    def shouldRollover(self, record: logging.LogRecord) -> bool:  # type: ignore[override]
        if self.maxBytes <= 0:
            return False
        if self.stream is None:
            self.stream = self._open()
        else:
            self.stream.flush()
        try:
            size = os.path.getsize(self.baseFilename)
        except OSError:
            size = 0
        if size <= 0:
            return False
        incoming = len(f"{self.format(record)}\n".encode())
        return size + incoming > self.maxBytes


def log_dir_base() -> Path:
    """Source checkouts resolve a relative log dir from this service.

    An installed image has no project file beside the package, so a relative
    dir follows the process working directory. Absolute dirs are unchanged.
    """
    service_dir = Path(__file__).resolve().parents[2]
    if (service_dir / "pyproject.toml").is_file():
        return service_dir
    return Path.cwd()


def resolve_log_dir(log_dir: str, *, base: Path | None = None) -> Path:
    raw = log_dir.strip() or "./logs"
    path = Path(raw)
    if path.is_absolute():
        return path
    return ((base or log_dir_base()) / path).resolve()


def _file_handler(settings: Settings) -> logging.Handler:
    directory = resolve_log_dir(settings.log_dir)
    directory.mkdir(parents=True, exist_ok=True)
    return ByteRotatingFileHandler(
        directory / settings.log_file_name.strip(),
        maxBytes=settings.log_max_bytes,
        backupCount=settings.log_backup_count,
        encoding="utf-8",
    )


def _build_handler(settings: Settings) -> logging.Handler:
    if settings.log_sink == "file":
        handler = _file_handler(settings)
    elif settings.log_sink == "splunk":
        handler = SplunkHecHandler(
            url=settings.splunk_hec_url.strip(),
            token=settings.splunk_hec_token.strip(),
            index=settings.splunk_hec_index,
            source=settings.splunk_hec_source,
            sourcetype=settings.splunk_hec_sourcetype,
            verify_tls=settings.splunk_hec_verify_tls,
        )
    else:
        raise ValueError(f"unsupported log sink: {settings.log_sink}")
    setattr(handler, _HANDLER_MARK, True)
    return handler


def configure_logging(settings: Settings) -> None:
    validate_log_settings(settings)
    numeric_level = getattr(logging, settings.log_level.upper(), logging.INFO)
    _close_our_handlers()

    if settings.log_sink == "stdout":
        structlog.configure(
            processors=[*_shared_processors(), structlog.processors.JSONRenderer()],
            wrapper_class=structlog.make_filtering_bound_logger(numeric_level),
            logger_factory=structlog.PrintLoggerFactory(),
            cache_logger_on_first_use=False,
        )
        return

    structlog.configure(
        processors=[
            *_shared_processors(),
            structlog.stdlib.ProcessorFormatter.wrap_for_formatter,
        ],
        wrapper_class=structlog.make_filtering_bound_logger(numeric_level),
        logger_factory=structlog.stdlib.LoggerFactory(),
        cache_logger_on_first_use=False,
    )
    formatter = structlog.stdlib.ProcessorFormatter(
        processors=[structlog.processors.JSONRenderer()],
    )
    handler = _build_handler(settings)
    handler.setFormatter(formatter)
    handler.setLevel(numeric_level)
    root = logging.getLogger()
    root.setLevel(numeric_level)
    root.addHandler(handler)


def shutdown_logging() -> None:
    _close_our_handlers()


def active_log_fields(settings: Settings) -> dict[str, object]:
    """Startup fields. The Splunk token is never included."""
    fields: dict[str, object] = {"log_sink": settings.log_sink}
    if settings.log_sink == "file":
        fields["log_dir"] = str(resolve_log_dir(settings.log_dir))
        fields["log_file_name"] = settings.log_file_name
        fields["log_max_bytes"] = settings.log_max_bytes
        fields["log_backup_count"] = settings.log_backup_count
    elif settings.log_sink == "splunk":
        fields["splunk_hec_url"] = settings.splunk_hec_url
        fields["splunk_index"] = settings.splunk_hec_index
        fields["splunk_sourcetype"] = settings.splunk_hec_sourcetype
    return fields
