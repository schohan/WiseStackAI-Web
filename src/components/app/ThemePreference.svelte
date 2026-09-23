<script lang="ts">
	import { parseTheme, type ThemeChoice } from "../../lib/theme";

	declare global {
		interface Window {
			wisestackApplyTheme?: (theme: string) => void;
		}
	}

	interface Props {
		initial?: ThemeChoice;
	}

	let { initial = "system" }: Props = $props();

	let theme = $state<ThemeChoice>(initial);
	let saving = $state(false);
	let error = $state<string | null>(null);

	const choices: { id: ThemeChoice; label: string; hint: string }[] = [
		{ id: "system", label: "System", hint: "Match this device" },
		{ id: "light", label: "Light", hint: "Always light" },
		{ id: "dark", label: "Dark", hint: "Always dark" },
	];

	function applyLocal(next: ThemeChoice) {
		window.wisestackApplyTheme?.(next);
	}

	async function choose(next: ThemeChoice) {
		if (next === theme || saving) return;
		const previous = theme;
		theme = next;
		error = null;
		applyLocal(next);
		saving = true;
		try {
			const res = await fetch("/api/user/theme", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ theme: next }),
			});
			if (!res.ok) {
				const data = (await res.json().catch(() => null)) as { error?: string } | null;
				throw new Error(data?.error ?? "Could not save appearance");
			}
			const saved = parseTheme((await res.json()).theme);
			if (saved) theme = saved;
		} catch (err) {
			theme = previous;
			applyLocal(previous);
			error = err instanceof Error ? err.message : "Could not save appearance";
		} finally {
			saving = false;
		}
	}
</script>

<section class="rounded-lg border border-slate-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6">
	<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Appearance</h2>
	<p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
		System follows this device and updates when it does. Light and Dark stay fixed.
	</p>
	<div class="mt-4 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Appearance">
		{#each choices as choice (choice.id)}
			<button
				type="button"
				role="radio"
				aria-checked={theme === choice.id}
				class="rounded-md border px-3 py-2 text-left text-sm transition-colors
					{theme === choice.id
					? 'border-brand-600 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-950/40 dark:text-brand-200'
					: 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-gray-700 dark:text-slate-200 dark:hover:bg-gray-800'}"
				disabled={saving}
				onclick={() => choose(choice.id)}
			>
				<span class="block font-medium">{choice.label}</span>
				<span class="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{choice.hint}</span>
			</button>
		{/each}
	</div>
	{#if error}
		<p class="mt-3 text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>
	{/if}
</section>
