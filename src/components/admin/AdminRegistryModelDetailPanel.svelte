<script lang="ts">
	import DetailFieldTable, { type DetailField } from "./ops/DetailFieldTable.svelte";
	import CapabilityBadges from "../shared/CapabilityBadges.svelte";
	import AdminComplianceEditor from "./AdminComplianceEditor.svelte";
	import ProvenanceFields from "./ProvenanceFields.svelte";
	import { refreshOutcomeLabel } from "../../lib/features/model-ingestion/workflows/job-management/registry-refresh-outcome.schema";
	import {
		PRIMARY_SOURCE_LABELS,
		type ModelProvenanceSummary,
	} from "../../lib/features/model-registry/workflows/catalog/provenance";

	interface StagedDetail {
		kind: "staged";
		id: string;
		providerId: string;
		displayName: string;
		identifier: string;
		providerName: string;
		sourceName?: string;
		importRunId?: string;
		providerSlug: string;
		status: string;
		dataQuality: string;
		inferenceId: string;
		hasInferenceModel: boolean;
		capabilities: string[];
		contextWindow: number;
		pricing: { input1kTokens: number; output1kTokens: number; currency: string };
		leaderboardScores: Record<string, number | undefined>;
		deploymentOptions: string[];
		compliance: { hipaa: boolean; gdpr: boolean; soc2: boolean; dataResidency: string[] };
		fetchedAt?: string;
		releasedAt?: string;
		createdAt?: string;
		updatedAt?: string;
		lastRefresh?: {
			jobId: string;
			at: string;
			outcome: string;
		};
		refreshHistory?: Array<{
			jobId: string;
			at: string;
			outcome: string;
			message?: string;
		}>;
		provenance?: ModelProvenanceSummary;
		raw: Record<string, unknown>;
	}

	interface InferenceDetail {
		kind: "inference";
		mongoId: string;
		inferenceId: string;
		name: string;
		status?: string;
		dataQuality?: string;
		providerLabel: string;
		sourceName?: string;
		importRunId?: string;
		hostingProviders?: string[];
		contextTokens: number;
		capabilities: string[];
		pricing: { input1kTokens: number; output1kTokens: number; currency: string };
		leaderboardScores: Record<string, number | undefined>;
		deploymentOptions?: string[];
		compliance?: { hipaa: boolean; gdpr: boolean; soc2: boolean; dataResidency?: string[] };
		stagedModelId?: string;
		firstPromotedAt?: string;
		updatedAt?: string;
		inferenceRaw: Record<string, unknown>;
		catalogRaw?: Record<string, unknown>;
	}

	type ModelDetail = StagedDetail | InferenceDetail;

	interface Props {
		data: ModelDetail;
		onOpenJson: (title: string, data: unknown) => void;
		onComplianceSaved?: () => void;
	}

	let { data, onOpenJson, onComplianceSaved }: Props = $props();

	function fmtTime(value: string | undefined): string | null {
		if (!value) return null;
		return new Date(value).toLocaleString();
	}

	function fmtPrice(value: number): string {
		if (value < 0) return "Varies";
		if (value === 0) return "Free";
		if (value < 0.001) return `$${value.toFixed(4)}`;
		return `$${value.toFixed(3)}`;
	}

	function fmtContext(tokens: number): string {
		if (!tokens) return "—";
		if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
		return `${Math.round(tokens / 1_000)}K`;
	}

	function jsonLink(label: string, text: string, payload: unknown): DetailField {
		return {
			kind: "link",
			label,
			text,
			onclick: () => onOpenJson(label, payload),
		};
	}

	const overviewFields = $derived.by((): DetailField[] => {
		if (data.kind === "staged") {
			return [
				{ kind: "text", label: "Staged model ID", value: data.id, mono: true },
				{ kind: "text", label: "Display name", value: data.displayName },
				{ kind: "text", label: "Identifier", value: data.identifier, mono: true },
				{ kind: "text", label: "Model creator", value: `${data.providerName} (${data.providerSlug})` },
				{ kind: "text", label: "Catalog source", value: data.sourceName ?? "Source unknown" },
				{ kind: "text", label: "Import run", value: data.importRunId, mono: true },
				{ kind: "badge", label: "Status", value: data.status },
				{ kind: "badge", label: "Data quality", value: data.dataQuality },
				{ kind: "text", label: "Inference ID", value: data.inferenceId, mono: true },
				{
					kind: "text",
					label: "Promoted for inference",
					value: data.hasInferenceModel ? "Yes" : "No",
				},
				{ kind: "text", label: "Context window", value: `${fmtContext(data.contextWindow)} tokens` },
				...(data.provenance
					? [
							{
								kind: "badge" as const,
								label: "Primary source",
								value: PRIMARY_SOURCE_LABELS[data.provenance.primarySource],
							},
							{
								kind: "text" as const,
								label: "Direct alias",
								value: data.provenance.directAlias
									? `${data.provenance.directAlias.connectionSlug} · ${data.provenance.directAlias.nativeId}`
									: "—",
								mono: Boolean(data.provenance.directAlias),
							},
						]
					: []),
				{ kind: "text", label: "Fetched", value: fmtTime(data.fetchedAt) },
				{ kind: "text", label: "Released", value: fmtTime(data.releasedAt) },
				{ kind: "text", label: "Created", value: fmtTime(data.createdAt) },
				{ kind: "text", label: "Updated", value: fmtTime(data.updatedAt) },
				{
					kind: "text",
					label: "Last refresh run",
					value: data.lastRefresh
						? `${data.lastRefresh.jobId} · ${refreshOutcomeLabel(data.lastRefresh.outcome)}`
						: "—",
					mono: Boolean(data.lastRefresh),
				},
				jsonLink("Staged document", "View full staged JSON", data.raw),
			];
		}

		const fields: DetailField[] = [
			{ kind: "text", label: "Mongo ID", value: data.mongoId || "—", mono: true },
			{ kind: "text", label: "Name", value: data.name },
			{ kind: "text", label: "Inference ID", value: data.inferenceId, mono: true },
			{ kind: "text", label: "Model creator", value: data.providerLabel },
			{ kind: "text", label: "Catalog source", value: data.sourceName ?? "Source unknown" },
			{ kind: "text", label: "Import run", value: data.importRunId, mono: true },
			{ kind: "text", label: "Available inference providers", value: data.hostingProviders?.join(", ") },
		];
		if (data.status) fields.push({ kind: "badge", label: "Status", value: data.status });
		if (data.dataQuality) {
			fields.push({ kind: "badge", label: "Data quality", value: data.dataQuality });
		}
		fields.push(
			{ kind: "text", label: "Context", value: `${fmtContext(data.contextTokens)} tokens` },
		);
		if (data.stagedModelId) {
			fields.push({
				kind: "text",
				label: "Staged model ID",
				value: data.stagedModelId,
				mono: true,
			});
		}
		fields.push(
			{ kind: "text", label: "First promoted", value: fmtTime(data.firstPromotedAt) },
			{ kind: "text", label: "Last updated", value: fmtTime(data.updatedAt) },
			jsonLink("Inference document", "View inference JSON", data.inferenceRaw),
		);
		if (data.catalogRaw) {
			fields.push(
				jsonLink("Linked staged catalog", "View catalog JSON", data.catalogRaw),
			);
		}
		return fields;
	});

	const pricingFields = $derived.by((): DetailField[] => {
		const pricing = data.pricing;
		return [
			{
				kind: "text",
				label: "Input (per 1K)",
				value: fmtPrice(pricing.input1kTokens),
			},
			{
				kind: "text",
				label: "Output (per 1K)",
				value: fmtPrice(pricing.output1kTokens),
			},
			{ kind: "text", label: "Currency", value: pricing.currency },
		];
	});

	const complianceFields = $derived.by((): DetailField[] => {
		const compliance =
			data.kind === "staged"
				? data.compliance
				: {
						hipaa: data.compliance?.hipaa ?? false,
						gdpr: data.compliance?.gdpr ?? false,
						soc2: data.compliance?.soc2 ?? false,
						dataResidency: data.compliance?.dataResidency ?? [],
					};
		return [
			{ kind: "text", label: "HIPAA", value: compliance.hipaa ? "Yes" : "No" },
			{ kind: "text", label: "GDPR", value: compliance.gdpr ? "Yes" : "No" },
			{ kind: "text", label: "SOC 2", value: compliance.soc2 ? "Yes" : "No" },
			{
				kind: "text",
				label: "Data residency",
				value:
					compliance.dataResidency.length > 0
						? compliance.dataResidency.join(", ")
						: "—",
			},
		];
	});

	const leaderboardScoreEntries = $derived(
		Object.entries(data.leaderboardScores ?? {})
			.filter(([, v]) => v != null)
			.sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)),
	);

	const deploymentOptions = $derived(
		data.kind === "staged" ? data.deploymentOptions : (data.deploymentOptions ?? []),
	);

	const capabilities = $derived(
		data.kind === "staged" ? data.capabilities : data.capabilities,
	);
	function shortJobId(jobId: string): string {
		return jobId.length > 8 ? jobId.slice(-8) : jobId;
	}
