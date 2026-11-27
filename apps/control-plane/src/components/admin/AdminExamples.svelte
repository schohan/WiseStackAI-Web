<script lang="ts">
	import { onMount } from "svelte";

	interface ExampleCard {
		key: string;
		title: string;
		kind: string;
		status: string;
		error?: string;
	}

	let examples = $state<ExampleCard[]>([]);
	let message = $state<string | null>(null);
	let busy = $state<"generate" | "clear" | null>(null);

	let inFlight = $state(false);

	async function load() {
		const res = await fetch("/api/admin/examples");
		if (!res.ok) return;
		const body = (await res.json()) as { examples?: ExampleCard[] };
		remember(body.examples ?? []);
	}

	function remember(cards: ExampleCard[]) {
		examples = cards;
		inFlight = cards.some((item) => item.status === "queued" || item.status === "running");
	}

	async function act(action: "generate" | "clear") {
		busy = action;
		message = null;
		try {
			const res = await fetch(`/api/admin/examples/${action}`, { method: "POST" });
			const body = (await res.json()) as { examples?: ExampleCard[]; error?: string };
			if (!res.ok) {
				message = body.error ?? "The request failed.";
				return;
			}
			remember(body.examples ?? []);
			message = action === "clear" ? "Example cache cleared." : "Generate started for missing examples.";
		} finally {
			busy = null;
		}
	}

	onMount(() => {
		void load();
		const timer = setInterval(() => {
			void load();
		}, 3000);
		return () => clearInterval(timer);
	});
</script>

<div class="flex flex-wrap gap-2">
	<button type="button" class="btn btn--primary text-sm" disabled={busy !== null} onclick={() => act("generate")}>
		{busy === "generate" ? "Generating…" : "Generate"}
	</button>
	<button type="button" class="btn text-sm" disabled={busy !== null || inFlight} onclick={() => act("clear")}>
		{busy === "clear" ? "Clearing…" : "Clear cache"}
	</button>
</div>
{#if message}
	<p class="mt-3 text-sm text-slate-700 dark:text-slate-200">{message}</p>
{/if}
<p class="mt-2 text-sm text-slate-500">
	Generate fills examples that are missing or failed. In mock mode the results are sample output. Clear deletes finished examples and does not call a model.
</p>
<ul class="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-gray-700 dark:border-gray-700">
	{#each examples as item (item.key)}
		<li class="flex items-start justify-between gap-3 px-4 py-3">
			<div>
				<p class="text-sm font-medium text-slate-900 dark:text-white">{item.title}</p>
				<p class="text-xs text-slate-500">{item.kind}</p>
				{#if item.error && item.status !== "completed"}
					<p class="mt-1 text-xs text-red-600 dark:text-red-400">{item.error}</p>
				{/if}
			</div>
			<span class="text-xs uppercase tracking-wide text-slate-500">{item.status}</span>
		</li>
	{/each}
</ul>
