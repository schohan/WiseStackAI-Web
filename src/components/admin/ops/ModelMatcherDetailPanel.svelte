<script lang="ts">
	import DetailFieldTable, { type DetailField } from "./DetailFieldTable.svelte";

	interface Props {
		data: Record<string, unknown>;
		onOpenJson: (title: string, data: unknown) => void;
	}

	let { data, onOpenJson }: Props = $props();

	function asRecord(value: unknown): Record<string, unknown> | null {
		return value && typeof value === "object" && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: null;
	}

	function fmtTime(value: unknown): string | null {
		if (typeof value !== "string" || !value) return null;
		return new Date(value).toLocaleString();
	}

	function jsonLink(label: string, text: string, payload: unknown): DetailField {
		return {
			kind: "link",
			label,
			text,
			onclick: () => onOpenJson(label, payload),
		};
	}

	function hasPayload(value: unknown): boolean {
		return value != null && (typeof value !== "object" || Object.keys(value as object).length > 0);
	}

	const cp = $derived(asRecord(data.controlPlane));
	const ep = $derived(asRecord(data.executionPlane));

	const controlFields = $derived.by((): DetailField[] => {
		if (!cp) return [];
		const fields: DetailField[] = [
			{ kind: "text", label: "Job ID", value: String(cp._id ?? ""), mono: true },
			{ kind: "badge", label: "Status", value: String(cp.status ?? "unknown") },
		];

		if (cp.organizationId) {
			fields.push({
				kind: "href",
				label: "Tenant",
				text: String(cp.organizationName ?? cp.organizationId),
				href: `/app/admin/tenants/${cp.organizationId}`,
			});
		}

		fields.push(
			{ kind: "text", label: "Category", value: String(cp.categoryId ?? "") },
			{ kind: "number", label: "Models", value: Number(cp.modelCount ?? 0) },
			{ kind: "text", label: "Model", value: String(cp.modelsLabel ?? "Model was not recorded") },
			{
				kind: "text",
				label: "Progress",
				value:
					typeof cp.progress === "number" ? `${Math.round(cp.progress * 100)}%` : "—",
			},
			{ kind: "number", label: "Credits estimated", value: Number(cp.creditsEstimated ?? 0) },
			{ kind: "number", label: "Credits charged", value: Number(cp.creditsCharged ?? 0) },
		);

		if (cp.presetId) {
			fields.push({
				kind: "href",
				label: "Workspace",
				text: String(cp.presetId).slice(0, 8) + "…",
				href: `/app/workspaces/${cp.presetId}`,
			});
		}
		if (cp.executionJobId) {
			fields.push({ kind: "text", label: "Execution job", value: String(cp.executionJobId), mono: true });
		}
		if (cp.winnerInferenceId) {
			fields.push({ kind: "text", label: "Winner inference", value: String(cp.winnerInferenceId), mono: true });
		}
		if (cp.winnerModelId) {
			fields.push({ kind: "text", label: "Winner model", value: String(cp.winnerModelId), mono: true });
		}
		if (cp.errorMessage) fields.push({ kind: "text", label: "Error", value: String(cp.errorMessage) });

		fields.push(
			{ kind: "text", label: "Created", value: fmtTime(cp.createdAt) },
			{ kind: "text", label: "Completed", value: fmtTime(cp.completedAt) },
		);

		if (typeof cp.prompt === "string" && cp.prompt) {
			fields.push({ kind: "text", label: "Prompt", value: cp.prompt });
		}
		if (typeof cp.context === "string" && cp.context) {
			fields.push({ kind: "text", label: "Context", value: cp.context });
		}
		if (hasPayload(cp.models)) fields.push(jsonLink("Models", "View snapshot", cp.models));
		if (hasPayload(cp.outputs)) fields.push(jsonLink("Outputs", "View outputs", cp.outputs));

		return fields;
	});

	const executionFields = $derived.by((): DetailField[] => {
		if (!ep) return [];
		const fields: DetailField[] = [];
		if (ep.executionJobId) {
			fields.push({ kind: "text", label: "Execution job", value: String(ep.executionJobId), mono: true });
		}
		if (ep.availability === "missing") {
			fields.push({
				kind: "text",
				label: "Record",
				value: String(ep.message ?? "Execution job record is no longer available."),
			});
		} else if (ep.error) {
			fields.push({ kind: "text", label: "Backend error", value: String(ep.error) });
		}
		if (hasPayload(ep.status)) fields.push(jsonLink("Status", "View status", ep.status));
		if (hasPayload(ep.detail)) fields.push(jsonLink("Detail", "View job detail", ep.detail));
		if (hasPayload(ep.results)) fields.push(jsonLink("Results", "View results", ep.results));
		return fields;
	});
</script>

<div class="space-y-4">
	{#if controlFields.length > 0}
		<section>
			<h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Control plane</h3>
			<DetailFieldTable fields={controlFields} />
		</section>
	{/if}
	{#if executionFields.length > 0}
		<section>
			<h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Execution plane</h3>
			<DetailFieldTable fields={executionFields} />
		</section>
	{/if}
</div>
