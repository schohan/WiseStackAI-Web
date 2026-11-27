<script lang="ts">
  interface Props {
    orgId: string;
    permissionKeys: string[];
    canCreateKeys: boolean;
    canRevokeKeys: boolean;
    canViewWebhooks: boolean;
    canManageWebhooks: boolean;
  }
  interface ApiKeyRow {
    _id: string;
    label: string;
    prefix: string;
    permissions: string[];
    status: string;
    createdAt: string;
    lastUsedAt?: string;
  }
  interface WebhookRow {
    _id: string;
    name: string;
    url: string;
    events: string[];
    active: boolean;
  }
  interface Delivery {
    _id: string;
    eventType: string;
    status: string;
    attempt: number;
    responseStatus?: number;
    createdAt: string;
  }

  let { orgId, permissionKeys, canCreateKeys, canRevokeKeys, canViewWebhooks, canManageWebhooks }: Props = $props();
  let keys = $state<ApiKeyRow[]>([]);
  let webhooks = $state<WebhookRow[]>([]);
  let eventTypes = $state<string[]>([]);
  let deliveries = $state<Delivery[]>([]);
  let selectedWebhookId = $state<string | null>(null);
  let keyLabel = $state("");
  let selectedPermissions = $state<string[]>([]);
  let webhookName = $state("");
  let webhookUrl = $state("");
  let webhookEvents = $state<string[]>([]);
  let rawKey = $state<string | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);

  async function load() {
    error = null;
    try {
      const requests: Promise<Response>[] = [];
      if (canCreateKeys || canRevokeKeys) requests.push(fetch(`/api/orgs/${orgId}/api-keys`));
      if (canViewWebhooks) requests.push(fetch(`/api/orgs/${orgId}/webhooks`));
      const responses = await Promise.all(requests);
      for (const response of responses) {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Failed to load integrations");
        if (data.keys) keys = data.keys;
        if (data.webhooks) {
          webhooks = data.webhooks;
          eventTypes = data.eventTypes;
        }
      }
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to load integrations";
    }
  }

  function togglePermission(permission: string) {
    selectedPermissions = selectedPermissions.includes(permission)
      ? selectedPermissions.filter((value) => value !== permission)
      : [...selectedPermissions, permission];
  }

  async function createKey(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    rawKey = null;
    try {
      const response = await fetch(`/api/orgs/${orgId}/api-keys`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: keyLabel, scope: "organization", permissions: selectedPermissions }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to create API key");
      rawKey = data.rawKey;
      keyLabel = "";
      selectedPermissions = [];
      await load();
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to create API key";
    } finally {
      busy = false;
    }
  }

  async function revokeKey(id: string) {
    if (!confirm("Revoke this API key? Existing clients will immediately lose access.")) return;
    const response = await fetch(`/api/orgs/${orgId}/api-keys/${id}`, { method: "DELETE" });
    if (!response.ok) {
      const data = await response.json();
      error = data.error ?? "Failed to revoke API key";
      return;
    }
    await load();
  }

  function toggleEvent(eventType: string) {
    webhookEvents = webhookEvents.includes(eventType)
      ? webhookEvents.filter((value) => value !== eventType)
      : [...webhookEvents, eventType];
  }

  async function createWebhook(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    try {
      const response = await fetch(`/api/orgs/${orgId}/webhooks`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: webhookName, url: webhookUrl, events: webhookEvents, kind: "generic" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to create webhook");
      webhookName = "";
      webhookUrl = "";
      webhookEvents = [];
      await load();
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to create webhook";
    } finally {
      busy = false;
    }
  }

  async function showDeliveries(id: string) {
    const response = await fetch(`/api/orgs/${orgId}/webhooks/${id}`);
    const data = await response.json();
    if (!response.ok) {
      error = data.error ?? "Failed to load deliveries";
      return;
    }
    selectedWebhookId = id;
    deliveries = data.deliveries;
  }

  $effect(() => {
    void load();
  });
</script>

<div class="space-y-6">
  {#if error}<p class="rounded-md bg-red-50 p-3 text-sm text-danger" role="alert">{error}</p>{/if}
  <section class="card p-6">
    <h2 class="text-lg font-semibold text-slate-900 dark:text-white">API keys</h2>
    <p class="mt-1 text-sm text-slate-500">Organization-scoped credentials for machine access. A secret is shown only once.</p>
    {#if rawKey}
      <div class="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 dark:bg-amber-950/20">
        <p class="text-sm font-medium">Copy this key now</p>
        <code class="mt-1 block break-all text-sm">{rawKey}</code>
      </div>
    {/if}
    {#if canCreateKeys}
      <form class="mt-4 space-y-3" onsubmit={createKey}>
        <input class="form-input w-full text-sm" bind:value={keyLabel} required placeholder="Key label" />
        <fieldset>
          <legend class="text-sm font-medium text-slate-700 dark:text-slate-300">Permissions</legend>
          <div class="mt-2 flex flex-wrap gap-3">
            {#each permissionKeys as permission}
              <label class="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={selectedPermissions.includes(permission)} onchange={() => togglePermission(permission)} /> {permission}</label>
            {/each}
          </div>
        </fieldset>
        <button class="btn btn--primary text-sm" type="submit" disabled={busy || !keyLabel.trim() || selectedPermissions.length === 0}>Create API key</button>
      </form>
    {/if}
    <ul class="mt-5 divide-y divide-slate-200 dark:divide-gray-800">
      {#each keys as key}
        <li class="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><p class="font-medium">{key.label} <code class="text-xs">{key.prefix}…</code></p><p class="text-xs text-slate-500">{key.status} · {key.permissions.join(", ")}</p></div>
          {#if canRevokeKeys && key.status === "active"}<button class="btn btn--danger text-sm" type="button" onclick={() => revokeKey(key._id)}>Revoke</button>{/if}
        </li>
      {/each}
    </ul>
  </section>

  {#if canViewWebhooks}
    <section class="card p-6">
      <h2 class="text-lg font-semibold text-slate-900 dark:text-white">Webhooks</h2>
      <p class="mt-1 text-sm text-slate-500">Configure signed outbound event delivery and inspect recent attempts.</p>
      {#if canManageWebhooks}
        <form class="mt-4 space-y-3" onsubmit={createWebhook}>
          <input class="form-input w-full text-sm" bind:value={webhookName} required placeholder="Webhook name" />
          <input class="form-input w-full text-sm" type="url" bind:value={webhookUrl} required placeholder="https://example.com/hooks/wisestack" />
          <div class="flex flex-wrap gap-3">
            {#each eventTypes as eventType}
              <label class="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={webhookEvents.includes(eventType)} onchange={() => toggleEvent(eventType)} /> {eventType}</label>
            {/each}
          </div>
          <button class="btn btn--primary text-sm" type="submit" disabled={busy || webhookEvents.length === 0}>Add webhook</button>
        </form>
      {/if}
      <ul class="mt-5 divide-y divide-slate-200 dark:divide-gray-800">
        {#each webhooks as webhook}
          <li class="py-3">
            <button class="w-full text-left" type="button" onclick={() => showDeliveries(webhook._id)}>
              <span class="font-medium">{webhook.name}</span>
              <span class="ml-2 text-xs text-slate-500">{webhook.active ? "active" : "paused"} · {webhook.url}</span>
            </button>
            {#if selectedWebhookId === webhook._id}
              <ul class="mt-2 space-y-1 border-l-2 border-slate-200 pl-3 text-xs text-slate-500">
                {#each deliveries as delivery}
                  <li>{new Date(delivery.createdAt).toLocaleString()} · {delivery.eventType} · {delivery.status} · attempt {delivery.attempt}{delivery.responseStatus ? ` · HTTP ${delivery.responseStatus}` : ""}</li>
                {:else}<li>No delivery attempts yet.</li>{/each}
              </ul>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section class="card p-6">
    <h2 class="font-semibold text-slate-900 dark:text-white">Deferred integrations</h2>
    <p class="mt-1 text-sm text-slate-500">Slack OAuth and Jira integration are planned but are not available in this phase.</p>
  </section>
</div>
