<script lang="ts">
	interface Props {
		orgId: string;
	}

	let { orgId }: Props = $props();

	interface OrgDetail {
		_id: string;
		name: string;
		slug: string;
		status: string;
		plan: string;
		createdAt: string;
		updatedAt: string;
		memberCount: number;
		teamCount: number;
		billing: Record<string, unknown> | null;
	}

	let org = $state<OrgDetail | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let assumeLoading = $state(false);

	async function fetchDetail() {
		loading = true;
		error = null;
		try {
			const res = await fetch(`/api/admin/organizations/${orgId}`);
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			org = (await res.json()) as OrgDetail;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load tenant";
		} finally {
			loading = false;
		}
	}

	async function assumeOrg() {
		assumeLoading = true;
		try {
			const res = await fetch("/api/superadmin/assume-org", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ organizationId: orgId }),
				credentials: "include",
			});
			if (!res.ok) throw new Error("Failed to assume org");
			window.location.href = "/app";
		} catch {
			assumeLoading = false;
		}
	}

	$effect(() => {
		const _ = orgId;
		fetchDetail();
	});
</script>

<div class="space-y-4">
	<a
		href="/app/admin/tenants"
		class="inline-flex items-center text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
	>
		← Back to tenants
	</a>

	{#if error}
		<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if loading}
		<p class="text-sm text-slate-500 dark:text-slate-400">Loading...</p>
	{:else if org}
		<div class="max-w-2xl space-y-4">
			<h1 class="text-xl font-semibold text-slate-900 dark:text-white">{org.name}</h1>
			<dl class="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div>
					<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Slug</dt>
					<dd class="mt-0.5 text-sm text-slate-900 dark:text-white font-mono">{org.slug}</dd>
				</div>
				<div>
					<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Status</dt>
					<dd class="mt-0.5">
						<span
							class:list={[
								"inline-flex px-2 py-0.5 text-xs font-medium rounded",
								org.status === "active"
									? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
									: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
							]}
						>
							{org.status}
						</span>
					</dd>
				</div>
				<div>
					<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Plan</dt>
					<dd class="mt-0.5 text-sm text-slate-900 dark:text-white">{org.plan}</dd>
				</div>
				<div>
					<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Members</dt>
					<dd class="mt-0.5 text-sm text-slate-900 dark:text-white">{org.memberCount}</dd>
				</div>
				<div>
					<dt class="text-xs font-medium text-slate-500 dark:text-slate-400">Teams</dt>
					<dd class="mt-0.5 text-sm text-slate-900 dark:text-white">{org.teamCount}</dd>
				</div>
			</dl>
			{#if org.billing && Object.keys(org.billing).length > 0}
				<div>
					<dt class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Billing</dt>
					<dd class="text-sm text-slate-700 dark:text-slate-300">
						<pre class="p-3 rounded bg-slate-100 dark:bg-gray-800 overflow-x-auto text-xs">{JSON.stringify(org.billing, null, 2)}</pre>
					</dd>
				</div>
			{/if}
			<div class="pt-2">
				<button
					type="button"
					disabled={assumeLoading}
					onclick={assumeOrg}
					class="px-4 py-2 rounded-md bg-brand-600 text-white text-sm font-medium hover:bg-brand-700 disabled:opacity-50"
				>
					{assumeLoading ? "Switching…" : "Assume this org"}
				</button>
			</div>
		</div>
	{/if}
</div>
