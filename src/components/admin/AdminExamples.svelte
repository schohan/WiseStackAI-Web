<script lang="ts">
	import { onMount } from "svelte";
	import ExampleShowcaseDetail from "../examples/ExampleShowcaseDetail.svelte";

	interface ExampleCard {
		key: string;
		kind: "benchmark" | "model-match";
		scenarioId: string;
		title: string;
		description: string;
		status: "queued" | "running" | "completed" | "failed" | "missing";
		sample?: boolean;
		error?: string;
		setup?: { modelNames?: string[]; runner?: "mock" | "live" };
		updatedAt?: string;
	}

	let examples = $state<ExampleCard[]>([]);
	let loaded = $state(false);
	let message = $state<string | null>(null);
	let failure = $state<string | null>(null);
	let busy = $state<string | null>(null);
	let selectedKey = $state<string | null>(null);

	const inFlight = $derived(examples.some((item) => item.status === "queued" || item.status === "running"));
	const selected = $derived(examples.find((item) => item.key === selectedKey) ?? null);
	const counts = $derived({
		completed: examples.filter((item) => item.status === "completed").length,
		total: examples.length,
	});

	const kindLabel = (kind: ExampleCard["kind"]) => (kind === "benchmark" ? "Benchmark" : "Quick Compare");
	const pathKind = (kind: ExampleCard["kind"]) => (kind === "benchmark" ? "benchmarks" : "model-matches");
	const statusTone: Record<ExampleCard["status"], string> = {
		completed: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
		running: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
		queued: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
		failed: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300",
		missing: "bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-300",
	};

	function when(iso?: string): string {
		if (!iso) return "";
		const date = new Date(iso);
		return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
	}

	async function load() {
		const res = await fetch("/api/admin/examples");
		if (!res.ok) return;
		const body = (await res.json()) as { examples?: ExampleCard[] };
		examples = body.examples ?? [];
		loaded = true;
		if (!selectedKey && examples.length > 0) selectedKey = examples[0].key;
	}

	async function post(path: "generate" | "clear", body: unknown, label: string, done: string) {
		busy = label;
		message = null;
		failure = null;
		try {
			const res = await fetch(`/api/admin/examples/${path}`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(body),
			});
			const data = (await res.json().catch(() => ({}))) as { examples?: ExampleCard[]; error?: string };
			if (!res.ok) {
				failure = data.error ?? "The request failed.";
				return;
			}
			if (data.examples) examples = data.examples;
			else await load();
			message = done;
		} finally {
			busy = null;
		}
	}

	function regenerate(item: ExampleCard) {
		if (item.status === "completed" && !window.confirm(`Regenerate “${item.title}” (${kindLabel(item.kind)})? The saved results are replaced when the new run finishes.`)) {
			return;
		}
		void post("generate", { keys: [item.key] }, item.key, `Regenerating ${item.title}.`);
	}

	function clearAll() {
		if (!window.confirm("Delete every saved example and its runs? They are regenerated automatically after the next registry refresh.")) return;
		void post("clear", {}, "clear", "Example cache cleared.");
	}

	onMount(() => {
		void load();
		const timer = setInterval(() => {
			void load();
		}, 3000);
		return () => clearInterval(timer);
	});
</script>

<div class="space-y-4">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<p class="text-sm text-slate-600 dark:text-slate-300">
			{#if loaded}{counts.completed} of {counts.total} examples ready.{:else}Loading examples…{/if}
			{#if inFlight}<span class="text-sky-700 dark:text-sky-300"> Runs in progress.</span>{/if}
		</p>
		<div class="flex flex-wrap gap-2">
			<button aria-busy={busy === "fill"} type="button" class="btn btn--primary text-sm" disabled={busy !== null || inFlight} onclick={() => post("generate", {}, "fill", "Started the missing and failed examples.")}>
				{busy === "fill" ? "Starting…" : "Fill missing"}
			</button>
			<button aria-busy={busy === "clear"} type="button" class="btn text-sm" disabled={busy !== null || inFlight} onclick={clearAll}>
				{busy === "clear" ? "Clearing…" : "Clear all"}
			</button>
		</div>
	</div>

	<p class="text-sm text-slate-500">
		Examples are generated automatically when the platform is set up: after every registry refresh and on the
		maintenance tick, missing examples are started and failed ones are retried every 6 hours. Use this screen to review
		the results and regenerate one when it looks wrong. In mock mode the results are sample output.
	</p>

	<p class="min-h-5 text-sm" aria-live="polite">
		{#if failure}<span class="text-red-600 dark:text-red-400" role="alert">{failure}</span>{:else if message}<span class="text-slate-700 dark:text-slate-200">{message}</span>{/if}
	</p>

	<div class="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
		<ul class="divide-y divide-slate-200 self-start rounded-xl border border-slate-200 dark:divide-gray-700 dark:border-gray-700">
			{#each examples as item (item.key)}
				{@const active = item.key === selectedKey}
				<li class={active ? "bg-slate-50 dark:bg-gray-800/60" : ""}>
					<div class="flex items-start gap-2 px-3 py-3">
						<button
							type="button"
							class="min-w-0 flex-1 rounded text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
							aria-current={active ? "true" : undefined}
							onclick={() => (selectedKey = item.key)}
						>
							<span class="block text-sm font-medium text-slate-900 dark:text-white">{item.title}</span>
							<span class="mt-0.5 block text-xs text-slate-500">
								{kindLabel(item.kind)}{#if item.setup?.runner === "mock"} · sample output{/if}{#if item.updatedAt} · {when(item.updatedAt)}{/if}
							</span>
							{#if item.error && item.status === "failed"}
								<span class="mt-1 block truncate text-xs text-red-600 dark:text-red-400" title={item.error}>{item.error}</span>
							{/if}
						</button>
						<div class="flex shrink-0 flex-col items-end gap-1.5">
							<span class="rounded-full px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide {statusTone[item.status]}">{item.status}</span>
							<button aria-busy={busy === item.key}
								type="button"
								class="text-xs font-medium text-brand-700 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-brand-300"
								disabled={busy !== null || item.status === "queued" || item.status === "running"}
								onclick={() => regenerate(item)}
							>
								{busy === item.key ? "Starting…" : item.status === "missing" ? "Generate" : "Regenerate"}
							</button>
						</div>
					</div>
				</li>
			{/each}
		</ul>

		<div class="card min-w-0 p-5">
			{#if selected}
				{#key `${selected.key}:${selected.status}:${selected.updatedAt ?? ""}`}
					<ExampleShowcaseDetail
						kind={selected.kind}
						scenarioId={selected.scenarioId}
						endpoint={`/api/admin/examples/${pathKind(selected.kind)}/${selected.scenarioId}`}
						review
					/>
				{/key}
			{:else if loaded}
				<p class="text-sm text-slate-500">Choose an example to review it.</p>
			{/if}
		</div>
	</div>
</div>
