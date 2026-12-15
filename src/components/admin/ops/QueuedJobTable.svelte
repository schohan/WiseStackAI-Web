<script lang="ts">
	import DetailFieldTable, { type DetailField } from "./DetailFieldTable.svelte";

	/** The worker's job for a run, as the ops detail endpoints return it under `job`. */
	interface Props {
		job: unknown;
		onOpenJson: (title: string, data: unknown) => void;
	}

	let { job, onOpenJson }: Props = $props();

	function fmtTime(value: unknown): string | null {
		return typeof value === "string" && value ? new Date(value).toLocaleString() : null;
	}

	const fields = $derived.by((): DetailField[] => {
		const j = job && typeof job === "object" ? (job as Record<string, unknown>) : null;
		if (!j) {
			return [{ kind: "text", label: "Record", value: "No worker job. Finished jobs are kept for 7 days." }];
		}
		const list: DetailField[] = [
			{ kind: "text", label: "Job ID", value: String(j.jobId ?? ""), mono: true },
			{ kind: "text", label: "Type", value: String(j.type ?? ""), mono: true },
			{ kind: "badge", label: "Status", value: String(j.status ?? "unknown") },
			{ kind: "text", label: "Attempts", value: `${j.attempts ?? 0} of ${j.maxAttempts ?? "?"}` },
		];
		if (j.leaseOwner) list.push({ kind: "text", label: "Worker", value: String(j.leaseOwner), mono: true });
		if (j.leaseExpiresAt) list.push({ kind: "text", label: "Lease expires", value: fmtTime(j.leaseExpiresAt) });
		if (j.cancelRequested) list.push({ kind: "text", label: "Cancel", value: "Requested" });
		if (j.lastError) list.push({ kind: "text", label: "Last error", value: String(j.lastError) });
		list.push(
			{ kind: "text", label: "Queued", value: fmtTime(j.createdAt) },
			{ kind: "text", label: "Started", value: fmtTime(j.startedAt) },
			{ kind: "text", label: "Finished", value: fmtTime(j.finishedAt) },
		);
		if (j.payload) {
			list.push({ kind: "link", label: "Payload", text: "View payload", onclick: () => onOpenJson("Job payload", j.payload) });
		}
		return list;
	});
</script>

<DetailFieldTable title="Worker job" {fields} />
