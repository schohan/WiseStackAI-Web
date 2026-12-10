<script lang="ts">
  import {
    controlPlaneOperationLabel,
    controlPlaneWorkflow,
    groupControlPlaneOperations,
    resolveControlPlanePath,
    type ControlPlaneOperation,
  } from "../../../lib/modules/admin/control-plane-console";

  let { operations, initialOperation }: {
    operations: ControlPlaneOperation[];
    initialOperation?: ControlPlaneOperation;
  } = $props();
  let search = $state("");
  let audience = $state("");
  let selected = $state<ControlPlaneOperation>();
  let params = $state<Record<string, string>>({});
  let method = $state("GET");
  let query = $state("");
  let headersText = $state("");
  let body = $state("");
  let bodyFormat = $state("json");
  let file: FileList | undefined = $state();
  let sending = $state(false);
  let error = $state("");
  let result = $state<{ status: string; body: string }>();

  const audiences = ["Customer API", "Dashboard", "Operator", "Service integration"];
  const searchQuery = $derived(search.trim().toLowerCase());
  const matches = $derived(operations.filter((operation) =>
    (!audience || operation.audience === audience) &&
    [operation.method + " " + operation.path, controlPlaneWorkflow(operation.path), controlPlaneOperationLabel(operation)]
      .some((value) => value?.toLowerCase().includes(searchQuery)),
  ));
  const groups = $derived(groupControlPlaneOperations(matches));
  const selectedWorkflow = $derived(selected && controlPlaneWorkflow(selected.path));
  const paramNames = $derived([...((selected?.path ?? "").matchAll(/\{(?:\.\.\.)?([^}]+)\}/g))].map((match) => match[1]));
  const canSendBody = $derived(!["GET", "HEAD"].includes(method));

  function select(operation: ControlPlaneOperation) {
    selected = operation;
    method = operation.method === "ALL" ? "GET" : operation.method;
    params = {};
    query = "";
    headersText = "";
    body = "";
    bodyFormat = "json";
    file = undefined;
    result = undefined;
    error = "";
  }

  $effect(() => {
    if (initialOperation) select(initialOperation);
  });

  function readFields(text: string): Record<string, string> {
    const value: unknown = JSON.parse(text.trim() || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        Object.values(value).some((field) => typeof field !== "string")) {
      throw new Error("Enter a JSON object with string values.");
    }
    return value as Record<string, string>;
  }

  async function send(event: SubmitEvent) {
    event.preventDefault();
    if (!selected || sending) return;
    sending = true;
    error = "";
    result = undefined;
    try {
      const path = resolveControlPlanePath(selected.path, params);
      const url = new URL(path, window.location.origin);
      url.search = new URLSearchParams(query).toString();
      const headers = new Headers(readFields(headersText));
      let requestBody: BodyInit | undefined;
      if (canSendBody && bodyFormat === "multipart") {
        const form = new FormData();
        for (const [key, value] of Object.entries(readFields(body))) form.append(key, value);
        if (file?.[0]) form.append("file", file[0]);
        headers.delete("Content-Type");
        requestBody = form;
      } else if (canSendBody && body) {
        if (bodyFormat === "json") {
          JSON.parse(body);
          if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
        }
        requestBody = body;
      }
      const start = performance.now();
      const response = await fetch(url, {
        method,
        headers,
        body: requestBody,
        credentials: headers.has("Authorization") ? "omit" : "same-origin",
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      const status = response.type === "opaqueredirect" ? "Redirect" : String(response.status);
      const text = await response.text();
      let preview = text.slice(0, 80_000);
      if (text.length > preview.length) preview += "\n… response preview truncated";
      else if (response.headers.get("Content-Type")?.includes("json") && text) {
        try { preview = JSON.stringify(JSON.parse(text), null, 2); } catch { /* Keep the raw response. */ }
      }
      result = { status: status + " · " + Math.round(performance.now() - start) + " ms", body: preview };
    } catch (err) {
      error = err instanceof Error ? err.message : "Request failed.";
    } finally {
      sending = false;
    }
  }

  const input = "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 dark:border-gray-600 dark:bg-gray-950";
</script>

<div class="grid gap-4 lg:grid-cols-[minmax(17rem,25rem)_minmax(0,1fr)]">
  <section aria-label="Control plane operations">
    <div class="mb-2 grid gap-2 sm:grid-cols-2">
      <input class={input} aria-label="Filter control plane operations" placeholder="Workflow, method, or path" bind:value={search} />
      <select class={input} aria-label="Filter by audience" bind:value={audience}>
        <option value="">All audiences</option>
        {#each audiences as name}<option value={name}>{name}</option>{/each}
      </select>
    </div>
    <p class="mb-2 text-xs text-slate-500">{matches.length} of {operations.length} route entries</p>
    {#if groups.length}
      <div class="max-h-[65vh] overflow-auto rounded-md border border-slate-200 dark:border-gray-700">
        {#each groups as group (group.name)}
          <details open={Boolean(searchQuery || audience || selectedWorkflow === group.name)}
            class="border-b border-slate-200 last:border-b-0 dark:border-gray-700">
            <summary class="cursor-pointer px-3 py-2 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-gray-800">
              {group.name} <span class="ml-1 text-xs font-normal text-slate-500">({group.entries.length})</span>
            </summary>
            <ul class="border-t border-slate-100 dark:border-gray-800">
              {#each group.entries as operation (operation.method + " " + operation.path)}
                {@const label = controlPlaneOperationLabel(operation)}
                <li>
                  <button type="button" disabled={sending} aria-pressed={selected?.path === operation.path && selected?.method === operation.method}
                    class="block w-full break-all border-b border-slate-100 px-3 py-2 text-left text-xs hover:bg-slate-100 aria-pressed:bg-slate-100 dark:border-gray-800 dark:hover:bg-gray-800 dark:aria-pressed:bg-gray-800"
                    onclick={() => select(operation)}>
                    {#if label}<span class="block font-medium">{label}</span>{/if}
                    <span class="font-mono">{operation.method} {operation.path}</span>
                    <span class="block text-slate-500 dark:text-slate-400">{operation.audience}</span>
                  </button>
                </li>
              {/each}
            </ul>
          </details>
        {/each}
      </div>
    {:else}
      <p class="text-sm text-slate-500">No operations match your filters.</p>
    {/if}
  </section>

  {#if selected}
    <section class="min-w-0 rounded-md border border-slate-200 p-4 dark:border-gray-700" aria-label="Control plane request">
      <h2 class="break-all font-mono text-sm font-semibold">{selected.method} {selected.path}</h2>
      {#if selected.documentation}
        <a class="text-sm text-brand-600 hover:underline" href={selected.documentation}>Customer reference</a>
      {/if}
      <form class="mt-3 grid gap-3 text-sm" onsubmit={send}>
        {#if selected.method === "ALL" || selected.method === "GET"}
          <label>Method
            <select class={input} bind:value={method}>
              {#each (selected.method === "GET" ? ["GET", "HEAD"] : ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) as verb}
                <option value={verb}>{verb}</option>
              {/each}
            </select>
          </label>
        {/if}
        {#each paramNames as name (name)}
          <label>{name}<input class={input} bind:value={params[name]} required /></label>
        {/each}
        <label>Query parameters
          <input class={input} placeholder="limit=20&offset=0" bind:value={query} />
        </label>
        <label>Request headers <span class="text-xs text-slate-500">(optional JSON)</span>
          <textarea class={input + " font-mono"} rows={2} placeholder={'{}'} bind:value={headersText}></textarea>
        </label>
        <p class="text-xs text-slate-500">Uses your browser session by default. An Authorization header sends the request without session cookies.</p>
        {#if canSendBody}
          <label>Body format
            <select class={input} bind:value={bodyFormat}>
              <option value="json">JSON</option>
              <option value="raw">Raw text</option>
              <option value="multipart">Multipart form</option>
            </select>
          </label>
          <label>{bodyFormat === "multipart" ? "Form fields (JSON)" : "Request body"}
            <textarea class={input + " font-mono"} rows={5} bind:value={body}></textarea>
          </label>
          {#if bodyFormat === "multipart"}
            <label>File<input class="block" type="file" bind:files={file} /></label>
          {/if}
        {/if}
        <button aria-busy={sending} type="submit" class="btn btn--primary justify-self-start" disabled={sending}>
          {sending ? "Sending…" : "Send request"}
        </button>
      </form>
      {#if error}<p class="mt-3 text-sm text-danger" role="alert">{error}</p>{/if}
      {#if result}
        <div class="mt-4" aria-live="polite">
          <p class="text-sm font-semibold">{result.status}</p>
          <pre class="mt-2 max-h-[32rem] overflow-auto whitespace-pre-wrap break-all rounded-md bg-slate-100 p-2 text-xs dark:bg-gray-800">{result.body}</pre>
        </div>
      {/if}
    </section>
  {:else}
    <p class="text-sm text-slate-500">Select a control plane operation to compose a request.</p>
  {/if}
</div>
