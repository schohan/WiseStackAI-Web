<script module lang="ts">
	/** Attach one image or PDF page to a test case or a Quick Compare. */
	export interface AttachedFile {
		fileId: string;
		name: string;
		mimeType: string;
		sizeBytes?: number;
	}
</script>

<script lang="ts">
	interface Props {
		orgId: string;
		teamId?: string | null;
		value: AttachedFile | null;
		onchange: (file: AttachedFile | null) => void;
		label?: string;
		hint?: string;
		disabled?: boolean;
	}

	let {
		orgId,
		teamId = null,
		value,
		onchange,
		label = "Attach an image or PDF page",
		hint = "Models that read images get the file itself. There is no OCR step.",
		disabled = false,
	}: Props = $props();

	let uploading = $state(false);
	let error = $state<string | null>(null);
	const inputId = `case-file-${Math.random().toString(36).slice(2, 8)}`;

	const previewUrl = $derived(value ? `/api/orgs/${orgId}/datasets/files/${value.fileId}` : null);

	async function upload(file: File) {
		error = null;
		uploading = true;
		try {
			const form = new FormData();
			form.append("file", file);
			if (teamId) form.append("teamId", teamId);
			const res = await fetch(`/api/orgs/${orgId}/datasets/files`, { method: "POST", body: form });
			const data = (await res.json().catch(() => ({}))) as Partial<AttachedFile> & { error?: string };
			if (!res.ok || !data.fileId || !data.mimeType) throw new Error(data.error ?? "Upload failed");
			onchange({ fileId: data.fileId, name: data.name ?? file.name, mimeType: data.mimeType, sizeBytes: data.sizeBytes ?? file.size });
		} catch (err) {
			error = err instanceof Error ? err.message : "Upload failed";
		} finally {
			uploading = false;
		}
	}
</script>

<div class="space-y-2">
	<p class="form-label" id="{inputId}-label">{label}</p>
	<p class="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
	{#if value && previewUrl}
		<div class="flex items-start gap-3 rounded-lg border border-slate-200 p-2 dark:border-gray-700">
			{#if value.mimeType.startsWith("image/")}
				<img src={previewUrl} alt="Attached: {value.name}" class="h-20 w-20 rounded object-cover" />
			{:else}
				<a href={previewUrl} target="_blank" rel="noopener" class="flex h-20 w-20 items-center justify-center rounded bg-slate-100 text-xs font-medium text-slate-600 dark:bg-gray-800 dark:text-slate-300">PDF</a>
			{/if}
			<div class="min-w-0 flex-1">
				<p class="truncate text-sm text-slate-900 dark:text-white">{value.name}</p>
				<button type="button" class="mt-1 text-xs font-medium text-primary hover:underline" {disabled} onclick={() => onchange(null)}>
					Remove
				</button>
			</div>
		</div>
	{:else}
		<label class="btn btn--secondary inline-flex cursor-pointer text-sm {disabled || uploading ? 'pointer-events-none opacity-60' : ''}">
			{uploading ? "Uploading…" : "Choose file"}
			<input
				id={inputId}
				type="file"
				class="sr-only"
				accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
				aria-labelledby="{inputId}-label"
				disabled={disabled || uploading}
				onchange={(event) => {
					const file = event.currentTarget.files?.[0];
					event.currentTarget.value = "";
					if (file) void upload(file);
				}}
			/>
		</label>
	{/if}
	{#if error}<p role="alert" class="text-sm text-danger">{error}</p>{/if}
</div>
