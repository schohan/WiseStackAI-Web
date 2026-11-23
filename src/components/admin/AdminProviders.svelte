<script lang="ts">
	import { onMount } from "svelte";

	type Adapter = "openrouter" | "openai-compatible" | "anthropic" | "artificial-analysis";

	interface Connection {
		id: string;
		name: string;
		slug: string;
		description: string;
		adapter: Adapter;
		website: string | null;
		apiBaseUrl: string | null;
		modelsUrl: string | null;
		docsUrl: string | null;
		termsUrl: string | null;
		catalogProviderSlug: string | null;
		status: "active" | "inactive";
		apiKeyConfigured: boolean;
		secretKeyConfigured: boolean;
		credentialSource: "database" | "environment" | "missing";
		lastRefreshAt: string | null;
		modelCreatorKeys?: string[];
	}

	interface ImportResult {
		created: string[];
		updated: string[];
		errors: Array<{ index: number; slug?: string; message: string }>;
	}

	const adapters: Array<{ id: Adapter; label: string }> = [
		{ id: "openrouter", label: "OpenRouter" },
		{ id: "openai-compatible", label: "OpenAI-compatible" },
		{ id: "anthropic", label: "Anthropic" },
		{ id: "artificial-analysis", label: "Artificial Analysis" },
	];

	let connections = $state<Connection[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let saving = $state(false);
	let syncing = $state<string | null>(null);

	async function syncNow(row: Connection) {
		syncing = row.id;
		error = null;
		try {
			const response = await fetch("/api/admin/ops/registry-refresh-jobs", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ sourceId: row.id }),
			});
			const result = await response.json();
			if (!response.ok) throw new Error(result.error ?? "Sync could not start");
			window.location.assign(`/app/admin/jobs?runId=${encodeURIComponent(result.runId)}`);
		} catch (err) {
			error = err instanceof Error ? err.message : "Sync could not start";
		} finally {
			syncing = null;
		}
	}
	let importing = $state(false);
	let importResult = $state<ImportResult | null>(null);
	let formOpen = $state(false);
	let editingId = $state<string | null>(null);

	let name = $state("");
	let slug = $state("");
	let description = $state("");
	let adapter = $state<Adapter>("openai-compatible");
	let catalogProviderSlug = $state("");
	let modelCreatorKeys = $state("");
	let pendingBySource = $state<Record<string, number> | null>(null);
	let website = $state("");
	let apiBaseUrl = $state("");
	let modelsUrl = $state("");
	let docsUrl = $state("");
	let termsUrl = $state("");
	let status = $state<"active" | "inactive">("active");
	let apiKey = $state("");
	let secretKey = $state("");
	let slugTouched = $state(false);

	const aggregate = $derived(adapter === "openrouter" || adapter === "artificial-analysis");

	function slugify(value: string): string {
		return value
			.trim()
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "")
			.slice(0, 64);
	}

	function resetForm() {
		editingId = null;
		name = "";
		slug = "";
		description = "";
		adapter = "openai-compatible";
		catalogProviderSlug = "";
		modelCreatorKeys = "";
		website = "";
		apiBaseUrl = "";
		modelsUrl = "";
		docsUrl = "";
		termsUrl = "";
		status = "active";
		apiKey = "";
		secretKey = "";
		slugTouched = false;
	}

	function openCreate() {
		resetForm();
		formOpen = true;
	}

	function openEdit(row: Connection) {
		editingId = row.id;
		name = row.name;
		slug = row.slug;
		description = row.description;
		adapter = row.adapter;
		catalogProviderSlug = row.catalogProviderSlug ?? "";
		modelCreatorKeys = row.modelCreatorKeys?.join(", ") ?? "";
		website = row.website ?? "";
		apiBaseUrl = row.apiBaseUrl ?? "";
		modelsUrl = row.modelsUrl ?? "";
		docsUrl = row.docsUrl ?? "";
		termsUrl = row.termsUrl ?? "";
		status = row.status;
		apiKey = "";
		secretKey = "";
		slugTouched = true;
		formOpen = true;
	}

	function onNameInput(value: string) {
		name = value;
		if (!slugTouched && !editingId) slug = slugify(value);
	}

	async function load() {
		loading = true;
		error = null;
		void fetch("/api/admin/registry/staged-models?review=pending&limit=1")
			.then(async (response) => {
				pendingBySource = response.ok ? (await response.json()).sourceCounts ?? null : null;
			})
			.catch(() => { pendingBySource = null; });
		try {
			const res = await fetch("/api/admin/provider-connections", { credentials: "include" });
			const body = await res.json();
			if (!res.ok) throw new Error(body.error ?? "Failed to load provider sources");
			connections = body.connections ?? [];
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load provider sources";
		} finally {
			loading = false;
		}
	}

	function payload(): Record<string, unknown> {
		const body: Record<string, unknown> = {
			name,
			slug,
			description,
			adapter,
			website: website || null,
			apiBaseUrl: apiBaseUrl || null,
			modelsUrl: modelsUrl || null,
			docsUrl: docsUrl || null,
			termsUrl: termsUrl || null,
			catalogProviderSlug: aggregate ? null : catalogProviderSlug,
			modelCreatorKeys: adapter === "openrouter" ? modelCreatorKeys.split(/[,\s]+/).filter(Boolean) : [],
			status,
		};
		if (apiKey) body.apiKey = apiKey;
		if (secretKey) body.secretKey = secretKey;
		return body;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		saving = true;
		error = null;
		notice = null;
		try {
			const res = await fetch(
				editingId
					? `/api/admin/provider-connections/${editingId}`
					: "/api/admin/provider-connections",
				{
					method: editingId ? "PUT" : "POST",
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(payload()),
				},
			);
			const body = await res.json();
			if (!res.ok) throw new Error(body.error ?? "Save failed");
			notice = editingId ? "Provider source updated." : "Provider source added.";
			formOpen = false;
			resetForm();
			await load();
		} catch (err) {
			error = err instanceof Error ? err.message : "Save failed";
		} finally {
			saving = false;
		}
	}

	async function setStatus(row: Connection, next: "active" | "inactive") {
		error = null;
		notice = null;
		const res = await fetch(`/api/admin/provider-connections/${row.id}`, {
			method: "PUT",
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ status: next }),
		});
		const body = await res.json();
		if (!res.ok) {
			error = body.error ?? "Could not update status";
			return;
		}
		await load();
	}

	async function remove(row: Connection) {
		if (!confirm(`Delete provider source “${row.name}”?`)) return;
		error = null;
		const res = await fetch(`/api/admin/provider-connections/${row.id}`, {
			method: "DELETE",
			credentials: "include",
		});
		const body = await res.json();
		if (!res.ok) {
			error = body.error ?? "Delete failed";
			return;
		}
		notice = "Provider source deleted.";
		await load();
	}

	async function onImportFile(event: Event) {
		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];
		input.value = "";
		if (!file) return;
		importing = true;
		error = null;
		notice = null;
		importResult = null;
		try {
			const text = await file.text();
			const parsed = JSON.parse(text) as unknown;
			const res = await fetch("/api/admin/provider-connections/import", {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(parsed),
			});
			const body = await res.json();
			if (!res.ok) throw new Error(body.error ?? "Import failed");
			importResult = body as ImportResult;
			notice = `Imported ${body.created?.length ?? 0} new and updated ${body.updated?.length ?? 0}.`;
			await load();
		} catch (err) {
			error = err instanceof Error ? err.message : "Import failed";
		} finally {
			importing = false;
		}
	}

	function keyLabel(row: Connection): string {
		if (row.credentialSource === "database") return "Stored key";
		if (row.credentialSource === "environment") return "Environment fallback";
		return "No key";
	}

	function formatWhen(iso: string | null): string {
		if (!iso) return "—";
		const date = new Date(iso);
		if (Number.isNaN(date.getTime())) return "—";
		return date.toLocaleString();
	}

	onMount(load);
