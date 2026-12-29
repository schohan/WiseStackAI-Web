<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";
	import { TICKET_ROUTING_SCENARIO_ID } from "../../lib/features/benchmarks/workflows/runs/ticket-routing";

	interface ExampleCard {
		key: string;
		kind: "benchmark" | "model-match";
		scenarioId: string;
		title: string;
		description: string;
		status: "missing" | "queued" | "running" | "completed" | "failed";
		sample?: boolean;
	}

	interface CopiedMatch {
		prompt: string;
		context?: string;
		categoryId: string;
		inferenceIds: string[];
	}

	interface Props {
		kind: "benchmark" | "model-match";
		orgId: string;
		projectId: string;
		teamId?: string;
		canRun?: boolean;
		open: boolean;
		onclose: () => void;
		onapply?: (match: CopiedMatch) => void;
	}

	let {
		kind,
		orgId,
		projectId,
		teamId,
		canRun = false,
		open,
		onclose,
		onapply,
	}: Props = $props();

	let examples = $state<ExampleCard[]>([]);
	let loading = $state(false);
	let loaded = $state(false);
	let busy = $state<string | null>(null);
	let runError = $state<string | null>(null);

	const visible = $derived(examples.filter((item) => item.kind === kind
		&& (item.status === "completed" || item.scenarioId === TICKET_ROUTING_SCENARIO_ID)));

	async function load() {
		loading = true;
		try {
			const res = await fetch("/api/examples");
			if (!res.ok) return;
			const body = (await res.json()) as { examples?: ExampleCard[] };
			examples = body.examples ?? [];
			loaded = true;
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (open && !loaded) void load();
	});

	async function post(item: ExampleCard) {
		if (!teamId) {
			runError = "Choose a team before using this example.";
			return null;
		}
		const res = await fetch(`/api/orgs/${orgId}/projects/${projectId}/examples/run`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				kind: item.kind,
				scenarioId: item.scenarioId,
				teamId,
				adapt: true,
			}),
		});
		const payload = (await res.json()) as {
			error?: string;
			benchmarkId?: string;
			copied?: boolean;
			prompt?: string;
			context?: string;
			categoryId?: string;
			inferenceIds?: string[];
		};
		if (!res.ok) {
			runError = payload.error ?? "The example could not be used.";
			return null;
		}
		return payload;
	}

	async function useSetup(item: ExampleCard) {
		busy = item.key;
		runError = null;
		try {
			const payload = await post(item);
			if (!payload?.copied) return;
			if (payload.benchmarkId) {
				window.location.href = FIND_ROUTES.projectDatasetTestNew(
					projectId,
					{ benchmarkId: payload.benchmarkId },
				);
				return;
			}
			onapply?.({
				prompt: payload.prompt ?? "",
				context: payload.context,
				categoryId: payload.categoryId ?? "text-generation",
				inferenceIds: payload.inferenceIds ?? [],
			});
			onclose();
		} catch {
			runError = "Could not load the example setup. Try again.";
		} finally {
			busy = null;
		}
	}
</script>

{#if open}
	<div class="fixed inset-0 z-40 bg-slate-900/40" onclick={onclose} aria-hidden="true"></div>
	<aside
		class="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl dark:border-gray-700 dark:bg-gray-900"
		aria-label="Examples"
	>
		<header class="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-4 dark:border-gray-700">
			<div>
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">Examples</h2>
				<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
					{kind === "benchmark"
					? "See a worked example or start a benchmark with your own dataset."
					: "Load an example prompt and edit it before running a Quick Compare."}
				</p>
			</div>
			<button type="button" class="btn text-xs" onclick={onclose}>Close</button>
		</header>
		<div class="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
			{#if runError}
				<p class="text-sm text-red-600 dark:text-red-400">{runError}</p>
			{/if}
			{#if loading}
				<p class="text-sm text-slate-500">Loading examples…</p>
			{:else if visible.length === 0}
				<p class="text-sm text-slate-500">No examples yet.</p>
			{:else}
				{#each visible as item (item.key)}
					<article class="rounded-xl border border-slate-200 p-4 dark:border-gray-700">
						<div class="flex items-start justify-between gap-2">
							<h3 class="text-sm font-semibold text-slate-900 dark:text-white">{item.title}</h3>
							{#if item.sample && item.status === "completed"}
								<span class="text-xs text-slate-500">Simulated output</span>
							{/if}
						</div>
						<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">{item.description}</p>
						<div class="mt-3 flex flex-wrap items-center gap-3">
							{#if canRun && (item.status === "completed" || item.scenarioId === TICKET_ROUTING_SCENARIO_ID)}
								<button aria-busy={busy === item.key}
									type="button"
									class="btn text-xs"
									disabled={busy === item.key}
									onclick={() => useSetup(item)}
								>
									{busy === item.key ? "Loading…" : item.kind === "benchmark" ? "Use your own data" : "Edit example prompt"}
								</button>
							{/if}
							{#if item.status === "completed" || (item.kind === "benchmark" && item.scenarioId === TICKET_ROUTING_SCENARIO_ID)}
								<a class="text-xs font-medium text-primary hover:underline" href={`/app/examples/${item.kind === "benchmark" ? "benchmarks" : "model-matches"}/${encodeURIComponent(item.scenarioId)}`}>
									{item.kind === "benchmark" && item.scenarioId === TICKET_ROUTING_SCENARIO_ID ? "See worked example" : "View example results"}
								</a>
							{/if}
						</div>
					</article>
				{/each}
			{/if}
		</div>
	</aside>
{/if}
