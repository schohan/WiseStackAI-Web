<script lang="ts">
	import DetailFieldTable, { type DetailField } from "./DetailFieldTable.svelte";
	import { scenarioLabel } from "../../../lib/find/scenario-label";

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

	function fmtProgress(progress: unknown): string | null {
		const p = asRecord(progress);
		if (!p) return null;
		const completed = p.completed;
		const total = p.total;
		if (typeof completed === "number" && typeof total === "number" && total > 0) {
			return `${completed}/${total} (${Math.round((completed / total) * 100)}%)`;
		}
		if (typeof p.percent === "number") {
			return `${Math.round(p.percent * 100)}%`;
		}
		return null;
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
			{ kind: "text", label: "Run ID", value: String(cp._id ?? ""), mono: true },
			{ kind: "text", label: "Name", value: String(cp.name ?? "") },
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

		if (cp.projectId) {
			fields.push({
				kind: "href",
				label: "Project",
				text: String(cp.projectId),
				href: `/app/projects/${cp.projectId}`,
			});
		}

		if (cp.definitionId) {
			fields.push({ kind: "text", label: "Definition", value: String(cp.definitionId), mono: true });
		}

		fields.push({ kind: "number", label: "Models", value: Number(cp.modelCount ?? 0) });
		if (cp.modelsLabel) {
			fields.push({ kind: "text", label: "Model", value: String(cp.modelsLabel) });
		}

		const progress = fmtProgress(cp.progress);
		if (progress) fields.push({ kind: "text", label: "Progress", value: progress });

		if (cp.runTrigger) fields.push({ kind: "text", label: "Trigger", value: String(cp.runTrigger) });
		if (cp.scenarioId) fields.push({ kind: "text", label: "Scenario", value: scenarioLabel(String(cp.scenarioId)) });
		if (cp.errorMessage) fields.push({ kind: "text", label: "Customer message", value: String(cp.errorMessage) });
		if (cp.failureCode) fields.push({ kind: "text", label: "Failure code", value: String(cp.failureCode), mono: true });
		if (cp.status === "failed") {
			fields.push({
				kind: "text",
				label: "Failure detail",
				value: cp.failureDetail ? String(cp.failureDetail) : "Original detail was not retained.",
			});
		}
		if (cp.failureSource) fields.push({ kind: "text", label: "Failure source", value: String(cp.failureSource) });
		if (cp.creditsCharged != null) {
			fields.push({ kind: "number", label: "Credits charged", value: Number(cp.creditsCharged) });
		}
		if (cp.creditsRefunded != null) {
			fields.push({ kind: "number", label: "Credits refunded", value: Number(cp.creditsRefunded) });
		}

		fields.push(
			{ kind: "text", label: "Started", value: fmtTime(cp.startedAt) },
			{ kind: "text", label: "Completed", value: fmtTime(cp.completedAt) },
			{ kind: "text", label: "Created", value: fmtTime(cp.createdAt) },
		);

		if (hasPayload(cp.config)) fields.push(jsonLink("Config", "View config", cp.config));
		if (hasPayload(cp.summary)) fields.push(jsonLink("Summary", "View summary", cp.summary));

		return fields;
	});

	const executionFields = $derived.by((): DetailField[] => {
		if (!ep) return [];
		const fields: DetailField[] = [];

		if (ep.availability === "missing") {
			fields.push({
				kind: "text",
				label: "Record",
				value: String(ep.message ?? "Execution job record is no longer available."),
			});
		} else if (ep.error) {
			fields.push({ kind: "text", label: "Error", value: String(ep.error) });
		}

		const status = ep.status;
		if (hasPayload(status)) {
			fields.push(jsonLink("Backend status", "View backend status", status));
		}

		if (hasPayload(ep.detail)) fields.push(jsonLink("Job detail", "View job detail", ep.detail));
		if (hasPayload(ep.trace)) fields.push(jsonLink("Trace", "View trace", ep.trace));
		if (hasPayload(ep.results)) fields.push(jsonLink("Results", "View results", ep.results));

		return fields;
	});
</script>

{#if cp}
	<DetailFieldTable title="Control plane" fields={controlFields} />
{/if}

{#if executionFields.length > 0}
	<DetailFieldTable title="Execution plane" fields={executionFields} />
{:else if ep?.error}
	<DetailFieldTable title="Execution plane" fields={executionFields} />
{/if}

{#if !cp && !ep}
	<DetailFieldTable title="Detail" fields={[jsonLink("Raw payload", "View raw JSON", data)]} />
{/if}
