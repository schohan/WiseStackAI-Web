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

	function fmtPct(value: unknown): string {
		const n = Number(value ?? 0);
		return `${Math.round(n * 100)}%`;
	}

	function jsonLink(label: string, text: string, payload: unknown): DetailField {
		return {
			kind: "link",
			label,
			text,
			onclick: () => onOpenJson(label, payload),
		};
	}

	const cp = $derived(asRecord(data.controlPlane));
	const stats = $derived(asRecord(cp?.stats));

	const controlFields = $derived.by((): DetailField[] => {
		if (!cp) return [];
		const fields: DetailField[] = [
			{ kind: "text", label: "Job ID", value: String(cp._id ?? ""), mono: true },
			{ kind: "badge", label: "Status", value: String(cp.status ?? "unknown") },
			{ kind: "text", label: "Trigger", value: String(cp.trigger ?? "") },
			{ kind: "text", label: "Sources", value: Array.isArray(cp.sources) ? cp.sources.join(", ") : "" },
			{ kind: "text", label: "Progress", value: fmtPct(cp.progress) },
		];

		if (cp.currentStep) {
			fields.push({ kind: "text", label: "Current step", value: String(cp.currentStep) });
		}
		if (cp.errorMessage) {
			fields.push({ kind: "text", label: "Error", value: String(cp.errorMessage) });
		}

		fields.push(
			{ kind: "text", label: "Created", value: fmtTime(cp.createdAt) },
			{ kind: "text", label: "Started", value: fmtTime(cp.startedAt) },
			{ kind: "text", label: "Completed", value: fmtTime(cp.completedAt) },
		);

		if (stats) {
			fields.push(
				{ kind: "number", label: "Fetched from source", value: Number(stats.totalFetched ?? 0) },
				{ kind: "number", label: "Providers created", value: Number(stats.providersCreated ?? 0) },
				{ kind: "number", label: "Providers updated", value: Number(stats.providersUpdated ?? 0) },
				{ kind: "number", label: "Models created", value: Number(stats.modelsCreated ?? 0) },
				{ kind: "number", label: "Models updated", value: Number(stats.modelsUpdated ?? 0) },
				{ kind: "number", label: "Models skipped", value: Number(stats.modelsSkipped ?? 0) },
				{ kind: "number", label: "Endpoints fetched", value: Number(stats.endpointsFetched ?? 0) },
				{ kind: "number", label: "Endpoint errors", value: Number(stats.endpointsErrors ?? 0) },
				{
					kind: "number",
					label: "AA models matched",
					value: Number(stats.artificialAnalysisMatched ?? 0),
				},
			);
			if (Array.isArray(stats.errors) && stats.errors.length > 0) {
				fields.push(
					jsonLink("Ingest errors", `View ${stats.errors.length} error(s)`, stats.errors),
				);
			}
		}

		if (cp.stats) {
			fields.push(jsonLink("Full stats", "View stats JSON", cp.stats));
		}

		return fields;
	});
</script>

{#if cp}
	<section class="space-y-3">
		<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Control plane</h3>
		<DetailFieldTable fields={controlFields} />
	</section>
{/if}
