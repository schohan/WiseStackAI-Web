<script lang="ts">
	import CreditSpendRanking from "./CreditSpendRanking.svelte";
	import { assumeOrgAndOpenApp } from "../../lib/assume-org-api";
	import { CUSTOMER_PLANS } from "../../lib/features/billing/workflows/accounts/plan-config";
	import type { OrganizationPlan } from "../../lib/modules/organization/organization.schema";

	/** Shows an "Assume" action on each row. The tenants page passes the viewer's superadmin flag. */
	let { canAssume = false }: { canAssume?: boolean } = $props();

	interface OrgSummary {
		_id: string;
		name: string;
		slug: string;
		status: string;
		plan: string;
		createdAt: string;
		memberCount: number;
		billingStatus: string | null;
	}

	const LIMIT = 20;
	/** Same list the create endpoint validates against. */
	const PLANS = CUSTOMER_PLANS;

	let organizations = $state<OrgSummary[]>([]);
	let total = $state(0);
	let loading = $state(true);
	let error = $state<string | null>(null);
	/** Row being assumed; the other rows' Assume buttons wait. */
	let assumingId = $state<string | null>(null);

	async function assumeFromList(org: OrgSummary) {
		assumingId = org._id;
		error = null;
		if (!(await assumeOrgAndOpenApp(org._id))) {
			error = `Could not assume ${org.name}. Try again.`;
			assumingId = null;
		}
	}
	let search = $state("");
	let searchInput = $state("");
	let offset = $state(0);
	let page = $derived(Math.floor(offset / LIMIT) + 1);
	let totalPages = $derived(Math.max(1, Math.ceil(total / LIMIT)));

	let createOpen = $state(false);
	let createName = $state("");
	let createSlug = $state("");
	let createPlan = $state<OrganizationPlan>("free");
	let createOwnerEmail = $state("");
	let createSubmitting = $state(false);
	let createError = $state<string | null>(null);

	function slugFromName(name: string): string {
		return name
			.trim()
			.toLowerCase()
			.replace(/\s+/g, "-")
			.replace(/[^a-z0-9-]/g, "");
	}

	function syncSlugFromName() {
		createSlug = slugFromName(createName);
	}

	async function submitCreate() {
		createError = null;
		const name = createName.trim();
		const slug = createSlug.trim();
		const email = createOwnerEmail.trim().toLowerCase();
		if (!name) {
			createError = "Name is required.";
			return;
		}
		if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
			createError = "Slug must be lowercase letters, numbers, and hyphens only (e.g. my-org).";
			return;
		}
		if (!email || !email.includes("@")) {
			createError = "Org Admin email is required and must be valid.";
			return;
		}
		createSubmitting = true;
		try {
			const res = await fetch("/api/admin/organizations", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				credentials: "include",
				body: JSON.stringify({
					name,
					slug,
					plan: createPlan,
					ownerEmail: email,
				}),
			});
			const data = (await res.json().catch(() => ({}))) as Record<string, string> & { _id?: string };
			if (!res.ok) {
				if (res.status === 409) {
					createError = data.error ?? "This slug is already in use. Choose another.";
				} else {
					createError = data.error ?? `Request failed (${res.status}).`;
				}
				return;
			}
			createOpen = false;
			createName = "";
			createSlug = "";
			createPlan = "free";
			createOwnerEmail = "";
			await fetchList();
			if (data._id) {
				window.location.href = `/app/admin/tenants/${data._id}`;
			}
		} catch (err) {
			createError = err instanceof Error ? err.message : "Failed to create tenant";
		} finally {
			createSubmitting = false;
		}
	}

	function openCreate() {
		createError = null;
		createName = "";
		createSlug = "";
		createPlan = "free";
		createOwnerEmail = "";
		createOpen = true;
	}

	async function fetchList() {
		loading = true;
		error = null;
		try {
			const params = new URLSearchParams({
				limit: String(LIMIT),
				offset: String(offset),
			});
			if (search.trim()) params.set("search", search.trim());
			const res = await fetch(`/api/admin/organizations?${params}`, { credentials: "include" });
			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `HTTP ${res.status}`);
			}
			const data = (await res.json()) as { organizations: OrgSummary[]; total: number };
			organizations = data.organizations;
			total = data.total;
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load tenants";
		} finally {
			loading = false;
		}
	}

	function onSearch() {
		search = searchInput.trim();
		offset = 0;
	}

	function goToPage(p: number) {
		offset = (p - 1) * LIMIT;
	}

	$effect(() => {
		const _ = offset;
		const __ = search;
		fetchList();
	});
</script>

