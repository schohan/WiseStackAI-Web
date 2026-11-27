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
			{ kind: "text", label: "Mode", value: String(cp.mode ?? "") },
			{ kind: "text", label: "Provider", value: String(cp.provider ?? "") },
			{ kind: "text", label: "Model", value: String(cp.modelsLabel ?? "Model was not recorded") },
			{ kind: "number", label: "Progress", value: Number(cp.progress ?? 0) },
			{ kind: "number", label: "Draft samples", value: Number(cp.draftSampleCount ?? 0) },
			{ kind: "number", label: "Credits estimated", value: Number(cp.creditsEstimated ?? 0) },
			{ kind: "number", label: "Credits charged", value: Number(cp.creditsCharged ?? 0) },
		);

		if (cp.executionJobId) {
			fields.push({ kind: "text", label: "Execution job", value: String(cp.executionJobId), mono: true });
		}
		if (cp.datasetName) fields.push({ kind: "text", label: "Dataset", value: String(cp.datasetName) });
		if (cp.errorMessage) fields.push({ kind: "text", label: "Error", value: String(cp.errorMessage) });

		fields.push(
			{ kind: "text", label: "Created", value: fmtTime(cp.createdAt) },
			{ kind: "text", label: "Completed", value: fmtTime(cp.completedAt) },
		);

		if (hasPayload(cp.options)) fields.push(jsonLink("Options", "View options", cp.options));
		if (hasPayload(cp.contexts)) fields.push(jsonLink("Contexts", "View contexts", cp.contexts));
		if (hasPayload(cp.documentIds)) fields.push(jsonLink("Documents", "View document IDs", cp.documentIds));
		if (hasPayload(cp.draftSamplesPreview)) {
			fields.push(
				jsonLink(
					"Draft samples preview",
					`View ${cp.draftSamplesTotal ?? "draft"} samples (first 5)`,
					cp.draftSamplesPreview,
				),
			);
		}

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
			fields.push({ kind: "text", label: "Error", value: String(ep.error) });
		}
		if (hasPayload(ep.status)) fields.push(jsonLink("Backend status", "View backend status", ep.status));
		if (hasPayload(ep.detail)) fields.push(jsonLink("Job detail", "View job detail", ep.detail));
		if (hasPayload(ep.results)) fields.push(jsonLink("Results", "View results", ep.results));

		return fields;
	});
</script>

{#if cp}
	<DetailFieldTable title="Control plane" fields={controlFields} />
{/if}

{#if executionFields.length > 0}
	<DetailFieldTable title="Execution plane" fields={executionFields} />
{/if}

{#if !cp && !ep}
	<DetailFieldTable title="Detail" fields={[jsonLink("Raw payload", "View raw JSON", data)]} />
{/if}
