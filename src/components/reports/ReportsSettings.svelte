<script lang="ts">
  interface ReportRow {
    _id: string;
    type: "cost_planning" | "decision_audit" | "compliance_conformity";
    generatedAt: string;
    schemaVersion: number;
  }

  interface Props {
    orgId: string;
    canGenerate: boolean;
  }

  let { orgId, canGenerate }: Props = $props();
  let reports = $state<ReportRow[]>([]);
  let loading = $state(true);
  let generating = $state<string | null>(null);
  let error = $state<string | null>(null);

  const labels: Record<ReportRow["type"], string> = {
    cost_planning: "Cost planning",
    decision_audit: "Decision audit",
    compliance_conformity: "Compliance conformity",
  };

  async function load() {
    loading = true;
    error = null;
    try {
      const response = await fetch(`/api/orgs/${orgId}/reports`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to load reports");
      reports = data.reports;
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to load reports";
    } finally {
      loading = false;
    }
  }

  async function generate(type: ReportRow["type"]) {
    generating = type;
    error = null;
    try {
      const response = await fetch(`/api/orgs/${orgId}/reports`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to generate report");
      await load();
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to generate report";
    } finally {
      generating = null;
    }
  }

  $effect(() => {
    void load();
  });
</script>

<div class="space-y-6">
  <section class="card p-6">
    <h2 class="text-lg font-semibold text-slate-900 dark:text-white">Enterprise reports</h2>
    <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
      Generate immutable, point-in-time snapshots. Downloads are audited and available as JSON or CSV.
    </p>
    {#if canGenerate}
      <div class="mt-4 flex flex-wrap gap-2">
        {#each Object.entries(labels) as [type, label]}
          <button aria-busy={generating === type} class="btn btn--secondary text-sm" type="button" disabled={generating !== null} onclick={() => generate(type as ReportRow["type"])}>
            {generating === type ? "Generating…" : `Generate ${label}`}
          </button>
        {/each}
      </div>
    {/if}
    {#if error}<p class="mt-3 text-sm text-danger" role="alert">{error}</p>{/if}
  </section>

  <section class="card overflow-hidden">
    <div class="border-b border-slate-200 p-4 dark:border-gray-800">
      <h2 class="font-semibold text-slate-900 dark:text-white">Snapshots</h2>
    </div>
    {#if loading}
      <p class="p-4 text-sm text-slate-500">Loading reports…</p>
    {:else if reports.length === 0}
      <p class="p-4 text-sm text-slate-500">No report snapshots have been generated.</p>
    {:else}
      <ul class="divide-y divide-slate-200 dark:divide-gray-800">
        {#each reports as report}
          <li class="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p class="font-medium text-slate-900 dark:text-white">{labels[report.type]}</p>
              <p class="text-xs text-slate-500">{new Date(report.generatedAt).toLocaleString()} · schema v{report.schemaVersion}</p>
            </div>
            <div class="flex gap-2">
              <a class="btn btn--secondary text-sm" href={`/api/orgs/${orgId}/reports/${report._id}/download?format=json`}>JSON</a>
              <a class="btn btn--secondary text-sm" href={`/api/orgs/${orgId}/reports/${report._id}/download?format=csv`}>CSV</a>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</div>
