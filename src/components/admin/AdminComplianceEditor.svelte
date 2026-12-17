<script lang="ts">
	interface ModelCompliance {
		hipaa: boolean;
		gdpr: boolean;
		soc2: boolean;
		dataResidency: string[];
	}

	interface Props {
		stagedModelId?: string;
		providerId?: string;
		compliance?: ModelCompliance;
		providerCerts?: string[];
		regions?: string[];
		dataProcessingLocations?: string[];
		onSaved?: () => void;
	}

	let {
		stagedModelId,
		providerId,
		compliance = { hipaa: false, gdpr: false, soc2: false, dataResidency: [] },
		providerCerts = [],
		regions = [],
		dataProcessingLocations = [],
		onSaved,
	}: Props = $props();

	let hipaa = $state(compliance.hipaa);
	let gdpr = $state(compliance.gdpr);
	let soc2 = $state(compliance.soc2);
	let dataResidencyText = $state((compliance.dataResidency ?? []).join(", "));
	let certsText = $state(providerCerts.join(", "));
	let regionsText = $state(regions.join(", "));
	let locationsText = $state(dataProcessingLocations.join(", "));
	let saving = $state(false);
	let error = $state<string | null>(null);
	let success = $state(false);

	$effect(() => {
		hipaa = compliance.hipaa;
		gdpr = compliance.gdpr;
		soc2 = compliance.soc2;
		dataResidencyText = (compliance.dataResidency ?? []).join(", ");
		certsText = providerCerts.join(", ");
		regionsText = regions.join(", ");
		locationsText = dataProcessingLocations.join(", ");
	});

	function splitList(text: string): string[] {
		return text
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
	}

	async function saveModelCompliance() {
		if (!stagedModelId) return;
		saving = true;
		error = null;
		success = false;
		try {
			const res = await fetch(
				`/api/admin/registry/staged-models/${stagedModelId}/compliance`,
				{
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						compliance: {
							hipaa,
							gdpr,
							soc2,
							dataResidency: splitList(dataResidencyText),
						},
					}),
				},
			);
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error((data as Record<string, string>).error ?? `HTTP ${res.status}`);
			}
			success = true;
			onSaved?.();
		} catch (e) {
			error = e instanceof Error ? e.message : "Save failed";
		} finally {
			saving = false;
		}
	}

	async function saveProviderCompliance() {
		if (!providerId) return;
		saving = true;
		error = null;
		success = false;
		try {
			const res = await fetch(`/api/admin/providers/${providerId}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					complianceCertifications: splitList(certsText),
					regions: splitList(regionsText),
					dataProcessingLocations: splitList(locationsText),
				}),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error((data as Record<string, string>).error ?? `HTTP ${res.status}`);
			}
			success = true;
			onSaved?.();
		} catch (e) {
			error = e instanceof Error ? e.message : "Save failed";
		} finally {
			saving = false;
		}
	}
</script>

<div class="space-y-4 border border-slate-200 dark:border-gray-700 rounded-lg p-4">
	<h4 class="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
		Compliance curation
	</h4>
	<p class="text-xs text-slate-500 dark:text-slate-400">
		Model flags and provider certifications are curated from vendor docs (OpenAI BAA, Azure matrix, Anthropic policies, etc.).
	</p>

	{#if stagedModelId}
		<div class="space-y-3">
			<p class="text-xs font-medium text-slate-600 dark:text-slate-400">Model compliance</p>
			<div class="flex flex-wrap gap-4 text-sm">
				<label class="flex items-center gap-2">
					<input type="checkbox" bind:checked={hipaa} class="rounded border-slate-300" />
					HIPAA
				</label>
				<label class="flex items-center gap-2">
					<input type="checkbox" bind:checked={gdpr} class="rounded border-slate-300" />
					GDPR
				</label>
				<label class="flex items-center gap-2">
					<input type="checkbox" bind:checked={soc2} class="rounded border-slate-300" />
					SOC 2
				</label>
			</div>
			<label class="block text-xs">
				<span class="text-slate-500">Data residency (comma-separated)</span>
				<input
					type="text"
					class="input mt-1 w-full text-sm"
					bind:value={dataResidencyText}
					placeholder="US, EU, ..."
				/>
			</label>
			<button aria-busy={saving}
				type="button"
				class="btn btn--secondary text-xs"
				disabled={saving}
				onclick={saveModelCompliance}
			>
				{saving ? "Saving…" : "Save model compliance"}
			</button>
		</div>
	{/if}

	{#if providerId}
		<div class="space-y-3 pt-3 border-t border-slate-100 dark:border-gray-800">
			<p class="text-xs font-medium text-slate-600 dark:text-slate-400">Provider metadata</p>
			<label class="block text-xs">
				<span class="text-slate-500">Compliance certifications</span>
				<input
					type="text"
					class="input mt-1 w-full text-sm"
					bind:value={certsText}
					placeholder="HIPAA BAA, SOC 2 Type II, GDPR"
				/>
			</label>
			<label class="block text-xs">
				<span class="text-slate-500">Regions</span>
				<input type="text" class="input mt-1 w-full text-sm" bind:value={regionsText} />
			</label>
			<label class="block text-xs">
				<span class="text-slate-500">Data processing locations</span>
				<input type="text" class="input mt-1 w-full text-sm" bind:value={locationsText} />
			</label>
			<button aria-busy={saving}
				type="button"
				class="btn btn--secondary text-xs"
				disabled={saving}
				onclick={saveProviderCompliance}
			>
				{saving ? "Saving…" : "Save provider metadata"}
			</button>
		</div>
	{/if}

	{#if error}
		<p class="text-xs text-danger">{error}</p>
	{/if}
	{#if success}
		<p class="text-xs text-emerald-600 dark:text-emerald-400">Saved.</p>
	{/if}
</div>
