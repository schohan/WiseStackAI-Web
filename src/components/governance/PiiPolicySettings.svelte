<script lang="ts">
	/** Org policy: whether personal data in test data blocks benchmarks. Editable with org.manage. */
	let { orgId }: { orgId: string } = $props();

	let requireCleanScan = $state(false);
	let canManage = $state(false);
	let loading = $state(true);
	let saving = $state(false);
	let status = $state<string | null>(null);
	let error = $state<string | null>(null);

	const url = $derived(`/api/orgs/${orgId}/datasets/pii-policy`);

	async function load() {
		try {
			const res = await fetch(url);
			if (!res.ok) throw new Error("Could not load the personal data policy");
			const data = await res.json();
			requireCleanScan = data.policy.requireCleanScan;
			canManage = data.canManage;
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not load the personal data policy";
		} finally {
			loading = false;
		}
	}

	async function save(next: boolean) {
		saving = true;
		status = null;
		error = null;
		try {
			const res = await fetch(url, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ requireCleanScan: next }),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Could not save");
			requireCleanScan = next;
			status = "Saved";
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not save";
		} finally {
			saving = false;
		}
	}

	$effect(() => {
		void load();
	});
</script>

<section class="card mb-6 p-5" aria-labelledby="pii-policy-title">
	<h2 id="pii-policy-title" class="text-base font-semibold text-slate-900 dark:text-white">Personal data in test data</h2>
	<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
		Every dataset version is scanned for email addresses, phone numbers, card and bank numbers, ID numbers, IP addresses,
		secrets and labelled names. Findings show on the dataset, where they can be masked, removed or acknowledged.
	</p>
	{#if loading}
		<p class="mt-3 text-sm text-slate-500" role="status">Loading…</p>
	{:else}
		<label class="mt-3 flex items-start gap-2 text-sm">
			<input
				type="checkbox"
				class="mt-0.5"
				checked={requireCleanScan}
				disabled={!canManage || saving}
				onchange={(e) => save((e.currentTarget as HTMLInputElement).checked)}
			/>
			<span>
				Require a clean scan before benchmarks
				<span class="block text-xs text-slate-500 dark:text-slate-400">
					Benchmarks won't run on a version with open findings, and no credits are charged. Generating cases from pasted text that holds personal data is refused.
				</span>
			</span>
		</label>
		{#if !canManage}
			<p class="mt-2 text-xs text-slate-500">Only organization admins can change this.</p>
		{/if}
	{/if}
	<p class="mt-2 min-h-5 text-xs" aria-live="polite">
		{#if error}<span class="text-danger">{error}</span>{:else if status}<span class="text-slate-500">{status}</span>{/if}
	</p>
</section>
