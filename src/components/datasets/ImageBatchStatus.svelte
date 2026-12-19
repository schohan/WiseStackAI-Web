<script lang="ts">
	/** One batch of document images on its dataset's page: progress, what went wrong, or what was added. */
	import { onDestroy, onMount } from "svelte";
	import { couldNotBeRead } from "./image-batch";

	interface Props {
		orgId: string;
		projectId: string;
		datasetId: string;
		jobId: string;
		onadded: (reviewCaseId?: string) => void;
		ondismiss: () => void;
		/** A failed batch was started again, as this job. */
		onrestarted: (jobId: string) => void;
	}

	let { orgId, projectId, datasetId, jobId, onadded, ondismiss, onrestarted }: Props = $props();

	interface Batch {
		status: string;
		progress: number;
		errorMessage?: string;
		resultVersion?: number;
		creditsCharged: number;
		modelLabel?: string;
		fileIds?: string[];
		/** Read, but not added to the dataset. */
		needsSave?: boolean;
		draftSamples: Array<{ id: string; reviewed?: boolean; metadata?: unknown }>;
	}

	const POLL_MS = 2000;
	const url = $derived(`/api/orgs/${orgId}/datasets/synthesis-jobs`);

	let batch = $state<Batch | null>(null);
	/** Checks that failed in a row; checking goes on regardless. */
	let missed = $state(0);
	let gone = $state(false);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let destroyed = false;

	const count = $derived(batch?.fileIds?.length ?? 0);
	const images = $derived(count === 1 ? "1 image" : `${count} images`);
	const added = $derived(batch?.draftSamples.length ?? 0);
	const unread = $derived(batch?.draftSamples.filter(couldNotBeRead).length ?? 0);
	const running = $derived(!!batch && ["queued", "parsing", "generating"].includes(batch.status));
	const sampleOnly = $derived(batch?.modelLabel?.startsWith("Mock runner") ?? false);

	async function check() {
		clearTimeout(timer);
		try {
			const res = await fetch(`${url}/${jobId}`);
			if (destroyed) return;
			if (res.status === 404) {
				gone = true;
				return;
			}
			if (!res.ok) throw new Error();
			batch = (await res.json()) as Batch;
			missed = 0;
			if (["committed", "failed", "cancelled"].includes(batch.status) || batch.needsSave) return;
		} catch {
			missed += 1;
		}
		if (!destroyed) timer = setTimeout(() => void check(), POLL_MS * Math.min(missed + 1, 5));
	}

	/** Runs one request with the buttons off, and shows why it failed. */
	async function act(request: () => Promise<Response>, fallback: string): Promise<Record<string, unknown> | null> {
		if (busy) return null;
		busy = true;
		error = null;
		try {
			const res = await request();
			const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
			if (res.ok) return data;
			error = typeof data.error === "string" ? data.error : fallback;
		} catch {
			error = fallback;
		} finally {
			busy = false;
		}
		// The batch may have moved on, which is often why the request was refused.
		void check();
		return null;
	}

	const post = (path: string, body: unknown) =>
		fetch(`${url}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

	async function discard() {
		if (await act(() => fetch(`${url}/${jobId}`, { method: "DELETE" }), "Couldn't stop this. Try again.")) ondismiss();
	}

	async function saveAgain() {
		if (await act(() => post(`/${jobId}/commit`, {}), "Couldn't add the records. Try again.")) void check();
	}

	async function readAgain() {
		const started = await act(
			() => post("", { mode: "from_images", projectId, datasetId, fileIds: batch?.fileIds ?? [] }),
			"Couldn't start again. Try again.",
		);
		if (typeof started?.jobId !== "string") return;
		// The failed batch is replaced, so it doesn't come back when the page loads again.
		await fetch(`${url}/${jobId}`, { method: "DELETE" }).catch(() => undefined);
		onrestarted(started.jobId);
	}

	onMount(() => void check());
	onDestroy(() => {
		destroyed = true;
		clearTimeout(timer);
	});
</script>

{#if batch && batch.status !== "cancelled" && !gone}
	{#if batch.status === "committed"}
		<section class="notice notice--success" aria-label="Document images">
			<div role="status">
				<p class="font-medium">{added === 1 ? "1 record" : `${added} records`} added in v{batch.resultVersion}.</p>
				{#if unread > 0}
					<p>{unread === 1 ? "1 image couldn't be read and wasn't charged. Fill in its fields yourself." : `${unread} images couldn't be read and weren't charged. Fill in their fields yourself.`}</p>
				{/if}
				{#if sampleOnly}<p>The values are samples: no model was called.</p>{/if}
				<p>Check each record before a benchmark uses it. {batch.creditsCharged.toLocaleString()} credits used.</p>
			</div>
			<div class="mt-3 flex flex-wrap gap-2">
				<button type="button" class="btn btn--primary btn--sm" onclick={() => onadded(batch?.draftSamples[0]?.id ?? "next")}>Review {added === 1 ? "it" : "them"}</button>
				<button type="button" class="btn btn--secondary btn--sm" onclick={() => onadded()}>Show the new version</button>
			</div>
		</section>
	{:else if batch.status === "failed"}
		<section class="notice notice--danger" aria-label="Document images">
			<div role="alert">
				<p class="font-medium">The {count === 1 ? "image" : images} couldn't be read. Nothing was added or charged.</p>
				{#if batch.errorMessage}<p class="wrap-anywhere">{batch.errorMessage}</p>{/if}
				{#if error}<p class="mt-1">{error}</p>{/if}
			</div>
			<div class="mt-3 flex flex-wrap gap-2">
				<button type="button" class="btn btn--secondary btn--sm" disabled={busy} onclick={readAgain}>Try again</button>
				<button type="button" class="btn btn--ghost btn--sm" disabled={busy} onclick={discard}>Dismiss</button>
			</div>
		</section>
	{:else if batch.needsSave}
		<section class="notice notice--warning" aria-label="Document images">
			<div role="alert">
				<p class="font-medium">The {count === 1 ? "image was" : `${images} were`} read, but the records haven't been added. Nothing was charged.</p>
				{#if error ?? batch.errorMessage}<p class="wrap-anywhere">{error ?? batch.errorMessage}</p>{/if}
			</div>
			<div class="mt-3 flex flex-wrap gap-2">
				<button type="button" class="btn btn--primary btn--sm" aria-busy={busy} disabled={busy} onclick={saveAgain}>{busy ? "Adding…" : "Add the records"}</button>
				<button type="button" class="btn btn--ghost btn--sm" disabled={busy} onclick={discard}>Discard</button>
			</div>
		</section>
	{:else}
		<section class="panel space-y-3" aria-label="Document images">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<h3 class="section-title" role="status">
					{batch.status === "queued" ? `Waiting to read ${images}` : running ? `Reading ${images}` : "Adding the records"}
				</h3>
				{#if running}<button type="button" class="btn btn--ghost btn--sm" disabled={busy} onclick={discard}>Cancel</button>{/if}
			</div>
			<div class="meter" role="progressbar" aria-label="Images read" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(batch.progress * 100)}>
				<div class="meter-fill" style="width: {Math.round(batch.progress * 100)}%"></div>
			</div>
			<p class="text-sm text-ink-muted">You can leave this page. The records are added when reading ends.</p>
			{#if missed > 1}<p class="text-sm text-ink-muted" role="status">Couldn't check the progress. Still trying.</p>{/if}
			{#if error}<p class="text-sm text-danger" role="alert">{error}</p>{/if}
		</section>
	{/if}
{/if}
