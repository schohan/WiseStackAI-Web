<script lang="ts">
  interface Policy {
    _id: string;
    name: string;
    description?: string;
    frameworks: string[];
    allowedRegions: string[];
    deniedRegions: string[];
    allowedProviders: string[];
    deniedProviders: string[];
    status: "active" | "inactive";
  }
  interface PostureItem {
    benchmarkId: string;
    workspaceId: string | null;
    modelId: string;
    modelName: string;
    registryUpdatedAt: string | null;
    policyEvaluation: {
      decision: "compliant" | "noncompliant" | "manual_review";
      reasons: string[];
      evaluatedAt: string;
    };
  }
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
    canConfigure: boolean;
    canViewAudit: boolean;
    canExportAudit?: boolean;
    policiesEnabled: boolean;
    dashboardEnabled: boolean;
  }

  let { orgId, canConfigure, canViewAudit, canExportAudit = false, policiesEnabled, dashboardEnabled }: Props = $props();
  let policies = $state<Policy[]>([]);
  let posture = $state<{ counts: { compliant: number; noncompliant: number; manualReview: number }; approvedModels: PostureItem[]; label: string } | null>(null);
  let auditEntries = $state<AuditEntry[]>([]);
  let loading = $state(true);
  let error = $state("");
  let editingId = $state<string | null>(null);
  let name = $state("");
  let description = $state("");
  let frameworks = $state<string[]>([]);
  let allowedRegions = $state("");
  let deniedRegions = $state("");
  let allowedProviders = $state("");
  let deniedProviders = $state("");
  let status = $state<"active" | "inactive">("active");
  let auditAction = $state("");
  let auditResource = $state("");
  let auditWorkspace = $state("");
  let workspaces = $state<Array<{ _id: string; name: string }>>([]);

  function auditFilters(): URLSearchParams {
    const params = new URLSearchParams();
    if (auditAction) params.set("action", auditAction);
    if (auditResource) params.set("resourceType", auditResource);
    if (auditWorkspace) params.set("workspaceId", auditWorkspace);
    return params;
  }

  function exportHref(format: "csv" | "json"): string {
    const params = auditFilters();
    params.set("format", format);
    return `/api/orgs/${orgId}/audit/export?${params}`;
  }

  async function loadWorkspaces() {
    try {
      const res = await fetch(`/api/orgs/${orgId}/presets`);
      const data = (await res.json().catch(() => ({}))) as { presets?: Array<{ _id: string; name: string; presetKind?: string }> };
      workspaces = (data.presets ?? []).filter((preset) => preset.presetKind === "workspace");
    } catch {
      workspaces = [];
    }
  }
  let drilldown = $state<"all" | "noncompliant" | "manual_review">("all");

  const visibleApprovedModels = $derived(
    posture?.approvedModels.filter((item) =>
      drilldown === "all" || item.policyEvaluation.decision === drilldown,
    ) ?? [],
  );

  function list(value: string): string[] {
    return value.split(",").map((item) => item.trim()).filter(Boolean);
  }

  async function load() {
    loading = true;
    error = "";
    try {
      const requests: Promise<Response>[] = [];
      if (canViewAudit) requests.push(fetch(`/api/orgs/${orgId}/audit?limit=50`));
      if (policiesEnabled) requests.push(fetch(`/api/orgs/${orgId}/compliance/policies`));
      if (dashboardEnabled) requests.push(fetch(`/api/orgs/${orgId}/compliance`));
      const responses = await Promise.all(requests);
      for (const response of responses) {
        if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "Request failed");
        const data = await response.json();
        if ("entries" in data) auditEntries = data.entries;
        if ("policies" in data) policies = data.policies;
        if ("counts" in data) posture = data;
      }
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Failed to load governance data";
    } finally {
      loading = false;
    }
  }

  function edit(policy?: Policy) {
    editingId = policy?._id ?? null;
    name = policy?.name ?? "";
    description = policy?.description ?? "";
    frameworks = [...(policy?.frameworks ?? [])];
    allowedRegions = policy?.allowedRegions.join(", ") ?? "";
    deniedRegions = policy?.deniedRegions.join(", ") ?? "";
    allowedProviders = policy?.allowedProviders.join(", ") ?? "";
    deniedProviders = policy?.deniedProviders.join(", ") ?? "";
    status = policy?.status ?? "active";
  }

  async function savePolicy(event: SubmitEvent) {
    event.preventDefault();
    const response = await fetch(
      `/api/orgs/${orgId}/compliance/policies${editingId ? `/${editingId}` : ""}`,
      {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name, description, frameworks, status,
          allowedRegions: list(allowedRegions),
          deniedRegions: list(deniedRegions),
          allowedProviders: list(allowedProviders),
          deniedProviders: list(deniedProviders),
        }),
      },
    );
    if (!response.ok) {
      error = (await response.json().catch(() => ({}))).error ?? "Failed to save policy";
      return;
    }
    edit();
    await load();
  }

  async function removePolicy(id: string) {
    if (!confirm("Delete this compliance policy? This action is audited.")) return;
    const response = await fetch(`/api/orgs/${orgId}/compliance/policies/${id}`, { method: "DELETE" });
    if (!response.ok) {
      error = "Failed to delete policy";
      return;
    }
    await load();
  }

  async function filterAudit(event: SubmitEvent) {
    event.preventDefault();
    const params = auditFilters();
    params.set("limit", "50");
    const response = await fetch(`/api/orgs/${orgId}/audit?${params}`);
    if (response.ok) auditEntries = (await response.json()).entries;
  }

  $effect(() => { load(); });
  $effect(() => { if (canViewAudit) void loadWorkspaces(); });
