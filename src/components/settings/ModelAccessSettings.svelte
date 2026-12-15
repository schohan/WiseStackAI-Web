<script lang="ts">
	import ModelAccessList from "./ModelAccessList.svelte";
	import { EMPTY_MODEL_ACCESS, type ModelAccess } from "../../lib/find/model-access";

	/** Org model access: which creators and hosting providers runs may use. Editable with org.manage. */
	let { orgId }: { orgId: string } = $props();

	interface Option {
		id: string;
		name: string;
		models: number;
	}

	let saved = $state<ModelAccess>(EMPTY_MODEL_ACCESS);
	let draft = $state<ModelAccess>(EMPTY_MODEL_ACCESS);
	let creators = $state<Option[]>([]);
	let hosts = $state<Option[]>([]);
	let withoutHostData = $state(0);
	let canManage = $state(false);
	let loading = $state(true);
	let saving = $state(false);
	let status = $state<string | null>(null);
	let error = $state<string | null>(null);

	const url = $derived(`/api/orgs/${orgId}/model-access`);
	const dirty = $derived(JSON.stringify(draft) !== JSON.stringify(saved));
	const totalModels = $derived(creators.reduce((sum, option) => sum + option.models, 0));
	/** Exact, because each model has one creator. */
	const hiddenByCreators = $derived.by(() => {
		const { mode, ids } = draft.creators;
		if (ids.length === 0) return 0;
		const listed = creators.filter((option) => ids.includes(option.id)).reduce((sum, option) => sum + option.models, 0);
		return mode === "deny" ? listed : totalModels - listed;
	});

	async function load() {
		try {
			const res = await fetch(`${url}?options=1`);
			if (!res.ok) throw new Error("Could not load model access");
			const data = await res.json();
			saved = data.access;
			draft = structuredClone(data.access);
			creators = data.creators;
			hosts = data.hosts;
			withoutHostData = data.withoutHostData;
			canManage = data.canManage;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load model access";
		} finally {
			loading = false;
		}
	}

	async function save(event: Event) {
		event.preventDefault();
		if (!dirty || saving) return;
		saving = true;
		status = null;
		error = null;
		try {
			const res = await fetch(url, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(draft),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Could not save");
			saved = data.access;
			draft = structuredClone(data.access);
			status = "Saved. Pickers and new runs use these lists now.";
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save";
		} finally {
			saving = false;
		}
	}

	$effect(() => {
		void load();
	});
</script>

<div class="mb-6">
	<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Model access</h2>
	<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
		Choose which model creators and hosting providers your organization may use. Benchmarks, Quick Compares and Quick
		Prompts only offer models that pass both lists, and runs with other models are refused. When a hosting provider
		list is set, each request is sent only to allowed hosts, with no fallback to others.
	</p>
</div>

{#if loading}
	<p role="status" class="text-sm text-slate-500 dark:text-slate-400">Loading model access…</p>
{:else}
	<form class="space-y-6" onsubmit={save}>
		<ModelAccessList
			id="creators"
			title="Model creators"
			description="Who made the model, for example DeepSeek or Meta."
			noun="creators"
			options={creators}
			value={draft.creators}
			disabled={!canManage || saving}
			onchange={(next) => {
				draft = { ...draft, creators: next };
				status = null;
			}}
		/>
		{#if hiddenByCreators > 0}
			<p class="-mt-4 text-sm text-slate-600 dark:text-slate-300">This list hides {hiddenByCreators} of {totalModels} active models.</p>
		{/if}
		<ModelAccessList
			id="hosts"
			title="Hosting providers"
			description="Who serves the model, for example Amazon Bedrock or Google Vertex. A model passes when at least one of its hosts is allowed, and runs go only to those hosts."
			noun="hosting providers"
			options={hosts}
			value={draft.hosts}
			disabled={!canManage || saving}
			onchange={(next) => {
				draft = { ...draft, hosts: next };
				status = null;
			}}
		/>
		{#if draft.hosts.ids.length > 0 && withoutHostData > 0}
			<p class="-mt-4 text-sm text-amber-700 dark:text-amber-300">
				{withoutHostData} active model{withoutHostData === 1 ? " has" : "s have"} no hosting data yet. They are hidden while this list is set, because their hosts can't be checked.
			</p>
		{/if}

		{#if error}
			<p class="text-sm text-danger" role="alert">{error}</p>
		{:else if status}
			<p class="text-sm text-emerald-600 dark:text-emerald-400" role="status">{status}</p>
		{/if}
		{#if canManage}
			<div class="flex justify-end gap-2">
				{#if dirty}
					<button type="button" class="btn btn--ghost text-sm" disabled={saving} onclick={() => (draft = structuredClone(saved))}>Cancel</button>
				{/if}
				<button aria-busy={saving} type="submit" class="btn btn--primary text-sm" disabled={saving || !dirty}>
					{saving ? "Saving…" : "Save model access"}
				</button>
			</div>
		{:else}
			<p class="text-xs text-slate-500 dark:text-slate-400">Only organization admins can change these.</p>
		{/if}
	</form>
{/if}
