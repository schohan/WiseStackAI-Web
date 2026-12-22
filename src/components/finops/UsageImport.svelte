<script lang="ts">
	/**
	 * Works out a workload plan's three numbers from real usage: totals someone types in, or a
	 * provider's usage export, which only fills in the totals so they can be checked first.
	 */
	import { CsvError } from "../../lib/csv";
	import { monthlyUsage, readUsageCsv, UsageFileError, type MonthlyUsage, type UsageFile } from "../../lib/find/usage-export";
	import FileDropZone from "../ui/FileDropZone.svelte";

	let { onuse }: { onuse: (usage: MonthlyUsage) => void } = $props();

	const MAX_BYTES = 20 * 1024 * 1024;
	let requests = $state<number | null>(null);
	let inputTokens = $state<number | null>(null);
	let outputTokens = $state<number | null>(null);
	let days = $state<number | null>(30);
	let file = $state<{ name: string; read: UsageFile } | null>(null);
	let error = $state<string | null>(null);
	let used = $state(false);

	const monthly = $derived(monthlyUsage({ requests, inputTokens, outputTokens, days }));
	const n = (value: number) => Math.round(value).toLocaleString();

	const missing = $derived(
		file
			? [
					file.read.requests === null ? "requests" : "",
					file.read.inputTokens === null ? "input tokens" : "",
					file.read.outputTokens === null ? "output tokens" : "",
					file.read.days === null ? "number of days" : "",
				].filter(Boolean)
			: [],
	);
	const readFrom = $derived(
		file ? [...file.read.columns.requests, ...file.read.columns.inputTokens, ...file.read.columns.outputTokens].join(", ") : "",
	);

	async function choose([chosen]: File[]) {
		if (!chosen) return;
		error = null;
		used = false;
		file = null;
		try {
			if (chosen.size > MAX_BYTES) throw new UsageFileError("This file is over 20 MB. Export a shorter period, or type the totals in.");
			const read = readUsageCsv(await chosen.text());
			({ requests, inputTokens, outputTokens, days } = read);
			file = { name: chosen.name, read };
		} catch (err) {
			error = err instanceof UsageFileError || err instanceof CsvError ? err.message : "This file can't be read. Choose a CSV file.";
		}
	}

	function use() {
		if (!monthly) return;
		onuse(monthly);
		used = true;
	}
</script>

<details class="mb-4 text-sm">
	<summary class="link cursor-pointer py-1">Already in production? Use your real usage</summary>
	<div class="panel panel--muted mt-2 space-y-4" oninput={() => (used = false)}>
		<p class="text-ink-muted">Type in the totals from your provider's usage page, or choose the CSV it exports. Include only this project's usage.</p>
		<FileDropZone
			label="Drop a usage export here"
			button="Choose usage CSV"
			accept=".csv,text/csv"
			hint="Read in your browser and never uploaded."
			onfiles={choose}
		/>
		{#if error}<p class="text-danger" role="alert">{error}</p>{/if}
		{#if file}
			<div class="notice {missing.length > 0 ? 'notice--warning' : 'notice--info'}" role="status">
				<p class="wrap-anywhere">Read {n(file.read.rows)} {file.read.rows === 1 ? "row" : "rows"} from {file.name}, using {readFrom}. Check the totals below.</p>
				{#if missing.length > 0}<p class="mt-1">Not in the file: {missing.join(", ")}. Fill in what you can.</p>{/if}
			</div>
		{/if}
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="flex flex-col justify-end">
				<span class="mb-1 block text-ink-muted">Total requests</span>
				<input class="form-input w-full" type="number" min="1" step="any" bind:value={requests} />
			</label>
			<label class="flex flex-col justify-end">
				<span class="mb-1 block text-ink-muted">Total input tokens</span>
				<input class="form-input w-full" type="number" min="0" step="any" bind:value={inputTokens} />
			</label>
			<label class="flex flex-col justify-end">
				<span class="mb-1 block text-ink-muted">Total output tokens</span>
				<input class="form-input w-full" type="number" min="0" step="any" bind:value={outputTokens} />
			</label>
			<label class="flex flex-col justify-end">
				<span class="mb-1 block text-ink-muted">Over how many days</span>
				<input class="form-input w-full" type="number" min="1" step="1" bind:value={days} />
			</label>
		</div>
		<div class="flex flex-wrap items-center justify-between gap-3">
			<p class="text-ink-muted" aria-live="polite">
				{#if monthly}
					<strong class="text-ink">{n(monthly.requestsPerMonth)} requests a month</strong>{#if monthly.inputTokensPerRequest !== null}, {n(monthly.inputTokensPerRequest)} tokens in{/if}{#if monthly.outputTokensPerRequest !== null}, {n(monthly.outputTokensPerRequest)} tokens out{/if}{monthly.inputTokensPerRequest !== null || monthly.outputTokensPerRequest !== null ? " each" : ""}
				{:else}
					Enter the requests and the number of days.
				{/if}
			</p>
			<button type="button" class="btn btn--secondary btn--sm" disabled={!monthly} onclick={use}>Use these numbers</button>
		</div>
		{#if used}<p class="notice notice--success" role="status">Filled in below. Save the plan to keep them.</p>{/if}
		<p class="text-xs text-ink-subtle">Cached input tokens are counted at the full input price, so the cost can come out higher than your bill if you use prompt caching.</p>
	</div>
</details>
