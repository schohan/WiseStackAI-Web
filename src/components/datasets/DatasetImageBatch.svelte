<script lang="ts">
	/**
	 * Adds document images to a field extraction dataset. A vision model pre-fills each case's
	 * fields; the records arrive unreviewed, to be checked on the review screen.
	 */
	interface Props {
		orgId: string;
		datasetId: string;
		teamId?: string | null;
		/** Called once the new cases are in the dataset. */
		onadded: (count: number) => void;
	}

	let { orgId, datasetId, teamId = null, onadded }: Props = $props();

	const MAX_IMAGES = 50;
	const inputId = `image-batch-${Math.random().toString(36).slice(2, 8)}`;

	let open = $state(false);
	let files = $state<File[]>([]);
	let status = $state<string | null>(null);
	let busy = $state(false);
	let error = $state<string | null>(null);

	function choose(event: Event) {
		error = null;
		const picked = Array.from((event.currentTarget as HTMLInputElement).files ?? []);
		if (picked.length > MAX_IMAGES) error = `Choose at most ${MAX_IMAGES} images; the first ${MAX_IMAGES} are kept.`;
		files = picked.slice(0, MAX_IMAGES);
	}

	async function json<T>(res: Response, fallback: string): Promise<T> {
		const data = (await res.json().catch(() => ({}))) as T & { error?: string };
		if (!res.ok) throw new Error(data.error ?? fallback);
		return data;
	}

	async function uploadAll(): Promise<string[]> {
		const ids: string[] = [];
		for (const [index, file] of files.entries()) {
			status = `Uploading ${index + 1} of ${files.length}…`;
			const form = new FormData();
			form.append("file", file);
			if (teamId) form.append("teamId", teamId);
			const data = await json<{ fileId: string; mimeType: string }>(
				await fetch(`/api/orgs/${orgId}/datasets/files`, { method: "POST", body: form }),
				`Could not upload ${file.name}`,
			);
			if (!data.mimeType.startsWith("image/")) throw new Error(`${file.name} is not an image`);
			ids.push(data.fileId);
		}
		return ids;
	}

	async function waitForDrafts(jobId: string): Promise<unknown[]> {
		for (;;) {
			const job = await json<{ status: string; progress: number; draftSamples: unknown[]; errorMessage?: string }>(
				await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs/${jobId}`),
				"Could not check the pre-fill",
			);
			if (job.status === "ready_for_review") return job.draftSamples;
			if (job.status === "failed" || job.status === "cancelled") throw new Error(job.errorMessage || "The pre-fill did not finish");
			status = `Reading images… ${Math.round((job.progress ?? 0) * 100)}%`;
			await new Promise((resolve) => setTimeout(resolve, 1500));
		}
	}

	async function start() {
		if (files.length === 0 || busy) return;
		busy = true;
		error = null;
		try {
			const fileIds = await uploadAll();
			status = "Reading images…";
			const job = await json<{ jobId: string }>(
				await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs`, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ mode: "from_images", datasetId, fileIds }),
				}),
				"Could not start the pre-fill",
			);
			const drafts = await waitForDrafts(job.jobId);
			status = "Adding cases…";
			await json(
				await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs/${job.jobId}/commit`, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ samples: drafts }),
				}),
				"Could not add the cases",
			);
			const count = drafts.length;
			files = [];
			open = false;
			status = null;
			onadded(count);
		} catch (err) {
			error = err instanceof Error ? err.message : "Something went wrong";
			status = null;
		} finally {
			busy = false;
		}
	}
</script>

{#if !open}
	<button type="button" class="btn btn--secondary text-sm" onclick={() => (open = true)}>Add document images</button>
{:else}
	<section class="card w-full space-y-3 p-4" aria-labelledby="{inputId}-title">
		<h2 id="{inputId}-title" class="font-semibold text-slate-900 dark:text-white">Add document images</h2>
		<p class="text-sm text-slate-600 dark:text-slate-300">
			Up to {MAX_IMAGES} receipts, invoices or forms. A model reads each image and fills in the fields as a first draft; you then check
			each record before benchmarking.
		</p>
		<div>
			<label class="form-label" for={inputId}>Images (PNG, JPEG, WebP or GIF)</label>
			<input id={inputId} type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" class="mt-1 block text-sm" disabled={busy} onchange={choose} />
			{#if files.length > 0}
				<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{files.length} {files.length === 1 ? "image" : "images"} chosen</p>
			{/if}
		</div>
		{#if status}<p role="status" class="text-sm text-slate-700 dark:text-slate-200">{status}</p>{/if}
		{#if error}<p role="alert" class="text-sm text-danger">{error}</p>{/if}
		<div class="flex gap-2">
			<button aria-busy={busy} type="button" class="btn btn--primary text-sm" disabled={busy || files.length === 0} onclick={start}>
				{busy ? "Working…" : "Pre-fill and add"}
			</button>
			<button type="button" class="btn btn--ghost text-sm" disabled={busy} onclick={() => ((open = false), (files = []), (error = null))}>Cancel</button>
		</div>
	</section>
{/if}
