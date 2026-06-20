<script lang="ts">
	interface UploadedDoc {
		documentId: string;
		originalName: string;
		sizeBytes: number;
	}

	interface Props {
		orgId: string;
		teamId: string;
		documents: UploadedDoc[];
		ondocumentschange: (docs: UploadedDoc[]) => void;
	}

	let { orgId, teamId, documents, ondocumentschange }: Props = $props();

	let uploading = $state(false);
	let error = $state<string | null>(null);

	async function uploadFile(file: File) {
		uploading = true;
		error = null;
		try {
			const form = new FormData();
			form.append("file", file);
			if (teamId) form.append("teamId", teamId);
			const res = await fetch(`/api/orgs/${orgId}/datasets/documents`, {
				method: "POST",
				body: form,
			});
			const data = (await res.json()) as UploadedDoc & { error?: string };
			if (!res.ok) throw new Error(data.error ?? "Upload failed");
			ondocumentschange([
				...documents,
				{
					documentId: data.documentId,
					originalName: data.originalName,
					sizeBytes: data.sizeBytes,
				},
			]);
		} catch (err) {
			error = err instanceof Error ? err.message : "Upload failed";
		} finally {
			uploading = false;
		}
	}
</script>

<div class="card p-5 space-y-3">
	<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Source documents</h2>
	<p class="text-xs text-slate-500">Upload PDF, TXT, MD, or DOCX files to generate goldens from.</p>

	<label class="btn btn--secondary text-sm cursor-pointer inline-flex {uploading ? 'opacity-50' : ''}">
		{uploading ? "Uploading…" : "Add document"}
		<input
			type="file"
			accept=".pdf,.txt,.md,.docx"
			multiple
			class="hidden"
			disabled={uploading}
			onchange={async (e) => {
				const files = (e.currentTarget as HTMLInputElement).files;
				if (!files) return;
				for (const file of Array.from(files)) {
					await uploadFile(file);
				}
			}}
		/>
	</label>

	{#if documents.length > 0}
		<ul class="divide-y divide-slate-100 dark:divide-gray-800 border border-slate-200 dark:border-gray-700 rounded-lg">
			{#each documents as doc (doc.documentId)}
				<li class="flex items-center justify-between px-3 py-2 text-sm">
					<span class="truncate">{doc.originalName}</span>
					<button
						type="button"
						class="text-slate-400 hover:text-red-500 text-xs"
						onclick={() =>
							ondocumentschange(documents.filter((d) => d.documentId !== doc.documentId))}
					>
						Remove
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	{#if error}
		<p class="text-sm text-red-600">{error}</p>
	{/if}
</div>
