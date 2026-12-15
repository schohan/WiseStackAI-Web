<script lang="ts">
	import { onMount, tick } from "svelte";
	import type {
		ProviderConnectionAdapter,
		ProviderConnectionView,
	} from "../../lib/features/model-ingestion/workflows/source-management/provider-connection.schema";
	import type {
		ProviderConnectionTestResult,
		ProviderSourceSyncAttempt,
	} from "../../lib/features/model-ingestion/workflows/source-management/provider-connection-health";
	import type { ProviderSourcePreset } from "../../lib/features/model-ingestion/workflows/source-management/provider-source-preset";
	import ProviderSourceImport from "./ProviderSourceImport.svelte";

	type Adapter = ProviderConnectionAdapter;
	type AvailablePreset = Extract<ProviderSourcePreset, { availability: "available" }>;
	type Connection = ProviderConnectionView & { latestSyncAttempt?: ProviderSourceSyncAttempt | null };

	const adapters: Array<{ id: Adapter; label: string }> = [
		{ id: "openrouter", label: "OpenRouter" },
		{ id: "openai-compatible", label: "OpenAI-compatible" },
		{ id: "anthropic", label: "Anthropic" },
		{ id: "artificial-analysis", label: "Artificial Analysis" },
	];
	const syncLabels: Record<ProviderSourceSyncAttempt["status"], string> = {
		queued: "Queued",
		running: "Running",
		completed: "Succeeded",
		failed: "Failed",
		cancelled: "Cancelled",
	};

	let connections = $state<Connection[]>([]);
	let presets = $state<ProviderSourcePreset[]>([]);
	let pendingBySource = $state<Record<string, number> | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let formError = $state<string | null>(null);
	let presetsLoading = $state(false);
	let presetsError = $state<string | null>(null);
	let saving = $state(false);
	let busySource = $state<string | null>(null);
	let testingSource = $state<string | null>(null);
	let tested = $state<Record<string, ProviderConnectionTestResult>>({});
	let testErrors = $state<Record<string, string>>({});
	let activateId = $state<string | null>(null);
	let pickerOpen = $state(false);
	let formOpen = $state(false);
	let presetSearch = $state("");
	let selectedPreset = $state<AvailablePreset | null>(null);
	let editingId = $state<string | null>(null);
	let sourceNameInput = $state<HTMLInputElement>();
	let apiKeyInput = $state<HTMLInputElement>();
	let presetSearchInput = $state<HTMLInputElement>();
	let loadSequence = 0;

	let name = $state("");
	let slug = $state("");
	let description = $state("");
	let adapter = $state<Adapter>("openai-compatible");
	let catalogProviderSlug = $state("");
	let modelCreatorKeys = $state("");
	let website = $state("");
	let apiBaseUrl = $state("");
	let modelsUrl = $state("");
	let docsUrl = $state("");
	let termsUrl = $state("");
	let apiKey = $state("");
	let secretKey = $state("");
	let slugTouched = $state(false);

	const aggregate = $derived(adapter === "openrouter" || adapter === "artificial-analysis");
	const editing = $derived(connections.find((row) => row.id === editingId));
	const matchingPresets = $derived(presets.filter((preset) =>
		`${preset.name} ${preset.description} ${preset.kind}`.toLowerCase().includes(presetSearch.trim().toLowerCase()),
	));

	function slugify(value: string): string {
		return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 64).replace(/^-|-$/g, "");
	}

	function populateForm(row?: Connection, preset?: AvailablePreset, focusCredentials = false) {
		error = null;
		formError = null;
		pickerOpen = false;
		editingId = row?.id ?? null;
		selectedPreset = preset ?? null;
		name = row?.name ?? preset?.name ?? "";
		slug = row?.slug ?? preset?.defaults.slug ?? "";
		description = row?.description ?? preset?.description ?? "";
		adapter = row?.adapter ?? preset?.defaults.adapter ?? "openai-compatible";
		catalogProviderSlug = row?.catalogProviderSlug ?? preset?.defaults.catalogProviderSlug ?? "";
		modelCreatorKeys = row?.modelCreatorKeys?.join(", ") ?? "";
		website = row?.website ?? preset?.defaults.website ?? "";
		apiBaseUrl = row?.apiBaseUrl ?? preset?.defaults.apiBaseUrl ?? "";
		modelsUrl = row?.modelsUrl ?? preset?.defaults.modelsUrl ?? "";
		docsUrl = row?.docsUrl ?? preset?.docsUrl ?? "";
		termsUrl = row?.termsUrl ?? preset?.defaults.termsUrl ?? "";
		apiKey = "";
		secretKey = "";
		slugTouched = Boolean(row);
		formOpen = true;
		void tick().then(() => (focusCredentials ? apiKeyInput : sourceNameInput)?.focus());
	}

	function showPicker() {
		closeForm();
		presetSearch = "";
		pickerOpen = true;
		void tick().then(() => presetSearchInput?.focus());
	}

	function closeForm() {
		formOpen = false;
		apiKey = "";
		secretKey = "";
		formError = null;
	}

	function choosePreset(preset: AvailablePreset) {
		const existing = connections.find((row) => row.slug === preset.defaults.slug);
		populateForm(existing, existing ? undefined : preset);
	}

	function onNameInput(value: string) {
		name = value;
		if (!slugTouched) slug = slugify(value);
	}

	async function loadPresets() {
		presetsLoading = true;
		presetsError = null;
		try {
			const res = await fetch("/api/admin/provider-connections/presets");
			const body = await res.json();
			if (!res.ok) throw new Error(body.error ?? "Provider presets could not load.");
			presets = body.presets;
		} catch {
			presetsError = "Provider presets could not load.";
		} finally {
			presetsLoading = false;
		}
	}

	async function load(showLoading = false) {
		const sequence = ++loadSequence;
		if (showLoading) loading = true;
		const staged = fetch("/api/admin/registry/staged-models?review=pending&limit=1")
			.then(async (res) => res.ok ? (await res.json()).sourceCounts as Record<string, number> : null)
			.catch(() => null);
		try {
			const res = await fetch("/api/admin/provider-connections");
			const body = await res.json();
			if (!res.ok) throw new Error(body.error ?? "Failed to load provider sources.");
			if (sequence !== loadSequence) return;
			connections = body.connections;
			loadError = null;
		} catch (err) {
			if (sequence !== loadSequence) return;
			loadError = err instanceof Error ? err.message : "Failed to load provider sources.";
		} finally {
			if (sequence === loadSequence) loading = false;
		}
		const counts = await staged;
		if (sequence === loadSequence) pendingBySource = counts ?? null;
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
		};
		if (!editingId) body.status = "inactive";
		if (apiKey) body.apiKey = apiKey;
		if (secretKey) body.secretKey = secretKey;
		return body;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		saving = true;
		formError = null;
		notice = null;
		const id = editingId;
		try {
			const res = await fetch(id ? `/api/admin/provider-connections/${id}` : "/api/admin/provider-connections", {
				method: id ? "PUT" : "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload()),
			});
			const body = await res.json();
			if (!res.ok) throw new Error(body.error ?? "Save failed.");
			if (id) {
				delete tested[id];
				delete testErrors[id];
			}
			const saved: Connection = body.connection;
			notice = `${saved.name} updated.`;
			if (saved.status === "inactive") {
				const next = hasRefreshKey(saved) ? "Test the connection" : "Configure credentials";
				notice = `${saved.name} saved inactive. ${next} to continue setup.`;
			}
			closeForm();
			await load();
			if (saved.status === "inactive") {
				await tick();
				document.getElementById(`provider-source-${saved.id}`)?.focus();
			}
		} catch (err) {
			formError = err instanceof Error ? err.message : "Save failed.";
		} finally {
			saving = false;
		}
	}

	function hasRefreshKey(row: Connection): boolean {
		return row.apiKeyConfigured || (row.adapter === "artificial-analysis" && row.credentialSource === "environment");
	}

	function currentTest(row: Connection): ProviderConnectionTestResult | undefined {
		const result = tested[row.id];
		return result?.connectionUpdatedAt === row.updatedAt ? result : undefined;
	}

	async function testConnection(row: Connection) {
		busySource = row.id;
		testingSource = row.id;
		delete tested[row.id];
		delete testErrors[row.id];
		activateId = null;
		try {
			const res = await fetch(`/api/admin/provider-connections/${row.id}/test`, { method: "POST" });
			const body = await res.json();
			if (!res.ok) throw new Error(body.error ?? "The connection test failed.");
			tested[row.id] = body;
			await load();
		} catch (err) {
			testErrors[row.id] = err instanceof Error ? err.message : "The connection test failed.";
		} finally {
			busySource = null;
			testingSource = null;
		}
	}

	async function setStatus(row: Connection, status: "active" | "inactive") {
		const verification = currentTest(row);
		if (status === "active" && !verification) return;
		busySource = row.id;
		error = null;
		notice = null;
		try {
			const res = await fetch(`/api/admin/provider-connections/${row.id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status, ...(status === "active" ? { expectedUpdatedAt: verification?.connectionUpdatedAt } : {}) }),
			});
			const body = await res.json();
			if (res.status === 409) {
				delete tested[row.id];
				activateId = null;
			}
			if (!res.ok) throw new Error(body.error ?? "Could not update status.");
			activateId = null;
			delete tested[row.id];
			delete testErrors[row.id];
			notice = status === "active" ? `${row.name} activated. You can now sync its catalog.` : `${row.name} deactivated.`;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not update status.";
		} finally {
			await load();
			busySource = null;
		}
	}

	async function syncNow(row: Connection) {
		busySource = row.id;
		error = null;
		notice = null;
		try {
			const res = await fetch("/api/admin/ops/registry-refresh-jobs", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ sourceId: row.id }),
			});
			const body = await res.json();
			if (!res.ok) throw new Error(body.error ?? "Sync could not start.");
			notice = `Sync queued for ${row.name}.`;
			await load();
		} catch (err) {
			error = err instanceof Error ? err.message : "Sync could not start.";
		} finally {
			busySource = null;
		}
	}

	async function remove(row: Connection) {
		if (!confirm(`Delete provider source “${row.name}”?`)) return;
		busySource = row.id;
		error = null;
		notice = null;
		try {
			const res = await fetch(`/api/admin/provider-connections/${row.id}`, { method: "DELETE" });
			const body = await res.json();
			if (!res.ok) throw new Error(body.error ?? "Delete failed.");
			notice = `${row.name} deleted.`;
			await load();
		} catch (err) {
			error = err instanceof Error ? err.message : "Delete failed.";
		} finally {
			busySource = null;
		}
	}

	function keyLabel(row: Connection): string {
		if (row.apiKeyConfigured) return "Stored key";
		if (hasRefreshKey(row)) return "Environment key";
		return "API key required";
	}

	function syncInProgress(row: Connection): boolean {
		return row.latestSyncAttempt?.status === "queued" || row.latestSyncAttempt?.status === "running";
	}

	function formatWhen(iso: string | null): string {
		if (!iso) return "—";
		const date = new Date(iso);
		return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
	}

	onMount(() => {
		void load(true);
		void loadPresets();
		const timer = setInterval(() => {
			if (connections.some(syncInProgress) && document.visibilityState === "visible") void load();
		}, 5000);
		return () => clearInterval(timer);
	});
</script>

<div class="space-y-4">
	{#if loadError}
		<div role="alert" class="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/30 dark:text-red-200">
			{loadError} <button type="button" class="link ml-2" onclick={() => void load(true)}>Retry</button>
		</div>
	{/if}
	{#if error}
		<div role="alert" class="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/30 dark:text-red-200">{error}</div>
	{/if}
	{#if notice}
		<div role="status" class="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-green-800 dark:bg-green-950/30 dark:text-green-200">{notice}</div>
	{/if}

	<div class="flex flex-wrap items-center gap-3">
		<button type="button" class="btn btn--primary btn--sm" disabled={saving} onclick={showPicker}>Add provider source</button>
		<ProviderSourceImport onImported={() => void load()} />
	</div>

	{#if pickerOpen}
		<section aria-labelledby="source-picker-heading" class="space-y-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
			<div class="flex items-center justify-between gap-3">
				<h2 id="source-picker-heading" class="font-semibold">Choose a provider</h2>
				<button type="button" class="link text-sm" onclick={() => (pickerOpen = false)}>Cancel</button>
			</div>
			<label class="block max-w-md text-sm">
				Search providers
				<input type="search" class="form-input mt-1 w-full" bind:value={presetSearch} bind:this={presetSearchInput} placeholder="Search by provider name" />
			</label>
			{#if presetsLoading}
				<p role="status" class="text-sm text-slate-500">Loading presets…</p>
			{:else if presetsError}
				<p role="alert" class="text-sm">{presetsError} <button type="button" class="link ml-2" onclick={loadPresets}>Retry</button></p>
			{:else if presets.length === 0}
				<p class="text-sm text-slate-500">Provider presets are unavailable. You can still set up a custom endpoint.</p>
			{:else if matchingPresets.length === 0}
				<p class="text-sm text-slate-500">No providers match your search.</p>
			{/if}
			<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
				{#each matchingPresets as preset (preset.id)}
					<article class="flex flex-col items-start gap-2 rounded-md border border-slate-200 p-3 text-sm dark:border-gray-700">
						<h3 class="font-medium">{preset.name}</h3>
						{#if preset.kind === "enrichment"}
							<p class="text-xs font-medium text-slate-600 dark:text-slate-400">Catalog enrichment</p>
						{/if}
						<p class="flex-1 text-slate-600 dark:text-slate-400">{preset.description}</p>
						{#if preset.availability === "available"}
							<button type="button" class="link" onclick={() => choosePreset(preset)}>
								{connections.some((row) => row.slug === preset.defaults.slug) ? "Edit source" : "Set up"} <span class="sr-only">{preset.name}</span>
							</button>
						{:else}
							<p class="text-xs text-slate-600 dark:text-slate-400">Setup unavailable. {preset.unavailableReason}</p>
						{/if}
					</article>
				{/each}
				<article class="flex flex-col items-start gap-2 rounded-md border border-slate-200 p-3 text-sm dark:border-gray-700">
					<h3 class="font-medium">Custom endpoint</h3>
					<p class="flex-1 text-slate-600 dark:text-slate-400">Choose an adapter and enter the connection details.</p>
					<button type="button" class="link" onclick={() => populateForm()}>Set up custom endpoint</button>
				</article>
			</div>
		</section>
	{/if}

	{#if formOpen}
		<form aria-labelledby="source-form-heading" class="space-y-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900" onsubmit={save}>
			<div class="flex items-start justify-between gap-3">
				<div>
					<h2 id="source-form-heading" class="font-semibold">{editing ? `Edit ${editing.name}` : selectedPreset ? `Set up ${selectedPreset.name}` : "Set up a custom endpoint"}</h2>
					<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
						{#if editing?.status === "active"}Changes to this active source take effect when saved.
						{:else}Save the source inactive, then test credentials and model discovery before activation.{/if}
					</p>
				</div>
				<button type="button" class="link text-sm" disabled={saving} onclick={closeForm}>Cancel</button>
			</div>
			<div class="grid gap-4 sm:grid-cols-2">
				<label class="block text-sm">
					Source name
					<input class="form-input mt-1 w-full" value={name} oninput={(event) => onNameInput(event.currentTarget.value)} bind:this={sourceNameInput} required />
				</label>
				<label class="block text-sm">
					API key
					<input type="password" autocomplete="new-password" class="form-input mt-1 w-full" bind:value={apiKey} bind:this={apiKeyInput} placeholder={editing?.apiKeyConfigured ? "Leave blank to keep the current key" : ""} />
				</label>
				{#if !selectedPreset}
					<label class="block text-sm">
						Adapter
						<select class="form-select mt-1" bind:value={adapter}>
							{#each adapters as option (option.id)}
								<option value={option.id}>{option.label}</option>
							{/each}
						</select>
					</label>
					<label class="block text-sm">
						API base URL
						<input type="url" class="form-input mt-1 w-full" bind:value={apiBaseUrl} placeholder="https://api.example.com/v1" required={!editing && !aggregate} />
					</label>
					{#if !aggregate}
						<label class="block text-sm">
							Catalog provider slug
							<input class="form-input mt-1 w-full" bind:value={catalogProviderSlug} placeholder="example-provider" required />
							<span class="mt-1 block text-xs text-slate-500">Links this direct source to a provider in the model catalog.</span>
						</label>
					{/if}
				{/if}
			</div>
			{#if selectedPreset?.docsUrl}
				<a class="link text-sm" href={selectedPreset.docsUrl} target="_blank" rel="noreferrer">{selectedPreset.name} documentation</a>
			{/if}
			<details class="rounded-md border border-slate-200 p-3 dark:border-gray-700">
				<summary class="cursor-pointer text-sm font-medium">Advanced settings</summary>
				<div class="mt-3 grid gap-4 sm:grid-cols-2">
					<label class="block text-sm">
						Source slug
						<input class="form-input mt-1 w-full" bind:value={slug} oninput={() => (slugTouched = true)} />
					</label>
					<label class="block text-sm">
						Description
						<input class="form-input mt-1 w-full" bind:value={description} />
					</label>
					{#if selectedPreset}
						<label class="block text-sm">
							API base URL
							<input class="form-input mt-1 w-full" bind:value={apiBaseUrl} />
						</label>
						{#if !aggregate}
							<label class="block text-sm">
								Catalog provider slug
								<input class="form-input mt-1 w-full" bind:value={catalogProviderSlug} />
							</label>
						{/if}
					{/if}
					<label class="block text-sm">
						Models URL
						<input class="form-input mt-1 w-full" bind:value={modelsUrl} />
					</label>
					{#if adapter === "openrouter"}
						<label class="block text-sm">
							Include model creators
							<input class="form-input mt-1 w-full" bind:value={modelCreatorKeys} placeholder="amazon, anthropic, openai" />
							<span class="mt-1 block text-xs text-slate-500">Use comma-separated OpenRouter creator keys. Leave blank to sync all creators.</span>
						</label>
					{/if}
					<label class="block text-sm">
						Website
						<input class="form-input mt-1 w-full" bind:value={website} />
					</label>
					<label class="block text-sm">
						Docs URL
						<input class="form-input mt-1 w-full" bind:value={docsUrl} />
					</label>
					<label class="block text-sm">
						Terms URL
						<input class="form-input mt-1 w-full" bind:value={termsUrl} />
					</label>
					{#if !selectedPreset}
						<label class="block text-sm">
							Secret key
							<input type="password" autocomplete="new-password" class="form-input mt-1 w-full" bind:value={secretKey} placeholder={editing?.secretKeyConfigured ? "Leave blank to keep the current secret" : ""} />
						</label>
					{/if}
				</div>
			</details>
			{#if formError}
				<p role="alert" class="text-sm text-red-700 dark:text-red-300">{formError}</p>
			{/if}
			<button aria-busy={saving} type="submit" class="btn btn--primary btn--sm" disabled={saving}>
				{saving ? "Saving…" : editing ? "Save changes" : "Save inactive"}
			</button>
		</form>
	{/if}

	{#if loading}
		<p role="status" class="py-4 text-sm text-slate-500">Loading provider sources…</p>
	{:else if connections.length === 0 && !loadError}
		<section class="rounded-lg border border-slate-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-900">
			<h2 class="font-medium">No provider sources yet</h2>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">Connect an inference provider to sync its model catalog into the review queue.</p>
		</section>
	{:else if connections.length > 0}
		<section aria-label="Provider sources" class="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-gray-700 dark:bg-gray-900">
			<table class="min-w-full text-sm">
				<thead class="border-b border-slate-200 text-left text-slate-500 dark:border-gray-700 dark:text-slate-400">
					<tr>
						<th scope="col" class="px-4 py-3 font-medium">Source</th>
						<th scope="col" class="px-4 py-3 font-medium">Status</th>
						<th scope="col" class="px-4 py-3 font-medium">Latest sync</th>
						<th scope="col" class="px-4 py-3 font-medium">Actions</th>
					</tr>
				</thead>
				<tbody>
					{#each connections as row (row.id)}
						{@const result = currentTest(row)}
						{@const attempt = row.latestSyncAttempt}
						{@const pending = pendingBySource?.[row.id] ?? 0}
						{@const reviewUrl = `/app/admin/registry?tab=staged&sourceId=${encodeURIComponent(row.id)}`}
						{@const jobsUrl = `/app/admin/jobs?sourceId=${encodeURIComponent(row.id)}`}
						<tr id={`provider-source-${row.id}`} tabindex="-1" class="border-t border-slate-100 align-top dark:border-gray-800">
							<th scope="row" class="px-4 py-3 text-left font-medium">
								{row.name}
								<div class="mt-1 text-xs font-normal text-slate-500">{adapters.find((item) => item.id === row.adapter)?.label ?? row.adapter}</div>
							</th>
							<td class="px-4 py-3">
								{row.status === "active" ? "Active" : "Inactive"}
								<div class="mt-1 text-xs text-slate-500">{keyLabel(row)}</div>
								{#if result}
									<p role="status" class="mt-1 text-xs text-green-700 dark:text-green-300">Connection checked · {result.modelCount} {result.modelCount === 1 ? "model" : "models"} found</p>
								{:else if testErrors[row.id]}
									<p role="alert" class="mt-1 max-w-xs text-xs text-red-700 dark:text-red-300">{testErrors[row.id]}</p>
								{/if}
							</td>
							<td class="px-4 py-3">
								{#if attempt}
									<a class="link" href={`/app/admin/jobs?runId=${encodeURIComponent(attempt.jobId)}`}>{syncLabels[attempt.status] ?? attempt.status}</a>
									<div class="mt-1 text-xs text-slate-500">{formatWhen(attempt.at)}</div>
								{:else}
									{row.lastRefreshAt ? "Succeeded" : "No sync attempts yet"}
								{/if}
								{#if row.lastRefreshAt}
									<div class="mt-1 text-xs text-slate-500">Last success {formatWhen(row.lastRefreshAt)}</div>
								{/if}
							</td>
							<td class="px-4 py-3">
								{#if activateId === row.id && result}
									<div class="max-w-xs space-y-2">
										<p class="text-slate-600 dark:text-slate-400">
											{#if row.catalogProviderSlug}
												Activating this source can route inference for <strong>{row.catalogProviderSlug}</strong> to this connection ahead of OpenRouter or another configured source.
											{:else if row.adapter === "openrouter"}
												This connection can become the active OpenRouter route for inference and catalog syncs.
											{:else}
												This connection will be available for catalog enrichment syncs.
											{/if}
										</p>
										<div class="flex flex-wrap gap-3">
											<button type="button" class="btn btn--primary btn--sm" disabled={busySource !== null} onclick={() => setStatus(row, "active")}>Confirm activation</button>
											<button type="button" class="link" onclick={() => (activateId = null)}>Cancel</button>
										</div>
									</div>
								{:else}
									<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
										{#if !hasRefreshKey(row)}
											<button type="button" class="link font-medium" onclick={() => populateForm(row, undefined, true)}>Configure credentials</button>
										{:else if row.status === "inactive"}
											{#if result}
												<button type="button" class="link font-medium" disabled={busySource !== null} onclick={() => (activateId = row.id)}>Activate</button>
											{:else}
												<button aria-busy={testingSource === row.id} type="button" class="link font-medium" disabled={busySource !== null} onclick={() => testConnection(row)}>{testingSource === row.id ? "Testing…" : "Test connection"}</button>
											{/if}
										{:else if syncInProgress(row)}
											<a class="link font-medium" href={`/app/admin/jobs?runId=${encodeURIComponent(attempt?.jobId ?? "")}`}>View sync</a>
										{:else if attempt?.status === "failed" || attempt?.status === "cancelled" || pending === 0}
											<button type="button" class="link font-medium" disabled={busySource !== null} onclick={() => syncNow(row)}>{attempt?.status === "failed" || attempt?.status === "cancelled" ? "Retry sync" : "Sync catalog"}</button>
										{/if}
										{#if pending > 0}
											<a class="link font-medium" href={reviewUrl}>Review {pending} staged {pending === 1 ? "model" : "models"}</a>
										{/if}
										<details class="relative">
											<summary class="link cursor-pointer">Manage</summary>
											<div class="mt-2 grid justify-items-start gap-2">
												<button type="button" class="link" onclick={() => populateForm(row)}>Edit</button>
												{#if hasRefreshKey(row) && (row.status === "active" || result)}
															<button aria-busy={testingSource === row.id} type="button" class="link" disabled={busySource !== null} onclick={() => testConnection(row)}>{testingSource === row.id ? "Testing…" : "Test connection"}</button>
												{/if}
												{#if row.status === "active" && hasRefreshKey(row) && !syncInProgress(row) && pending > 0 && attempt?.status !== "failed" && attempt?.status !== "cancelled"}
													<button type="button" class="link" disabled={busySource !== null} onclick={() => syncNow(row)}>Sync catalog</button>
												{/if}
												{#if pending === 0}<a class="link" href={reviewUrl}>Review models</a>{/if}
												<a class="link" href={jobsUrl}>View runs</a>
												<a class="link" href={`${jobsUrl}&schedule=1`}>Schedule</a>
												{#if row.status === "active"}
													<button type="button" class="link" disabled={busySource !== null} onclick={() => setStatus(row, "inactive")}>Deactivate</button>
												{/if}
												<button type="button" class="text-red-700 hover:underline dark:text-red-300" disabled={busySource !== null} onclick={() => remove(row)}>Delete</button>
											</div>
										</details>
									</div>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</section>
	{/if}
</div>
