<script lang="ts">
	/**
	 * Adds document images to a field extraction dataset. The images are uploaded here; a worker then
	 * has a model fill in each record's fields and adds the records, to be checked on the review screen.
	 */
	import CreditAction from "../shared/CreditAction.svelte";
	import { onDestroy, onMount, type Snippet } from "svelte";
	import GuideSlideOver from "../shared/GuideSlideOver.svelte";
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";
	import FileDropZone from "../ui/FileDropZone.svelte";
	import ImageBatchStatus from "./ImageBatchStatus.svelte";
	import { IMAGE_PREFILL_MAX } from "../../lib/features/golden-synthesis/workflows/synthesis/image-prefill";
	import { IMAGE_TYPES, imageBatchCredits, inParallel, pickImages } from "./image-batch";

	interface Props {
		orgId: string;
		projectId: string;
		datasetId: string;
		teamId?: string | null;
		/** The records were added; opens the review at one of them, or shows the list. */
		onadded: (reviewCaseId?: string) => void;
		/** Shown beside the button. */
		children?: Snippet;
	}

	let { orgId, projectId, datasetId, teamId = null, onadded, children }: Props = $props();

	interface Item {
		key: number;
		file: File;
		url: string;
		state: "chosen" | "uploading" | "uploaded" | "failed";
		fileId?: string;
		reason?: string;
	}

	const UPLOADS_AT_ONCE = 4;

	let batches = $state<string[]>([]);
	let batchesError = $state(false);
	/** What a new batch may do; null until loaded. */
	let limits = $state<{ allowance: { balance: number; left: number; available: number }; maxFileSizeBytes: number; blocked: string | null } | null>(null);

	let open = $state(false);
	let items = $state<Item[]>([]);
	let leftOut = $state<string[]>([]);
	let phase = $state<"choosing" | "uploading" | "starting">("choosing");
	let error = $state<string | null>(null);
	let askDiscard = $state(false);
	let uploads: AbortController | undefined;
	let nextKey = 0;
	let destroyed = false;

	const base = $derived(`/api/orgs/${orgId}/datasets`);
	const credits = $derived(imageBatchCredits(items.length));
	const cannotAfford = $derived(limits !== null && credits > limits.allowance.available);
	const affordable = $derived(limits ? Math.floor(limits.allowance.available / imageBatchCredits(1)) : 0);
	const uploaded = $derived(items.filter((item) => item.state === "uploaded").length);
	const failed = $derived(items.filter((item) => item.state === "failed").length);
	const plural = (count: number) => `${count} ${count === 1 ? "image" : "images"}`;

	async function load() {
		batchesError = false;
		try {
			const res = await fetch(`${base}/${datasetId}/image-batches`);
			if (!res.ok) throw new Error();
			const data = (await res.json()) as NonNullable<typeof limits> & { jobIds: string[] };
			if (destroyed) return;
			limits = data;
			batches = [...new Set([...batches, ...data.jobIds])];
		} catch {
			batchesError = true;
		}
	}

	function openDrawer() {
		open = true;
		error = null;
		// The balance may have changed since the page loaded.
		void load();
	}

	function add(files: File[]) {
		if (!limits) return;
		error = null;
		const picked = pickImages(items.map((item) => item.file), files, limits.maxFileSizeBytes);
		leftOut = picked.leftOut;
		items = [...items, ...picked.add.map((file): Item => ({ key: nextKey++, file, url: URL.createObjectURL(file), state: "chosen" }))];
	}

	function remove(item: Item) {
		URL.revokeObjectURL(item.url);
		items = items.filter((other) => other.key !== item.key);
		if (failed === 0) error = null;
	}

	function reset() {
		uploads?.abort();
		for (const item of items) URL.revokeObjectURL(item.url);
		items = [];
		leftOut = [];
		error = null;
		phase = "choosing";
	}

	function close() {
		open = false;
		askDiscard = false;
		reset();
	}

	function requestClose() {
		// The batch is being started: a moment later the drawer closes by itself.
		if (phase === "starting") return;
		if (items.length > 0) askDiscard = true;
		else close();
	}

	async function upload(item: Item, signal: AbortSignal) {
		if (signal.aborted) return;
		item.state = "uploading";
		item.reason = undefined;
		try {
			const form = new FormData();
			form.append("file", item.file);
			if (teamId) form.append("teamId", teamId);
			const res = await fetch(`${base}/files`, { method: "POST", body: form, signal });
			const data = (await res.json().catch(() => ({}))) as { fileId?: string; mimeType?: string; error?: string };
			if (!res.ok || !data.fileId) throw new Error(data.error ?? "It couldn't be uploaded.");
			// The server reads the real type, so a renamed file is caught here.
			if (!data.mimeType?.startsWith("image/")) throw new Error("It isn't an image.");
			item.fileId = data.fileId;
			item.state = "uploaded";
		} catch (err) {
			item.state = "failed";
			item.reason = err instanceof Error && !(err instanceof TypeError) ? err.message : "It couldn't be uploaded. Check your connection.";
		}
	}

	async function uploadAll(which: Item[]): Promise<boolean> {
		uploads = new AbortController();
		const { signal } = uploads;
		phase = "uploading";
		error = null;
		await inParallel(which, UPLOADS_AT_ONCE, (item) => upload(item, signal));
		if (signal.aborted) return false;
		phase = "choosing";
		return true;
	}

	async function start() {
		if (phase !== "choosing" || items.length === 0 || cannotAfford) return;
		if (!(await uploadAll(items.filter((item) => item.state !== "uploaded")))) return;
		if (failed > 0) {
			error = `${plural(failed)} couldn't be uploaded. Retry or remove ${failed === 1 ? "it" : "them"}, then continue. The others are kept.`;
			return;
		}
		phase = "starting";
		try {
			const res = await fetch(`${base}/synthesis-jobs`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ mode: "from_images", projectId, datasetId, fileIds: items.map((item) => item.fileId) }),
			});
			const data = (await res.json().catch(() => ({}))) as { jobId?: string; error?: string };
			if (!res.ok || !data.jobId) throw new Error(data.error ?? "Couldn't start reading the images. Try again.");
			batches = [...batches, data.jobId];
			close();
		} catch (err) {
			error = err instanceof Error && !(err instanceof TypeError) ? err.message : "Couldn't start reading the images. Check your connection and try again.";
			phase = "choosing";
		}
	}

	onMount(() => void load());
	onDestroy(() => {
		destroyed = true;
		reset();
	});
