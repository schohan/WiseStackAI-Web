<script lang="ts">
	import FileDropZone from "../../ui/FileDropZone.svelte";

	export interface UploadedDoc {
		documentId: string;
		originalName: string;
		sizeBytes: number;
	}

	interface Props {
		orgId: string;
		documents: UploadedDoc[];
		ondocumentschange: (docs: UploadedDoc[]) => void;
		/** True while a file uploads. */
		busy?: boolean;
	}

	let { orgId, documents, ondocumentschange, busy = $bindable(false) }: Props = $props();

	/** Files that didn't upload stay listed until retried or dismissed. */
	let failed = $state<Array<{ file: File; reason: string }>>([]);
	let current = $state<string | null>(null);

	async function upload(files: File[]) {
		if (busy || files.length === 0) return;
		busy = true;
		for (const file of files) {
			current = file.name;
			failed = failed.filter((item) => item.file !== file);
			try {
				const form = new FormData();
				form.append("file", file);
				const res = await fetch(`/api/orgs/${orgId}/datasets/documents`, { method: "POST", body: form });
				const data = (await res.json().catch(() => ({}))) as Partial<UploadedDoc> & { error?: string };
				if (!res.ok || !data.documentId) throw new Error(data.error ?? "It couldn't be uploaded.");
				ondocumentschange([
					...documents,
					{ documentId: data.documentId, originalName: data.originalName ?? file.name, sizeBytes: data.sizeBytes ?? file.size },
				]);
			} catch (err) {
				failed = [...failed, { file, reason: err instanceof Error ? err.message : "It couldn't be uploaded." }];
			}
		}
		current = null;
		busy = false;
	}
</script>

<section class="space-y-3" aria-labelledby="source-documents-title">
	<h3 id="source-documents-title" class="section-title">Documents</h3>
	<FileDropZone
		label="Drop documents here"
		button={documents.length > 0 ? "Add more documents" : "Choose documents"}
		accept=".pdf,.txt,.md,.docx"
		hint={current ? `Uploading ${current}…` : "PDF, DOCX, TXT or MD. You can drop them here."}
		multiple
		disabled={busy}
		onfiles={(files) => void upload(files)}
	/>

	{#if documents.length > 0 || failed.length > 0}
		<ul class="divide-y divide-line rounded-lg border border-line text-sm">
			{#each documents as doc (doc.documentId)}
				<li class="flex items-center justify-between gap-3 px-3 py-2">
					<span class="min-w-0 truncate text-ink">{doc.originalName}</span>
					<button type="button" class="btn btn--ghost btn--sm" aria-label="Remove {doc.originalName}"
						onclick={() => ondocumentschange(documents.filter((item) => item.documentId !== doc.documentId))}>Remove</button>
				</li>
			{/each}
			{#each failed as item (item.file)}
				<li class="flex flex-wrap items-center justify-between gap-x-3 px-3 py-2">
					<div class="min-w-0">
						<p class="truncate text-ink">{item.file.name}</p>
						<p class="text-danger" role="alert">Not uploaded: {item.reason}</p>
					</div>
					<div class="flex gap-1">
						<button type="button" class="btn btn--secondary btn--sm" disabled={busy} onclick={() => upload([item.file])}>Retry</button>
						<button type="button" class="btn btn--ghost btn--sm" aria-label="Dismiss {item.file.name}"
							onclick={() => (failed = failed.filter((other) => other !== item))}>Dismiss</button>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</section>