</script>

<section class="space-y-4">
	<div class="space-y-3">
		<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Overview</h3>
		<DetailFieldTable fields={overviewFields} />
	</div>

	{#if data.kind === "staged"}
		<div class="space-y-2">
			<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Recent refresh runs</h3>
			{#if data.refreshHistory && data.refreshHistory.length > 0}
				<ul class="divide-y divide-slate-200 dark:divide-gray-700 rounded-lg border border-slate-200 dark:border-gray-700">
					{#each data.refreshHistory as run (run.jobId + run.at)}
						<li class="px-3 py-2 text-sm">
							<a
								href={`/app/admin/jobs?runId=${run.jobId}`}
								class="font-mono text-xs text-brand-600 dark:text-brand-400 hover:underline"
								title={run.jobId}
							>
								{shortJobId(run.jobId)}
							</a>
							<span class="ml-2 text-slate-700 dark:text-slate-300">{refreshOutcomeLabel(run.outcome)}</span>
							<span class="ml-2 text-xs text-slate-500 dark:text-slate-400">{fmtTime(run.at)}</span>
							{#if run.message}
								<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{run.message}</p>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-sm text-slate-500 dark:text-slate-400">No refresh runs recorded for this model yet.</p>
			{/if}
		</div>

		{#if data.provenance}
			<div class="space-y-2">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Data provenance</h3>
					<a
						href={`/app/admin/provenance?search=${encodeURIComponent(data.identifier)}`}
						class="text-sm text-brand-600 dark:text-brand-400 hover:underline"
					>
						Open in provenance
					</a>
				</div>
				<ProvenanceFields fields={data.provenance.fields} />
			</div>
		{/if}
	{/if}

	<div class="space-y-3">
		<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Pricing</h3>
		<DetailFieldTable fields={pricingFields} />
	</div>

	{#if capabilities.length > 0}
		<div class="space-y-2">
			<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Capabilities</h3>
			<CapabilityBadges capabilities={capabilities} />
		</div>
	{/if}

	{#if leaderboardScoreEntries.length > 0}
		<div class="space-y-3">
			<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Leaderboard scores</h3>
			<DetailFieldTable
				fields={leaderboardScoreEntries.map(([name, value]) => ({
					kind: "text" as const,
					label: name,
					value: String(value),
				}))}
			/>
		</div>
	{/if}

	{#if deploymentOptions.length > 0}
		<div class="space-y-3">
			<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Deployment</h3>
			<DetailFieldTable
				fields={[
					{
						kind: "text",
						label: "Options",
						value: deploymentOptions.join(", "),
					},
				]}
			/>
		</div>
	{/if}

	<div class="space-y-3">
		<h3 class="text-sm font-semibold text-slate-900 dark:text-white">Compliance</h3>
		<DetailFieldTable fields={complianceFields} />
		{#if data.kind === "staged"}
			<AdminComplianceEditor
				stagedModelId={data.id}
				providerId={data.providerId}
				compliance={data.compliance}
				onSaved={onComplianceSaved}
			/>
		{/if}
	</div>
</section>