</script>

<div class="space-y-8">
  <div>
    <h2 class="text-lg font-semibold text-slate-900 dark:text-white">Governance</h2>
    <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">Compliance posture and append-only organization decision history.</p>
  </div>

  {#if error}<div class="rounded-md bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300">{error}</div>{/if}
  {#if loading}<p class="text-sm text-slate-500">Loading governance data…</p>{/if}

  {#if dashboardEnabled && posture}
    <section class="space-y-4">
      <div>
        <h2 class="text-lg font-semibold text-slate-900 dark:text-white">Compliance posture</h2>
        <p class="text-xs text-slate-500">{posture.label}</p>
      </div>
      <div class="grid gap-3 sm:grid-cols-3">
        <button class="card p-4 text-left" onclick={() => drilldown = "all"}><span class="text-sm text-slate-500">Compliant approved models</span><strong class="mt-1 block text-2xl text-emerald-600">{posture.counts.compliant}</strong></button>
        <button class="card p-4 text-left" onclick={() => drilldown = "noncompliant"}><span class="text-sm text-slate-500">Noncompliant</span><strong class="mt-1 block text-2xl text-red-600">{posture.counts.noncompliant}</strong></button>
        <button class="card p-4 text-left" onclick={() => drilldown = "manual_review"}><span class="text-sm text-slate-500">Manual review</span><strong class="mt-1 block text-2xl text-amber-600">{posture.counts.manualReview}</strong></button>
      </div>
      {#if visibleApprovedModels.length > 0}
        <div class="card divide-y divide-slate-200 dark:divide-gray-700">
          {#each visibleApprovedModels as item (item.benchmarkId)}
            <div class="p-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="font-medium text-slate-900 dark:text-white">{item.modelName}</span>
                <span class="badge {item.policyEvaluation.decision === 'compliant' ? 'badge--success' : item.policyEvaluation.decision === 'noncompliant' ? 'bg-red-100 text-red-700' : 'badge--warning'}">{item.policyEvaluation.decision.replace("_", " ")}</span>
              </div>
              {#if item.policyEvaluation.reasons.length}<p class="mt-1 text-xs text-slate-500">{item.policyEvaluation.reasons.join(" · ")}</p>{/if}
              <p class="mt-1 text-xs text-slate-400">Registry: {item.registryUpdatedAt ? new Date(item.registryUpdatedAt).toLocaleString() : "missing"} · Policy check: {new Date(item.policyEvaluation.evaluatedAt).toLocaleString()}</p>
            </div>
          {/each}
        </div>
      {/if}
    </section>
  {/if}

  {#if policiesEnabled}
    <section class="space-y-4">
      <div class="flex items-center justify-between"><h2 class="text-lg font-semibold text-slate-900 dark:text-white">Compliance policies</h2>{#if canConfigure}<button class="btn btn--secondary text-sm" onclick={() => edit()}>New policy</button>{/if}</div>
      <div class="grid gap-3 md:grid-cols-2">
        {#each policies as policy (policy._id)}
          <article class="card p-4">
            <div class="flex justify-between gap-3"><div><h3 class="font-semibold text-slate-900 dark:text-white">{policy.name}</h3><p class="text-xs text-slate-500">{policy.frameworks.join(", ") || "Provider and residency policy"}</p></div><span class="badge">{policy.status}</span></div>
            <p class="mt-2 text-xs text-slate-500">Unknown registry values require manual review.</p>
            {#if canConfigure}<div class="mt-3 flex gap-2"><button class="btn btn--secondary text-xs" onclick={() => edit(policy)}>Edit</button><button class="text-xs text-red-600" onclick={() => removePolicy(policy._id)}>Delete</button></div>{/if}
          </article>
        {/each}
      </div>
      {#if canConfigure}
        <form class="card p-5 space-y-4" onsubmit={savePolicy}>
          <h3 class="font-semibold text-slate-900 dark:text-white">{editingId ? "Edit policy" : "Create policy"}</h3>
          <div class="grid gap-3 md:grid-cols-2">
            <label class="text-sm">Name<input class="input mt-1 w-full" bind:value={name} required /></label>
            <label class="text-sm">Status<select class="input mt-1 w-full" bind:value={status}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
          </div>
          <label class="block text-sm">Description<textarea class="input mt-1 w-full" bind:value={description}></textarea></label>
          <fieldset><legend class="text-sm font-medium">Frameworks</legend><div class="mt-2 flex gap-4">{#each ["HIPAA", "GDPR", "SOC2"] as framework}<label class="text-sm"><input type="checkbox" value={framework} bind:group={frameworks} /> {framework}</label>{/each}</div></fieldset>
          <div class="grid gap-3 md:grid-cols-2">
            <label class="text-sm">Allowed regions<input class="input mt-1 w-full" bind:value={allowedRegions} placeholder="eu-west-1, eu-central-1" /></label>
            <label class="text-sm">Denied regions<input class="input mt-1 w-full" bind:value={deniedRegions} /></label>
            <label class="text-sm">Allowed providers<input class="input mt-1 w-full" bind:value={allowedProviders} placeholder="openai, anthropic" /></label>
            <label class="text-sm">Denied providers<input class="input mt-1 w-full" bind:value={deniedProviders} /></label>
          </div>
          <button class="btn btn--primary" type="submit">Save policy</button>
        </form>
      {/if}
    </section>
  {/if}

  {#if canViewAudit}<section class="space-y-4">
    <div><h2 class="text-lg font-semibold text-slate-900 dark:text-white">Audit trail</h2><p class="text-xs text-slate-500">Append-only; entries cannot be edited or deleted.</p></div>
    <form class="flex flex-wrap gap-2" onsubmit={filterAudit}>
      <input class="input" bind:value={auditAction} placeholder="Action, e.g. recommendation.select" />
      <input class="input" bind:value={auditResource} placeholder="Resource type" />
      <label class="sr-only" for="audit-workspace">Workspace</label>
      <select id="audit-workspace" class="input" bind:value={auditWorkspace}>
        <option value="">All workspaces</option>
        {#each workspaces as workspace (workspace._id)}<option value={workspace._id}>{workspace.name}</option>{/each}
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
  </section>{/if}
</div>