</script>

<div class="space-y-4">
	{#if error}
		<div class="rounded-md border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-200">
			{error}
		</div>
	{/if}
	{#if notice}
		<div class="rounded-md border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-950/30 px-4 py-3 text-sm text-green-800 dark:text-green-200">
			{notice}
		</div>
	{/if}

	<div class="flex flex-wrap items-center gap-3">
		<button
			type="button"
			class="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700"
			onclick={openCreate}
		>
			Add provider source
		</button>
		<label class="rounded-md border border-slate-300 dark:border-gray-600 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
			{importing ? "Importing…" : "Import JSON"}
			<input type="file" accept="application/json,.json" class="sr-only" onchange={onImportFile} disabled={importing} />
		</label>
	</div>

	{#if importResult && importResult.errors.length > 0}
		<div class="rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">
			<p class="font-medium mb-2">Some rows were not imported</p>
			<ul class="list-disc pl-5 space-y-1">
				{#each importResult.errors as row (row.index)}
					<li>Row {row.index + 1}{row.slug ? ` (${row.slug})` : ""}: {row.message}</li>
				{/each}
			</ul>
		</div>
	{/if}

	{#if formOpen}
		<form class="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 space-y-4" onsubmit={save}>
			<div class="flex items-center justify-between gap-3">
				<h2 class="text-base font-semibold text-slate-900 dark:text-white">
					{editingId ? "Edit provider source" : "New provider source"}
				</h2>
				<button type="button" class="text-sm text-slate-500 hover:text-slate-800 dark:hover:text-slate-200" onclick={() => (formOpen = false)}>
					Close
				</button>
			</div>
			<div class="grid gap-4 sm:grid-cols-2">
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Name</span>
					<input class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" value={name} oninput={(e) => onNameInput((e.currentTarget as HTMLInputElement).value)} required />
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Slug</span>
					<input class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={slug} oninput={() => (slugTouched = true)} required />
				</label>
				<label class="block text-sm sm:col-span-2">
					<span class="text-slate-700 dark:text-slate-300">Description</span>
					<textarea class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" rows="2" bind:value={description}></textarea>
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Adapter</span>
					<select class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={adapter}>
						{#each adapters as option (option.id)}
							<option value={option.id}>{option.label}</option>
						{/each}
					</select>
					<span class="mt-1 block text-xs text-slate-500 dark:text-slate-400">
							{#if adapter === "openrouter"}
								One source for the OpenRouter catalog.
							{:else if adapter === "artificial-analysis"}
								Enriches staged models. This adapter does not add a model host.
							{:else if adapter === "anthropic"}
								Direct Anthropic host that the OpenRouter catalog does not cover.
							{:else}
								Direct OpenAI-compatible host that the OpenRouter catalog does not cover.
							{/if}
						</span>
					</label>
				{#if adapter === "openrouter"}
					<label class="block text-sm">
						<span class="text-slate-700 dark:text-slate-300">Include model creators</span>
						<input class="form-input mt-1 w-full" bind:value={modelCreatorKeys} placeholder="amazon, anthropic, openai" />
						<span class="mt-1 block text-xs text-slate-500">Enter OpenRouter creator keys separated by commas. Leave blank to import all creators.</span>
					</label>
				{/if}
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Catalog provider slug</span>
					<input class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2 disabled:opacity-50" bind:value={catalogProviderSlug} disabled={aggregate} placeholder={aggregate ? "Not used for this adapter" : "openai"} />
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Website</span>
					<input class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={website} />
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">API base URL</span>
					<input class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={apiBaseUrl} placeholder="https://api.openai.com/v1" />
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Models URL</span>
					<input class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={modelsUrl} />
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Docs URL</span>
					<input class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={docsUrl} />
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Terms URL</span>
					<input class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={termsUrl} />
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Status</span>
					<select class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={status}>
						<option value="active">Active</option>
						<option value="inactive">Inactive</option>
					</select>
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">API key</span>
					<input type="password" autocomplete="new-password" class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={apiKey} placeholder={editingId ? "Leave blank to keep the current key" : ""} />
				</label>
				<label class="block text-sm">
					<span class="text-slate-700 dark:text-slate-300">Secret key</span>
					<input type="password" autocomplete="new-password" class="mt-1 w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-950 px-3 py-2" bind:value={secretKey} placeholder={editingId ? "Leave blank to keep the current secret" : ""} />
				</label>
			</div>
			<button type="submit" class="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60" disabled={saving}>
				{saving ? "Saving…" : "Save provider source"}
			</button>
		</form>
	{/if}

	<section class="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 overflow-x-auto">
		<table class="min-w-full text-sm">
			<thead class="text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-gray-700">
				<tr>
					<th class="px-4 py-3 font-medium">Name</th>
					<th class="px-4 py-3 font-medium">Adapter</th>
					<th class="px-4 py-3 font-medium">Status</th>
					<th class="px-4 py-3 font-medium">Key</th>
					<th class="px-4 py-3 font-medium">Last refresh</th>
					<th class="px-4 py-3 font-medium">Actions</th>
				</tr>
			</thead>
			<tbody>
				{#if loading}
					<tr><td class="px-4 py-6 text-slate-500" colspan="6">Loading provider sources…</td></tr>
				{:else if connections.length === 0}
					<tr><td class="px-4 py-6 text-slate-500" colspan="6">No provider sources yet.</td></tr>
				{:else}
					{#each connections as row (row.id)}
						<tr class="border-t border-slate-100 dark:border-gray-800">
							<td class="px-4 py-3">
								<div class="font-medium text-slate-900 dark:text-white">{row.name}</div>
								<div class="text-xs text-slate-500">{row.slug}</div>
							</td>
							<td class="px-4 py-3 text-slate-700 dark:text-slate-300">{row.adapter}</td>
							<td class="px-4 py-3 text-slate-700 dark:text-slate-300">{row.status}</td>
							<td class="px-4 py-3 text-slate-700 dark:text-slate-300">{keyLabel(row)}</td>
							<td class="px-4 py-3 text-slate-700 dark:text-slate-300">{formatWhen(row.lastRefreshAt)}</td>
							<td class="px-4 py-3">
								<div class="flex flex-wrap gap-2">
									{#if row.status === "active"}
										<button type="button" disabled={syncing !== null} class="font-medium text-brand-600 hover:underline disabled:opacity-50" onclick={() => void syncNow(row)}>{syncing === row.id ? "Starting…" : "Sync now"}</button>
									{/if}
									<a class="text-brand-600 hover:underline" href={`/app/admin/registry?tab=staged&sourceId=${encodeURIComponent(row.id)}`}>Review models{pendingBySource ? ` (${pendingBySource[row.id] ?? 0})` : ""}</a>
									<a class="text-brand-600 hover:underline" href={`/app/admin/jobs?sourceId=${encodeURIComponent(row.id)}`}>View runs</a>
									<a class="text-brand-600 hover:underline" href={`/app/admin/jobs?sourceId=${encodeURIComponent(row.id)}&schedule=1`}>Schedule</a>
									<button type="button" class="text-brand-600 dark:text-brand-400 hover:underline" onclick={() => openEdit(row)}>Edit</button>
									{#if row.status === "active"}
										<button type="button" class="text-slate-600 dark:text-slate-300 hover:underline" onclick={() => setStatus(row, "inactive")}>Deactivate</button>
									{:else}
										<button type="button" class="text-slate-600 dark:text-slate-300 hover:underline" onclick={() => setStatus(row, "active")}>Activate</button>
									{/if}
									<button type="button" class="text-red-600 dark:text-red-400 hover:underline" onclick={() => remove(row)}>Delete</button>
								</div>
							</td>
						</tr>
					{/each}
				{/if}
			</tbody>
		</table>
	</section>
</div>
