# Execution plane runbook

The process is one uvicorn worker. Jobs live in Postgres (`EXEC_JOB_DATABASE_URL`). The web app polls and, when `EXEC_CONTROL_PLANE_URL` is set, also receives status, trace, and result posts. Polling still finishes a run if a callback fails.

Production variables are listed in `.env.production.example`. Leave `MOCK_DEFAULT_SCENARIO` unset on the web process.

## Drain

1. Stop new submits. Take the web app out of rotation or stop the routes that call `POST /evals/run`, `POST /synthesis/run`, and `POST /model-matcher/run`.
2. Watch `GET /admin/overview` (bearer `INTERNAL_SERVICE_TOKEN`) until `eval_jobs_active`, `synthesis_jobs_active`, and `model_matcher_jobs_active` are zero.
3. Deploy. In-flight work that was still running resumes from the last checkpoint when the new process starts. Do not delete the job database as part of the deploy.

## Workflow logs

An admin sets `EXEC_LOG_SINK` to `file` or `splunk` (the web process uses `LOG_SINK`). Restart the process after a change. File mode writes `execution-plane.log` into `EXEC_LOG_DIR`. A relative directory is resolved from the service directory (`src-api/services/execution-plane`), so the local value `../../../logs` is the repo `logs/` folder. The web process writes `control-plane.log` there when `LOG_DIR=./logs`. The admin logs page reads both files from the web process, so that process must see the same directory. In production, mount one disk at the same absolute path on both containers (`LOG_DIR` and `EXEC_LOG_DIR`, for example `/var/log/wisestack`). One process owns each file name. The active file rotates at `EXEC_LOG_MAX_BYTES` (default `10MB`, also `10mb` or `1GB`). MB is 1024² and GB is 1024³. A number with no unit is a byte count. A single event longer than that cap is written whole, and the next event starts a new file. `EXEC_LOG_BACKUP_COUNT` (default 10) is how many completed files to keep; the oldest past that count is deleted. The web process rotates `control-plane.log` with `LOG_FILE_MAX_BYTES` and `LOG_FILE_BACKUP_COUNT`.

Splunk mode posts to `EXEC_SPLUNK_HEC_URL` with sourcetype `wisestack:workflow`. Search one customer's run with `workflow` plus `org_id` and `run_id` or `job_id`. The same ids are on the control-plane lines (`userId` is there too). Expect `phase=accept` when the job is submitted, then `workflow_started`, `evaluation running` or the matcher/synthesis equivalent, then `evaluation complete` or a failure line, then `workflow_finished`. Prompts, dataset text, and API keys are not logged. A Splunk outage is reported on stderr and does not fail the job.

## Stuck run

1. `GET /healthz` is process liveness. `GET /readyz` is the job database. A 503 on `/readyz` means the database is down. Fix that before looking at scoring.
2. `GET /admin/jobs/evals/{id}` (or synthesis, or model-matcher) shows status, progress, and error.
3. If the row is `queued` or `running` and `lease_expires_at` is in the past, restart the process. Startup claims expired leases and resumes.
4. If the lease is held and progress is not moving, read logs for that `run_id`. A provider 4xx is permanent for that unit. 429 and 5xx retry up to `EXEC_UNIT_MAX_ATTEMPTS`.
5. If the web document stays `running` after the execution-plane row is gone, the next poll gets `404` `not_found`. Evaluations fail and refund. Synthesis jobs fail. Model Matcher trials fail and refund.

## Bad release

1. Roll the image back. The job database is outside the container, so queued and running work resumes on the previous image.
2. Do not switch `EXEC_JOB_DATABASE_URL` to the SQLite file in the container. That file is not durable and is not safe for more than one process.

## More than one process

Stay on one replica until a Postgres deploy has passed `tests/test_durable_jobs.py::test_second_worker_does_not_take_a_live_lease` against that database. The lease check is what stops a second process from taking a live job. Postgres also uses `FOR UPDATE SKIP LOCKED` when claiming. SQLite does not. Do not raise the replica count on SQLite.

`GET /metrics` is unauthenticated Prometheus text: runs started, runs finished by status, and run duration. Keep it off the public internet.
