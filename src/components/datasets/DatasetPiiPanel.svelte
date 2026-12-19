<script lang="ts">
	/**
	 * Personal data found in a dataset version, and what to do about it: mask it, drop the
	 * affected cases, or accept it with a written reason. Matched text is never stored, so only
	 * types, cases and fields are shown.
	 */
	import ConfirmDialog from "../ui/ConfirmDialog.svelte";
	import { formatProjectHomeDate } from "../../lib/find/project-home";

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
		onopencase,
	}: {
		orgId: string;
		datasetId: string;
		version: number;
		currentVersion: number;
		/** Called after an action; with the new version's number when one was made. */
		onchanged: (newVersion?: number) => void;
		/** Shows one case in the records. */
		onopencase?: (caseId: string) => void;
	} = $props();

	let scan = $state<Scan | null>(null);
	let labels = $state<Record<string, string>>({});
	let requireClean = $state(false);
	let canAct = $state(false);
	let error = $state<string | null>(null);
	let busy = $state<"mask" | "exclude" | "acknowledge" | null>(null);
	let acknowledging = $state(false);
	let justification = $state("");
	let asking = $state<"mask" | "exclude">("mask");
	let askOpen = $state(false);

	const url = $derived(`/api/orgs/${orgId}/datasets/${datasetId}/pii`);
	const isCurrent = $derived(version === currentVersion);
	const types = $derived(scan ? Object.keys(scan.totals).filter((type) => scan!.totals[type] > 0) : []);

	function ask(action: "mask" | "exclude") {
		asking = action;
		askOpen = true;
	}

	async function load() {
		error = null;
		try {
			const res = await fetch(`${url}?version=${version}`);
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Couldn't load the personal data scan.");
			scan = data.scan;
			labels = data.labels;
			requireClean = Boolean(data.policy?.requireCleanScan);
			canAct = Boolean(data.canAct);
		} catch (err) {
			error = err instanceof Error ? err.message : "Couldn't load the personal data scan.";
		}
	}

	async function act(action: "mask" | "exclude" | "acknowledge") {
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
			askOpen = false;
		}
	}

	function label(type: string) {
		return labels[type] ?? type;
	}

	/** "Email addresses" → "email addresses", but "IP addresses" keeps its capitals. */
	function inSentence(text: string) {
		return /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
	}

	$effect(() => {
		void url;
		void version;
		void load();
	});
</script>

{#snippet findings(scan: Scan)}
	<details class="mt-1 text-sm">
		<summary class="cursor-pointer text-ink-muted">{scan.acknowledged ? "Why it was kept, and where it is" : "Where it was found"}</summary>
		{#if scan.acknowledged}
			<p class="mt-1 whitespace-pre-wrap wrap-anywhere">Kept by {scan.acknowledged.by ?? "a former member"} on {formatProjectHomeDate(scan.acknowledged.at)}: “{scan.acknowledged.justification}”</p>
		{/if}
		<ul class="mt-2 divide-y divide-line text-xs">
			{#each scan.findings as finding, i (i)}
				<li class="flex flex-wrap gap-x-3 py-1.5">
					{#if onopencase}
						<button type="button" class="link wrap-anywhere" onclick={() => onopencase(finding.caseId)}>{finding.caseId}</button>
					{:else}
						<span class="wrap-anywhere">{finding.caseId}</span>
					{/if}
					<span class="text-ink-muted">{label(finding.type)}{finding.count > 1 ? ` ×${finding.count}` : ""} in {finding.field}</span>
				</li>
			{/each}
		</ul>
		{#if scan.truncated}<p class="mt-1 text-xs text-ink-subtle">Showing the first {scan.findings.length} findings.</p>{/if}
	</details>
{/snippet}

{#snippet found(scan: Scan)}
	{scan.casesAffected} {scan.casesAffected === 1 ? "record holds" : "records hold"}
	{types.map((type) => `${inSentence(label(type))} (${scan.totals[type]})`).join(", ")}.
{/snippet}

{#if scan?.status === "findings"}
	<section class="notice notice--warning p-4" aria-labelledby="pii-heading-{datasetId}">
		<h2 id="pii-heading-{datasetId}" class="font-semibold">Personal data found in v{version}</h2>
		<p class="mt-1">{@render found(scan)}</p>
		{#if requireClean}
			<p class="mt-1">Your organization requires a clean scan, so benchmarks can't run this version until you mask, remove or keep it with a reason.</p>
		{/if}
		{@render findings(scan)}
		{#if canAct && isCurrent}
			<div class="mt-3 flex flex-wrap gap-2">
				<button type="button" class="btn btn--primary btn--sm" disabled={busy !== null} onclick={() => ask("mask")}>Mask personal data</button>
				<button type="button" class="btn btn--secondary btn--sm" disabled={busy !== null} onclick={() => ask("exclude")}>Remove {scan.casesAffected === 1 ? "this record" : "these records"}</button>
				<button type="button" class="btn btn--ghost btn--sm" disabled={busy !== null} aria-expanded={acknowledging} onclick={() => (acknowledging = !acknowledging)}>Keep it</button>
			</div>
			{#if acknowledging}
				<label class="mt-3 block font-medium">
					Why can this personal data stay? <span class="font-normal">(at least 20 characters, recorded in the audit log)</span>
					<textarea class="form-input mt-1 w-full" rows="2" bind:value={justification} disabled={busy !== null}></textarea>
				</label>
				<button aria-busy={busy === "acknowledge"} type="button" class="btn btn--secondary btn--sm mt-2" disabled={busy !== null || justification.trim().length < 20} onclick={() => act("acknowledge")}>
					{busy === "acknowledge" ? "Saving…" : "Keep with this reason"}
				</button>
			{/if}
		{:else if !isCurrent}
			<p class="mt-2">Switch to v{currentVersion} to fix this.</p>
		{/if}
		{#if error}<p role="alert" class="mt-2 text-danger">{error}</p>{/if}
	</section>
{:else if error}
	<p class="notice notice--danger flex flex-wrap items-center justify-between gap-3">
		<span role="alert">{error}</span>
		<button type="button" class="btn btn--secondary btn--sm" onclick={load}>Retry</button>
	</p>
{:else if scan}
	<div class="text-sm text-ink-muted">
		<p>
			{#if scan.status === "acknowledged"}
				<span class="badge badge--neutral mr-1">Kept</span>
				Personal data: {@render found(scan)}
			{:else if scan.status === "masked"}
				<span class="badge badge--success mr-1">Masked</span>
				Personal data from v{scan.derivedFrom?.version} was replaced with tokens such as [EMAIL].
			{:else}
				<span class="badge badge--success mr-1">Clean</span>
				No personal data was found.
				{#if scan.derivedFrom?.action === "exclude"}This version leaves out the affected records from v{scan.derivedFrom.version}.{/if}
			{/if}
		</p>
		{#if scan.status === "acknowledged"}{@render findings(scan)}{/if}
	</div>
{/if}

<ConfirmDialog
	bind:open={askOpen}
	title={asking === "mask" ? "Mask the personal data?" : "Remove the affected records?"}
	confirmLabel={asking === "mask" ? "Mask in a new version" : "Remove in a new version"}
	busy={busy !== null}
	onconfirm={() => act(asking)}
>
	{#if asking === "mask"}
		This makes v{currentVersion + 1} with personal data replaced by tokens such as [EMAIL].
	{:else}
		This makes v{currentVersion + 1} without the {scan?.casesAffected} affected {scan?.casesAffected === 1 ? "record" : "records"}.
	{/if}
	v{currentVersion} stays as it is.
</ConfirmDialog>
