// Calls the control plane's maintenance endpoint.
//   node deploy/vps/maintenance.mjs          one call, exit non-zero on failure
//   node deploy/vps/maintenance.mjs --loop   call every MAINTENANCE_INTERVAL_SECONDS (default 300)
const secret = process.env.MAINTENANCE_WORKER_SECRET;
if (!secret) throw new Error("MAINTENANCE_WORKER_SECRET is missing");
const url = process.env.MAINTENANCE_URL ?? "http://127.0.0.1:4321/api/internal/maintenance";
const intervalMs = Number(process.env.MAINTENANCE_INTERVAL_SECONDS ?? 300) * 1000;

async function runOnce() {
  const response = await fetch(url, {
    method: "POST",
    // A JSON content type: Astro's origin check rejects a POST without one as a cross-site form post.
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(240_000),
  });
  if (!response.ok) throw new Error(`Maintenance returned HTTP ${response.status}`);
  await response.body?.cancel();
}

if (!process.argv.includes("--loop")) {
  await runOnce();
} else {
  if (!(intervalMs >= 60_000)) throw new Error("MAINTENANCE_INTERVAL_SECONDS must be at least 60");
  let stopping = false;
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => { stopping = true; process.exit(0); });
  while (!stopping) {
    const started = Date.now();
    try {
      await runOnce();
      console.log(JSON.stringify({ msg: "maintenance ok", ms: Date.now() - started }));
    } catch (error) {
      console.error(JSON.stringify({ msg: "maintenance failed", error: String(error?.message ?? error) }));
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
