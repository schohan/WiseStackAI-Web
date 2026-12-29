<script lang="ts">
  interface AuditEntry {
    _id: string;
    action: string;
    resourceType: string;
    resourceId: string | null;
    actor: { userId: string | null; type: string };
    timestamp: string;
  }
  interface Props {
    orgId: string;
    canExportAudit?: boolean;
  }

  let { orgId, canExportAudit = false }: Props = $props();
  let auditEntries = $state<AuditEntry[]>([]);
  let loading = $state(true);
  let error = $state("");
  let auditAction = $state("");
  let auditResource = $state("");
  let auditProject = $state("");
  let projects = $state<Array<{ _id: string; name: string }>>([]);

  function auditFilters(): URLSearchParams {
    const params = new URLSearchParams();
    if (auditAction) params.set("action", auditAction);
    if (auditResource) params.set("resourceType", auditResource);
    if (auditProject) params.set("projectId", auditProject);
    return params;
  }

  function exportHref(format: "csv" | "json"): string {
    const params = auditFilters();
    params.set("format", format);
    return `/api/orgs/${orgId}/audit/export?${params}`;
  }

  async function loadProjects() {
    try {
      const res = await fetch(`/api/orgs/${orgId}/projects`);
      const data = (await res.json().catch(() => ({}))) as { projects?: Array<{ _id: string; name: string }> };
      projects = data.projects ?? [];
    } catch {
      projects = [];
    }
  }

  async function load() {
    loading = true;
    error = "";
    try {
      const response = await fetch(`/api/orgs/${orgId}/audit?limit=50`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Request failed");
      auditEntries = data.entries;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Failed to load the audit trail";
    } finally {
      loading = false;
    }
  }

  async function filterAudit(event: SubmitEvent) {
    event.preventDefault();
    const params = auditFilters();
    params.set("limit", "50");
    const response = await fetch(`/api/orgs/${orgId}/audit?${params}`);
    if (response.ok) auditEntries = (await response.json()).entries;
  }

  $effect(() => {
    void load();
    void loadProjects();
  });
</script>

<div class="space-y-8">
  {#if error}<div class="rounded-md bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300">{error}</div>{/if}
  {#if loading}<p class="text-sm text-slate-500">Loading the audit trail…</p>{/if}

  <section class="space-y-4">
    <div><h2 class="text-lg font-semibold text-slate-900 dark:text-white">Audit trail</h2><p class="text-xs text-slate-500">Append-only; entries cannot be edited or deleted.</p></div>
    <form class="flex flex-wrap gap-2" onsubmit={filterAudit}>
      <input class="input" bind:value={auditAction} placeholder="Action, e.g. recommendation.select" />
      <input class="input" bind:value={auditResource} placeholder="Resource type" />
      <label class="sr-only" for="audit-project">Project</label>
      <select id="audit-project" class="input" bind:value={auditProject}>
        <option value="">All projects</option>
        {#each projects as project (project._id)}<option value={project._id}>{project.name}</option>{/each}
      </select>
      <button class="btn btn--secondary" type="submit">Filter</button>
      {#if canExportAudit}
        <a class="btn btn--ghost" href={exportHref("csv")} download>Export CSV</a>
        <a class="btn btn--ghost" href={exportHref("json")} download>Export JSON</a>
      {/if}
    </form>
    <p class="text-xs text-slate-500">Exports follow these filters, up to 50,000 entries. Secrets and dataset content are masked.</p>
    <div class="card overflow-x-auto">
      <table class="w-full text-sm"><thead><tr class="text-left text-slate-500"><th class="p-3">Time</th><th class="p-3">Action</th><th class="p-3">Resource</th><th class="p-3">Actor</th></tr></thead><tbody>
        {#each auditEntries as entry (entry._id)}<tr class="border-t border-slate-200 dark:border-gray-700"><td class="p-3 whitespace-nowrap">{new Date(entry.timestamp).toLocaleString()}</td><td class="p-3 font-mono text-xs">{entry.action}</td><td class="p-3">{entry.resourceType}</td><td class="p-3 font-mono text-xs">{entry.actor.userId ?? entry.actor.type}</td></tr>{/each}
      </tbody></table>
    </div>
  </section>
</div>
