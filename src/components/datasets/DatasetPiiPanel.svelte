<script lang="ts">
	/**
	 * Personal data found in a dataset version, and what to do about it: mask it, drop the
	 * affected cases, or accept it with a written reason. Matched text is never stored, so only
	 * types, cases and fields are shown.
	 */
	interface Finding {
		type: string;
		caseId: string;
		field: string;
		count: number;
	}
	interface Scan {
		status: "clean" | "findings" | "masked" | "acknowledged";
		scannedAt: string;
		totals: Record<string, number>;
		casesAffected: number;
		findings: Finding[];
		truncated: boolean;
		derivedFrom: { version: number; action: "mask" | "exclude" } | null;
		acknowledged: { by: string | null; at: string; justification: string } | null;
	}

	let {
		orgId,
		datasetId,
		version,
		currentVersion,
		onchanged,
	}: {
		orgId: string;
		datasetId: string;
		version: number;
		currentVersion: number;
		/** Called after an action; with the new version's number when one was made. */
		onchanged: (newVersion?: number) => void;
	} = $props();

	let scan = $state<Scan | null>(null);
	let labels = $state<Record<string, string>>({});
	let requireClean = $state(false);
	let canAct = $state(false);
	let error = $state<string | null>(null);
	let busy = $state<"mask" | "exclude" | "acknowledge" | null>(null);
	let acknowledging = $state(false);
	let justification = $state("");

	const url = $derived(`/api/orgs/${orgId}/datasets/${datasetId}/pii`);
	const isCurrent = $derived(version === currentVersion);
	const types = $derived(scan ? Object.keys(scan.totals).filter((type) => scan!.totals[type] > 0) : []);

	async function load() {
		error = null;
		try {
			const res = await fetch(`${url}?version=${version}`);
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Could not load the PII scan");
			scan = data.scan;
			labels = data.labels;
			requireClean = Boolean(data.policy?.requireCleanScan);
			canAct = Boolean(data.canAct);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load the PII scan";
		}
	}

	async function act(action: "mask" | "exclude" | "acknowledge") {
		if (action === "mask" && !confirm("Create a new version with personal data replaced by tokens such as [EMAIL]? Earlier versions stay as they are.")) return;
		if (action === "exclude" && !confirm(`Create a new version without the ${scan?.casesAffected ?? ""} affected cases? Earlier versions stay as they are.`)) return;
		busy = action;
		error = null;
		try {
			const res = await fetch(url, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(action === "acknowledge" ? { action, justification } : { action }),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "That didn't work. Try again.");
			acknowledging = false;
			justification = "";
			onchanged(typeof data.currentVersion === "number" ? data.currentVersion : undefined);
			if (action === "acknowledge") await load();
		} catch (err) {
			error = err instanceof Error ? err.message : "That didn't work. Try again.";
		} finally {
			busy = null;
		}
	}

	function label(type: string) {
		return labels[type] ?? type;
	}

	$effect(() => {
		void url;
		void version;
		void load();
	});
</script>

