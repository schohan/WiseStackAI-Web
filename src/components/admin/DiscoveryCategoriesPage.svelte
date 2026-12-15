<script lang="ts">
	import { onMount } from "svelte";
	import type { DiscoveryCategory, DiscoveryTask } from "../../lib/features/model-registry/workflows/catalog/discovery-categories";

	interface PreviewModel { id: string; name: string }

	interface Preview {
		id: string;
		label: string;
		total: number;
		added: number;
		removed: number;
		models: (PreviewModel & { reasons: { task: string; rule: string[] }[] })[];
		addedModels: PreviewModel[];
		removedModels: PreviewModel[];
	}

	const endpoint = "/api/admin/registry/discovery-categories";
	let categories = $state<DiscoveryCategory[]>([]);
	let capabilities = $state<string[]>([]);
	let selectedId = $state("");
	let selected = $derived(categories.find((category) => category.id === selectedId));
	let ready = $state(false);
	let busy = $state(false);
	let error = $state("");
	let message = $state("");
	let previews = $state<Preview[]>([]);
	let previewSnapshot = $state("");
	let serialized = $derived(JSON.stringify(categories));
	let previewCurrent = $derived(previewSnapshot === serialized);

	async function send(method: "GET" | "POST" | "PUT", body?: string) {
		const response = await fetch(endpoint, {
			method,
			...(body && { body, headers: { "Content-Type": "application/json" } }),
		});
		const data = await response.json().catch(() => ({}));
		if (!response.ok) throw new Error(data.error ?? "Unable to load or save discovery categories.");
		return data;
	}

	onMount(async () => {
		try {
			const data = await send("GET");
			categories = data.categories;
			capabilities = data.capabilities;
			selectedId = categories[0]?.id ?? "";
			ready = true;
		} catch (err) {
			error = String(err instanceof Error ? err.message : err);
		}
	});

	function addTask(category: DiscoveryCategory) {
		category.tasks.push({ id: crypto.randomUUID(), label: "", rules: [[]] });
	}

	function addCategory() {
		const category: DiscoveryCategory = {
			id: crypto.randomUUID(), label: "", description: "", published: false, tasks: [],
		};
		categories.push(category);
		selectedId = category.id;
		addTask(categories[categories.length - 1]);
	}

	function removeUnpublishedCategory(id: string) {
		categories = categories.filter((category) => category.id !== id);
		selectedId = categories[0]?.id ?? "";
	}

	function moveCategory(offset: number) {
		const from = categories.findIndex((category) => category.id === selectedId);
		const to = from + offset;
		if (from < 0 || to < 0 || to >= categories.length) return;
		const next = [...categories];
		[next[from], next[to]] = [next[to], next[from]];
		categories = next;
	}

	function addCapability(task: DiscoveryTask, ruleIndex: number, capability: string) {
		const rule = task.rules[ruleIndex];
		if (capability && !rule.includes(capability)) rule.push(capability);
	}

	async function submit(method: "POST" | "PUT") {
		const snapshot = serialized;
		busy = true;
		error = "";
		message = "";
		try {
			const result = await send(method, snapshot);
			if (method === "POST") {
				previews = result.previews;
				previewSnapshot = snapshot;
			} else {
				categories = result.categories;
				previews = [];
				previewSnapshot = "";
				message = "Discovery categories saved.";
			}
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			busy = false;
		}
	}
</script>

