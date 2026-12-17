<script lang="ts">
	/** Attach several images or PDF pages to a comparison, within the system's count and size limits. */
	import type { AttachedFile } from "../datasets/CaseFileInput.svelte";
	import { attachmentLimitProblem, formatMegabytes, type AttachmentLimits } from "../../lib/quick-compare-rules";

	interface Props {
		orgId: string;
		teamId?: string | null;
		value: AttachedFile[];
		limits: AttachmentLimits;
		onchange: (files: AttachedFile[]) => void;
		hint?: string;
		disabled?: boolean;
	}

	let { orgId, teamId = null, value, limits, onchange, hint, disabled = false }: Props = $props();

	let uploading = $state(0);
	let error = $state<string | null>(null);
	const inputId = `attachments-${Math.random().toString(36).slice(2, 8)}`;

	const totalBytes = $derived(value.reduce((sum, file) => sum + (file.sizeBytes ?? 0), 0));
	const full = $derived(value.length >= limits.maxFiles);

	function fileUrl(file: AttachedFile) {
		return `/api/orgs/${orgId}/datasets/files/${file.fileId}`;
	}

	async function uploadOne(file: File): Promise<AttachedFile> {
		const form = new FormData();
		form.append("file", file);
		if (teamId) form.append("teamId", teamId);
		const res = await fetch(`/api/orgs/${orgId}/datasets/files`, { method: "POST", body: form });
		const data = (await res.json().catch(() => ({}))) as Partial<AttachedFile> & { error?: string };
		if (!res.ok || !data.fileId || !data.mimeType) throw new Error(`${file.name}: ${data.error ?? "upload failed"}`);
		return { fileId: data.fileId, name: data.name ?? file.name, mimeType: data.mimeType, sizeBytes: data.sizeBytes ?? file.size };
	}

	async function add(files: File[]) {
		error = null;
		if (files.length === 0) return;
		// Check the limits on the browser's sizes first, so nothing uploads that the run would refuse.
		const problem = attachmentLimitProblem([...value, ...files.map((file) => ({ sizeBytes: file.size }))], limits);
		if (problem) {
			error = problem;
			return;
		}
		uploading = files.length;
		const results = await Promise.allSettled(files.map(uploadOne));
		uploading = 0;
		const added = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
		const failed = results.flatMap((result) => (result.status === "rejected" ? [String(result.reason?.message ?? result.reason)] : []));
		if (failed.length > 0) error = failed.join(" ");
		if (added.length > 0) onchange([...value, ...added]);
	}

	function remove(fileId: string) {
		error = null;
		onchange(value.filter((file) => file.fileId !== fileId));
	}
</script>

<div class="space-y-2">
	<p class="form-label" id="{inputId}-label">Attachments <span class="font-normal text-slate-500 dark:text-slate-400">(optional)</span></p>
	<p class="text-xs text-slate-500 dark:text-slate-400" id="{inputId}-hint">
		{hint ?? "Images or PDF pages. Every model gets the files themselves; there is no OCR step."}
		Up to {limits.maxFiles} files, {formatMegabytes(limits.maxTotalBytes)} in all.
	</p>
	{#if value.length > 0}
		<ul class="grid gap-2 sm:grid-cols-2" aria-label="Attached files">
			{#each value as file (file.fileId)}
				<li class="flex items-center gap-3 rounded-lg border border-slate-200 p-2 dark:border-gray-700">
					{#if file.mimeType.startsWith("image/")}
						<img src={fileUrl(file)} alt="" class="h-12 w-12 shrink-0 rounded object-cover" />
					{:else}
						<a href={fileUrl(file)} target="_blank" rel="noopener" class="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-slate-100 text-xs font-medium text-slate-600 dark:bg-gray-800 dark:text-slate-300">PDF</a>
					{/if}
					<div class="min-w-0 flex-1">
						<p class="truncate text-sm text-slate-900 dark:text-white">{file.name}</p>
						{#if file.sizeBytes}<p class="text-xs text-slate-500 dark:text-slate-400">{formatMegabytes(file.sizeBytes)}</p>{/if}
					</div>
					<button type="button" class="text-xs font-medium text-primary hover:underline" {disabled} onclick={() => remove(file.fileId)} aria-label="Remove {file.name}">
						Remove
					</button>
				</li>
			{/each}
		</ul>
		<p class="text-xs text-slate-500 dark:text-slate-400">{value.length} of {limits.maxFiles} files · {formatMegabytes(totalBytes)} of {formatMegabytes(limits.maxTotalBytes)}</p>
	{/if}
	{#if !full}
		<label class="btn btn--secondary inline-flex cursor-pointer text-sm {disabled || uploading ? 'pointer-events-none opacity-60' : ''}">
			{uploading ? `Uploading ${uploading} ${uploading === 1 ? "file" : "files"}…` : value.length > 0 ? "Add more files" : "Attach files"}
			<input
				id={inputId}
				type="file"
				multiple
				class="sr-only"
				accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
				aria-labelledby="{inputId}-label"
				aria-describedby="{inputId}-hint"
				disabled={disabled || uploading > 0}
				onchange={(event) => {
					const files = [...(event.currentTarget.files ?? [])];
					event.currentTarget.value = "";
					void add(files);
				}}
			/>
		</label>
	{/if}
	{#if error}<p role="alert" class="text-sm text-danger">{error}</p>{/if}
</div>