<div class="space-y-4">
	<CreditSpendRanking />
	<div class="flex flex-wrap items-center gap-3">
		<div class="flex gap-2 flex-1 min-w-0">
			<input
				type="search"
				placeholder="Search by name or slug..."
				bind:value={searchInput}
				onkeydown={(e) => e.key === "Enter" && onSearch()}
				class="rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-slate-900 dark:text-white px-3 py-2 text-sm min-w-0"
			/>
			<button
				type="button"
				onclick={onSearch}
				class="btn btn--primary shrink-0"
			>
				Search
			</button>
		</div>
		<button
			type="button"
			onclick={openCreate}
			class="shrink-0 px-4 py-2 rounded-md border border-brand-600 dark:border-brand-500 bg-white dark:bg-gray-800 text-brand-600 dark:text-brand-400 text-sm font-medium hover:bg-brand-50 dark:hover:bg-brand-950/30"
		>
			Create new tenant
		</button>
	</div>

	{#if error}
		<p class="text-sm text-red-600 dark:text-red-400">{error}</p>
	{:else if loading}
		<p class="text-sm text-slate-500 dark:text-slate-400">Loading tenants...</p>
	{:else if organizations.length === 0}
		<p class="text-sm text-slate-500 dark:text-slate-400">No tenants found.</p>
	{:else}
		<div class="overflow-x-auto rounded-lg border border-slate-200 dark:border-gray-700">
			<table class="min-w-full divide-y divide-slate-200 dark:divide-gray-700">
				<thead class="bg-slate-50 dark:bg-gray-800">
					<tr>
						<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Name</th>
						<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Slug</th>
						<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Status</th>
						<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Plan</th>
						<th class="px-4 py-3 text-right text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Members</th>
						<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Billing</th>
						<th class="px-4 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">Actions</th>
					</tr>
				</thead>
				<tbody class="bg-white dark:bg-gray-900 divide-y divide-slate-200 dark:divide-gray-700">
					{#each organizations as org}
						<tr class="hover:bg-slate-50 dark:hover:bg-gray-800/50">
							<td class="px-4 py-3 text-sm font-medium text-slate-900 dark:text-white">{org.name}</td>
							<td class="px-4 py-3 text-sm text-slate-600 dark:text-slate-300 font-mono">{org.slug}</td>
							<td class="px-4 py-3">
								<span
									class:list={[
										"inline-flex px-2 py-0.5 text-xs font-medium rounded",
										org.status === "active"
											? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300"
											: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
									]}
								>
									{org.status}
								</span>
							</td>
							<td class="px-4 py-3 text-sm text-slate-600 dark:text-slate-300">{org.plan}</td>
							<td class="px-4 py-3 text-sm text-slate-600 dark:text-slate-300 text-right">{org.memberCount}</td>
							<td class="px-4 py-3 text-sm text-slate-600 dark:text-slate-300">{org.billingStatus ?? "—"}</td>
							<td class="px-4 py-3">
								<div class="flex items-center gap-3">
									<a
										href="/app/admin/tenants/{org._id}"
										class="text-sm text-brand-600 hover:text-brand-700 dark:text-brand-400"
									>
										View
									</a>
									{#if canAssume}
										<button
											type="button"
											class="text-sm text-brand-600 hover:text-brand-700 disabled:opacity-50 dark:text-brand-400"
											aria-label={`Assume ${org.name}`}
											aria-busy={assumingId === org._id}
											disabled={assumingId !== null}
											onclick={() => assumeFromList(org)}
										>
											{assumingId === org._id ? "Switching…" : "Assume"}
										</button>
									{/if}
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if totalPages > 1}
			<div class="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
				<span>
					Showing {offset + 1}–{Math.min(offset + LIMIT, total)} of {total}
				</span>
				<div class="flex gap-2">
					<button
						type="button"
						disabled={page <= 1}
						onclick={() => goToPage(page - 1)}
						class="px-3 py-1 rounded border border-slate-300 dark:border-gray-600 disabled:opacity-50"
					>
						Previous
					</button>
					<button
						type="button"
						disabled={page >= totalPages}
						onclick={() => goToPage(page + 1)}
						class="btn btn--secondary btn--sm"
					>
						Next
					</button>
				</div>
			</div>
		{/if}
	{/if}

	{#if createOpen}
		<div
			class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
			role="dialog"
			aria-modal="true"
			aria-labelledby="create-tenant-title"
		>
			<div class="w-full max-w-md rounded-lg bg-white dark:bg-gray-900 shadow-xl p-5">
				<h2 id="create-tenant-title" class="text-lg font-semibold text-slate-900 dark:text-white">Create new tenant</h2>
				<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
					Create an organization and send an invite to the org admin email. They can accept and complete setup.
				</p>
				<form
					class="mt-4 space-y-4"
					onsubmit={(e) => { e.preventDefault(); submitCreate(); }}
				>
					<div>
						<label for="create-name" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Org name</label>
						<input
							id="create-name"
							type="text"
							bind:value={createName}
							oninput={syncSlugFromName}
							placeholder="Acme Corp"
							class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
						/>
					</div>
					<div>
						<label for="create-slug" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Slug</label>
						<input
							id="create-slug"
							type="text"
							bind:value={createSlug}
							placeholder="acme-corp"
							class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
						/>
						<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Lowercase letters, numbers, hyphens only.</p>
					</div>
					<div>
						<label for="create-plan" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Plan</label>
						<select
							id="create-plan"
							bind:value={createPlan}
							class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
						>
							{#each PLANS as p}
								<option value={p}>{p}</option>
							{/each}
						</select>
					</div>
					<div>
						<label for="create-email" class="block text-xs font-medium text-slate-500 dark:text-slate-400">Org Admin email</label>
						<input
							id="create-email"
							type="email"
							bind:value={createOwnerEmail}
							placeholder="admin@customer.com"
							class="mt-1 block w-full rounded-md border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
						/>
						<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Invite will be sent to this address (or they’ll be added as owner if they already have an account).</p>
					</div>
					{#if createError}
						<p class="text-sm text-red-600 dark:text-red-400">{createError}</p>
					{/if}
					<div class="flex justify-end gap-2 pt-2">
						<button
							type="button"
							disabled={createSubmitting}
							onclick={() => (createOpen = false)}
							class="btn btn--secondary btn--sm"
						>
							Cancel
						</button>
						<button aria-busy={createSubmitting}
							type="submit"
							disabled={createSubmitting}
							class="btn btn--primary btn--sm"
						>
							{createSubmitting ? "Creating…" : "Create tenant"}
						</button>
					</div>
				</form>
			</div>
		</div>
	{/if}
</div>