{#if error}<p role="alert" class="mb-4 text-sm text-danger">{error}</p>{/if}
{#if message}<p role="status" class="mb-4 text-sm">{message}</p>{/if}
{#if ready}
	<fieldset disabled={busy} class="space-y-5">
		<div class="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
			<div class="space-y-2">
				{#each categories as category (category.id)}
					<button type="button" class="btn btn--{category.id === selectedId ? 'primary' : 'secondary'} w-full justify-start text-sm"
						aria-pressed={category.id === selectedId} onclick={() => selectedId = category.id}>
						{category.label || "New category"}{category.published ? "" : " (unpublished)"}
					</button>
				{/each}
				<button class="btn btn--secondary w-full text-sm" type="button" onclick={addCategory}>Add category</button>
			</div>
			{#if selected}
				{@const category = selected}
				<div class="card p-4 space-y-4">
					<div class="flex flex-wrap gap-2">
						<button class="btn btn--secondary text-sm" type="button" disabled={categories[0]?.id === selectedId} onclick={() => moveCategory(-1)}>Move up</button>
						<button class="btn btn--secondary text-sm" type="button" disabled={categories.at(-1)?.id === selectedId} onclick={() => moveCategory(1)}>Move down</button>
						{#if !category.published}
							<button class="btn btn--secondary text-sm" type="button"
								onclick={() => removeUnpublishedCategory(category.id)}>Remove category</button>
						{/if}
					</div>
					<label class="block text-sm">Category name<input class="form-input mt-1" maxlength="100" bind:value={category.label} /></label>
					<label class="block text-sm">Description<input class="form-input mt-1" maxlength="300" bind:value={category.description} /></label>
					<label class="flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={category.published} /> Published</label>
					<h2 class="font-semibold">Task mappings</h2>
					<p class="text-sm text-slate-600 dark:text-slate-400">An offering qualifies when it has every capability in any one rule.</p>
					{#each category.tasks as task, taskIndex (task.id)}
						<div class="rounded border border-slate-200 dark:border-gray-700 p-3 space-y-3">
							<div class="flex flex-wrap gap-2 items-end">
								<label class="flex-1 text-sm">Task name<input class="form-input mt-1" maxlength="100" bind:value={task.label} /></label>
								<button type="button" class="btn btn--secondary text-sm" disabled={category.tasks.length === 1}
									onclick={() => category.tasks.splice(taskIndex, 1)}>Remove task</button>
							</div>
							{#each task.rules as rule, index}
								<div class="space-y-2">
									<div class="flex flex-wrap items-center gap-2">
										<span class="text-sm">Rule {index + 1}</span>
										{#each rule as capability, capabilityIndex}
											<button class="badge badge--info cursor-pointer" type="button" aria-label="Remove {capability}"
												onclick={() => rule.splice(capabilityIndex, 1)}>{capability} ×</button>
										{/each}
									</div>
									<div class="flex flex-wrap gap-2">
										<select class="form-select text-sm" aria-label="Add capability to rule {index + 1}"
											onchange={(event) => { addCapability(task, index, event.currentTarget.value); event.currentTarget.value = ""; }}>
											<option value="">Add capability</option>
											{#each capabilities as capability}
												<option value={capability} disabled={rule.includes(capability)}>{capability}</option>
											{/each}
										</select>
										<button class="btn btn--secondary text-sm" type="button" disabled={task.rules.length === 1}
											onclick={() => task.rules.splice(index, 1)}>Remove rule</button>
									</div>
								</div>
							{/each}
							<button class="btn btn--secondary text-sm" type="button" onclick={() => task.rules.push([])}>Add alternative rule</button>
						</div>
					{/each}
					<button class="btn btn--secondary text-sm" type="button" onclick={() => addTask(category)}>Add task</button>
				</div>
			{/if}
		</div>
		<div class="flex flex-wrap gap-2">
			<button class="btn btn--secondary text-sm" type="button" onclick={() => submit("POST")}>Preview matches</button>
			<button class="btn btn--primary text-sm" type="button" onclick={() => submit("PUT")}>Save categories</button>
		</div>
	</fieldset>
	{#if busy}<p role="status" class="mt-4 text-sm">Working…</p>{/if}
	{#if previewCurrent}
		<section class="mt-6 space-y-2" aria-label="Discovery preview">
			<h2 class="font-semibold">Preview matches</h2>
			{#each previews as preview (preview.id)}
				<details class="card p-3" open={preview.id === selectedId}>
					<summary class="cursor-pointer text-sm">
						{preview.label} · {preview.total} matching · {preview.added} added · {preview.removed} removed
					</summary>
					{#each [
						{ heading: "Added offerings", models: preview.addedModels, total: preview.added },
						{ heading: "Removed offerings", models: preview.removedModels, total: preview.removed },
					] as change}
						{#if change.total}
							<h3 class="mt-3 text-sm font-semibold">{change.heading}</h3>
							<ul class="pl-4 list-disc text-sm">
								{#each change.models as model}
									<li>{model.name} ({model.id})</li>
								{/each}
							</ul>
							{#if change.total > change.models.length}
								<p class="text-sm">Showing {change.models.length} of {change.total} offerings.</p>
							{/if}
						{/if}
					{/each}
					{#if preview.models.length}
						<ul class="mt-2 space-y-2 text-sm">
							{#each preview.models as model}
								<li><strong>{model.name}</strong> <span class="text-slate-500">({model.id})</span>
									<ul class="pl-4 list-disc">
										{#each model.reasons as reason}
											<li>{reason.task} — {reason.rule.join(" + ")}</li>
										{/each}
									</ul>
								</li>
							{/each}
						</ul>
						{#if preview.total > preview.models.length}
							<p class="mt-2 text-sm">Showing {preview.models.length} of {preview.total} matching offerings.</p>
						{/if}
					{/if}
				</details>
			{/each}
		</section>
	{/if}
{:else if !error}
	<p role="status" class="text-sm">Loading discovery categories…</p>
{/if}
