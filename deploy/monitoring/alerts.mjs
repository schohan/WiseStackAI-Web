// Creates or updates one environment's alerts in Grafana: `deploy/ops alerts <env> <grafana-url>`.
// Safe to rerun; it replaces the group "<env>" in the folder "WiseStackAI". What to do when one
// fires: docs/runbooks/22-monitoring-and-alerts.md. The metrics come from config.alloy.

const { GRAFANA_URL, GRAFANA_ALERTS_TOKEN, ENVIRONMENT: env, OFFSITE } = process.env;
const base = GRAFANA_URL.replace(/\/+$/, "");
const FOLDER = "wisestackai";
const HOURS = 3600;

async function api(method, path, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${GRAFANA_ALERTS_TOKEN}`,
      "Content-Type": "application/json",
      // Leaves the alerts editable in Grafana's own pages.
      "X-Disable-Provenance": "true",
    },
    body: body && JSON.stringify(body),
  });
  if (response.status === 404 && method === "GET") return null;
  if (!response.ok) {
    const hint = response.status === 401 || response.status === 403 ? " (does the service account have the Admin role?)" : "";
    throw new Error(`${method} ${path}: HTTP ${response.status}${hint} ${(await response.text()).slice(0, 300)}`);
  }
  return response.json();
}

const of = (metric, labels = "") => `${metric}{env="${env}"${labels}}`;
// The server reports but this figure is missing: count it as very late. When the server itself is
// silent the result is empty, and only "server is silent" fires.
const orMissing = (query) => `(${query}) or (max(${of("node_memory_MemTotal_bytes")}) * 0 + 1e9)`;

/** Each rule fires when its query goes above `above` and stays there for `for`. */
const rules = [
  {
    id: "silent",
    title: "server is silent",
    query: `1 - clamp_max(count(${of("node_memory_MemTotal_bytes")}), 1)`,
    above: 0,
    for: "10m",
    noData: "Alerting",
    summary: "No figures have arrived for 10 minutes. The server, its internet connection or the monitor container is down.",
  },
  {
    id: "not-ready",
    title: "app is not ready",
    query: `1 - min(${of("probe_success")})`,
    above: 0,
    for: "5m",
    summary: "The gateway, the web app or its connection to MongoDB has been failing for 5 minutes.",
  },
  {
    id: "scheduler",
    title: "scheduler has stopped",
    query: orMissing(`time() - max(${of("wisestack_maintenance_last_done_ms")}) / 1000`),
    above: 20 * 60,
    for: "15m",
    summary: "No maintenance pass has finished for over 20 minutes; it should run every 5.",
  },
  {
    id: "jobs-waiting",
    title: "jobs are stuck",
    query: `max(${of("wisestack_queue_oldest_wait_seconds")})`,
    above: 15 * 60,
    for: "5m",
    summary: "A job has waited over 15 minutes for a worker.",
  },
  {
    id: "errors",
    title: "many errors in the logs",
    query: `sum(increase(${of("wisestack_log_errors_total")}[15m]))`,
    above: 20,
    for: "0s",
    summary: "The app logged more than 20 errors in 15 minutes.",
  },
  {
    id: "disk",
    title: "disk is nearly full",
    query: `100 - 100 * min(${of("node_filesystem_avail_bytes")} / ${of("node_filesystem_size_bytes")})`,
    above: 90,
    for: "15m",
    summary: "Docker's disk is over 90% full.",
  },
  {
    id: "memory",
    title: "memory is nearly full",
    query: `100 - 100 * min(${of("node_memory_MemAvailable_bytes")} / ${of("node_memory_MemTotal_bytes")})`,
    above: 95,
    for: "15m",
    summary: "Over 95% of the server's memory has been in use for 15 minutes.",
  },
  {
    id: "backup",
    title: "backup is late",
    query: orMissing(`time() - max(${of("wisestack_backup_last_success_timestamp_seconds", ',copy="local"')})`),
    above: 30 * HOURS,
    for: "15m",
    summary: "No backup has finished in the last 30 hours.",
  },
  ...(OFFSITE === "1"
    ? [
        {
          id: "backup-offsite",
          title: "off-site backup is late",
          query: orMissing(`time() - max(${of("wisestack_backup_last_success_timestamp_seconds", ',copy="offsite"')})`),
          above: 30 * HOURS,
          for: "15m",
          summary: "No backup has reached the off-site bucket in the last 30 hours.",
        },
      ]
    : []),
];

const sources = (await api("GET", "/api/datasources")).filter((source) => source.type === "prometheus");
// Grafana Cloud calls its own metrics store grafanacloud-prom and adds others, such as usage figures.
const source =
  sources.find((s) => s.uid === "grafanacloud-prom") ??
  sources.find((s) => /^grafanacloud-.*-prom$/.test(s.name)) ??
  sources.find((s) => s.isDefault) ??
  sources[0];
if (!source) throw new Error(`${base} has no Prometheus data source to read metrics from.`);

if (!(await api("GET", `/api/folders/${FOLDER}`))) await api("POST", "/api/folders", { uid: FOLDER, title: "WiseStackAI" });

await api("PUT", `/api/v1/provisioning/folder/${FOLDER}/rule-groups/${env}`, {
  title: env,
  folderUid: FOLDER,
  interval: 60,
  rules: rules.map((rule) => ({
    uid: `wisestack-${env}-${rule.id}`,
    title: `${env}: ${rule.title}`,
    folderUID: FOLDER,
    ruleGroup: env,
    orgID: 1,
    condition: "over",
    for: rule.for,
    noDataState: rule.noData ?? "OK",
    execErrState: "Error",
    labels: { env },
    annotations: { summary: rule.summary },
    data: [
      {
        refId: "value",
        relativeTimeRange: { from: 600, to: 0 },
        datasourceUid: source.uid,
        model: { refId: "value", expr: rule.query, instant: true, range: false },
      },
      {
        refId: "over",
        relativeTimeRange: { from: 0, to: 0 },
        datasourceUid: "__expr__",
        model: {
          refId: "over",
          type: "threshold",
          expression: "value",
          conditions: [{ evaluator: { type: "gt", params: [rule.above] } }],
        },
      },
    ],
  })),
});
console.log(`[alerts] ${rules.length} alerts set for ${env}, reading ${source.name}:`);
for (const rule of rules) console.log(`[alerts]   ${env}: ${rule.title}`);