<section class="card mb-4 p-4" aria-labelledby="pii-heading-{datasetId}">
	<div class="flex flex-wrap items-center gap-2">
		<h3 id="pii-heading-{datasetId}" class="text-sm font-semibold text-slate-900 dark:text-white">Personal data scan</h3>
		{#if scan}
			{#if scan.status === "clean"}
				<span class="badge badge--success text-xs">Clean</span>
			{:else if scan.status === "masked"}
				<span class="badge badge--success text-xs">Masked</span>
			{:else if scan.status === "acknowledged"}
				<span class="badge badge--neutral text-xs">Acknowledged</span>
			{:else}
				<span class="badge badge--warning text-xs">Personal data found</span>
			{/if}
			<span class="text-xs text-slate-500 dark:text-slate-400">v{version}</span>
		{:else if !error}
			<span class="text-xs text-slate-500" role="status">Scanning…</span>
		{/if}
	</div>

	{#if scan}
		{#if scan.status === "clean"}
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
				No email addresses, phone numbers, card or bank numbers, ID numbers, IP addresses, secrets or labelled names were found.
				{#if scan.derivedFrom?.action === "exclude"}This version leaves out the affected cases from v{scan.derivedFrom.version}.{/if}
			</p>
		{:else if scan.status === "masked"}
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
				Personal data from v{scan.derivedFrom?.version} was replaced with tokens such as [EMAIL].
			</p>
		{:else}
			<p class="mt-1 text-sm text-slate-700 dark:text-slate-200">
				{scan.casesAffected} {scan.casesAffected === 1 ? "case holds" : "cases hold"}:
				{types.map((type) => `${label(type)} (${scan!.totals[type]})`).join(", ")}.
			</p>
			{#if scan.status === "acknowledged" && scan.acknowledged}
				<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
					Kept by {scan.acknowledged.by ?? "a former member"} on {new Date(scan.acknowledged.at).toLocaleDateString()}:
					<span class="whitespace-pre-wrap wrap-anywhere">“{scan.acknowledged.justification}”</span>
				</p>
			{:else if requireClean}
				<p class="mt-1 text-sm text-amber-800 dark:text-amber-200">
					Your organization requires a clean scan, so benchmarks can't run on this version until it is masked, cleaned or acknowledged.
				</p>
			{/if}
			<details class="mt-2 text-sm">
				<summary class="cursor-pointer text-slate-600 dark:text-slate-300">Where it was found</summary>
				<table class="mt-2 w-full text-left text-xs">
					<thead class="text-slate-500 dark:text-slate-400">
						<tr><th class="py-1 pr-2 font-medium">Case</th><th class="py-1 pr-2 font-medium">Field</th><th class="py-1 pr-2 font-medium">Type</th><th class="py-1 font-medium">Count</th></tr>
					</thead>
					<tbody>
						{#each scan.findings as finding, i (i)}
							<tr class="border-t border-slate-100 dark:border-gray-800">
								<td class="py-1 pr-2 font-mono wrap-anywhere">{finding.caseId}</td>
								<td class="py-1 pr-2">{finding.field}</td>
								<td class="py-1 pr-2">{label(finding.type)}</td>
								<td class="py-1">{finding.count}</td>
							</tr>
						{/each}
					</tbody>
				</table>
				{#if scan.truncated}<p class="mt-1 text-xs text-slate-500">Showing the first {scan.findings.length} findings.</p>{/if}
			</details>

			{#if canAct && isCurrent && scan.status === "findings"}
				<div class="mt-3 flex flex-wrap gap-2">
					<button aria-busy={busy === "mask"} type="button" class="btn btn--primary text-sm" disabled={busy !== null} onclick={() => act("mask")}>
						{busy === "mask" ? "Masking…" : "Mask personal data"}
					</button>
					<button aria-busy={busy === "exclude"} type="button" class="btn btn--secondary text-sm" disabled={busy !== null} onclick={() => act("exclude")}>
						{busy === "exclude" ? "Removing…" : "Remove affected cases"}
					</button>
					<button type="button" class="btn btn--ghost text-sm" disabled={busy !== null} onclick={() => (acknowledging = !acknowledging)}>
						Keep it
					</button>
				</div>
				{#if acknowledging}
					<label class="mt-3 block text-sm font-medium">
						Why can this personal data stay? <span class="font-normal text-slate-500">(at least 20 characters, recorded in the audit log)</span>
						<textarea class="form-input mt-1 w-full" rows="2" bind:value={justification} disabled={busy !== null}></textarea>
					</label>
					<button aria-busy={busy === "acknowledge"} type="button" class="btn btn--secondary mt-2 text-sm" disabled={busy !== null || justification.trim().length < 20} onclick={() => act("acknowledge")}>
						{busy === "acknowledge" ? "Saving…" : "Keep and acknowledge"}
					</button>
				{/if}
			{:else if !isCurrent && scan.status === "findings"}
				<p class="mt-2 text-xs text-slate-500">Switch to the latest version to fix this.</p>
			{/if}
		{/if}
	{/if}
	{#if error}
		<p role="alert" class="mt-2 text-sm text-danger">{error}</p>
	{/if}
</section>