</script>

<svelte:window onbeforeunload={(event) => { if (items.length > 0) event.preventDefault(); }} />

<div class="space-y-3">
	{#each batches as jobId (jobId)}
		<ImageBatchStatus
			{orgId}
			{projectId}
			{datasetId}
			{jobId}
			{onadded}
			ondismiss={() => (batches = batches.filter((id) => id !== jobId))}
			onrestarted={(newJobId) => (batches = batches.map((id) => (id === jobId ? newJobId : id)))}
		/>
	{/each}
	{#if batchesError && !open}
		<p class="text-sm text-ink-muted" role="status">Couldn't check for images being added. <button type="button" class="link" onclick={load}>Retry</button></p>
	{/if}
	<div class="flex flex-wrap items-center gap-3">
		<button type="button" class="btn btn--secondary btn--sm" onclick={openDrawer}>Add document images</button>
		{@render children?.()}
	</div>
</div>

<GuideSlideOver
	{open}
	wide
	title="Add document images"
	subtitle="A model reads each receipt, invoice or form and fills in the fields. You check every record before a benchmark uses it."
	onclose={requestClose}
>
	{#if !limits}
		{#if batchesError}
			<div class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
				<p role="alert">Couldn't load what this needs to start.</p>
				<button type="button" class="btn btn--secondary btn--sm" onclick={load}>Retry</button>
			</div>
		{:else}
			<p role="status">Loading…</p>
		{/if}
	{:else if limits.blocked}
		<p class="notice notice--warning">{limits.blocked}</p>
	{:else}
		<div class="space-y-4">
			<FileDropZone
				label="Drop images here"
				button={items.length > 0 ? "Add more images" : "Choose images"}
				accept={IMAGE_TYPES.join(",")}
				hint="PNG, JPEG, WebP or GIF, up to {IMAGE_PREFILL_MAX} images. You can drop them here."
				multiple
				disabled={phase !== "choosing" || items.length >= IMAGE_PREFILL_MAX}
				onfiles={add}
			/>
			{#if leftOut.length > 0}
				<div class="notice notice--warning" role="status">
					<p class="font-medium">Some files were left out</p>
					{#each leftOut as reason}<p class="wrap-anywhere">{reason}</p>{/each}
				</div>
			{/if}
			{#if items.length > 0}
				<div>
					<h3 class="section-title">{plural(items.length)}</h3>
					<ul class="mt-2 divide-y divide-line rounded-lg border border-line text-sm">
						{#each items as item (item.key)}
							<li class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
								<img src={item.url} alt="" loading="lazy" class="h-10 w-10 shrink-0 rounded border border-line object-cover" />
								<div class="min-w-0 grow basis-32">
									<p class="truncate text-ink" title={item.file.name}>{item.file.name}</p>
									{#if item.state === "failed"}
										<p class="text-danger">Not uploaded: {item.reason}</p>
									{:else if item.state === "uploading"}
										<p class="text-ink-subtle">Uploading…</p>
									{:else if item.state === "uploaded"}
										<p class="text-ink-subtle">Uploaded</p>
									{/if}
								</div>
								<div class="ml-auto flex gap-1">
									{#if item.state === "failed"}
										<button type="button" class="btn btn--secondary btn--sm" aria-label="Retry {item.file.name}" disabled={phase !== "choosing"}
											onclick={() => void uploadAll([item])}>Retry</button>
									{/if}
									<button type="button" class="btn btn--ghost btn--sm" aria-label="Remove {item.file.name}" disabled={phase !== "choosing"} onclick={() => remove(item)}>Remove</button>
								</div>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
			<p>The images are sent to the model as they are. They aren't scanned for personal data.</p>
		</div>

		<div class="drawer-footer">
			{#if error}<p class="notice notice--danger" role="alert">{error}</p>{/if}
			{#if cannotAfford}
				<p class="notice notice--warning" role="status">
					This needs up to {credits.toLocaleString()} credits and you can spend {limits.allowance.available.toLocaleString()} right now{affordable > 0 ? `, enough for ${plural(affordable)}` : ""}. {affordable > 0 ? "Remove some images to go on. " : ""}<CreditAction {orgId} {projectId} needed={credits} newTab />
				</p>
			{:else if items.length > 0}
				<p>Up to {credits.toLocaleString()} credits, charged when the records are added · {limits.allowance.left.toLocaleString()} left</p>
			{/if}
			<div class="flex flex-wrap items-center justify-end gap-3">
				<p class="mr-auto" role="status">
					{phase === "uploading" ? `Uploading: ${uploaded} of ${items.length} done` : items.length === 0 ? "Choose an image." : ""}
				</p>
				<button type="button" class="btn btn--secondary" disabled={phase === "starting"} onclick={requestClose}>Cancel</button>
				<button type="button" class="btn btn--primary" aria-busy={phase !== "choosing"} disabled={phase !== "choosing" || items.length === 0 || cannotAfford} onclick={start}>
					{phase === "uploading" ? "Uploading…" : phase === "starting" ? "Starting…" : items.length > 0 ? `Read ${plural(items.length)}` : "Read images"}
				</button>
			</div>
		</div>
	{/if}
</GuideSlideOver>

<ConfirmDialog bind:open={askDiscard} title="Close without adding these images?" confirmLabel="Discard" tone="danger" onconfirm={close}>
	{plural(items.length)} {items.length === 1 ? "hasn't" : "haven't"} been read yet. You would have to choose {items.length === 1 ? "it" : "them"} again.
</ConfirmDialog>
