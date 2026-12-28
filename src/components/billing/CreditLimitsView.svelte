<script lang="ts">
	/** Settings → Credit limits: how many credits each role, project and person may use in a month. */
	import { onMount, tick } from "svelte";
	import SettingsSection from "../ui/SettingsSection.svelte";
	import CreditRequests from "./CreditRequests.svelte";
	import CreditLimitDialog, { type LimitTarget } from "./CreditLimitDialog.svelte";
	import { formatRoleName } from "../../lib/format-role-name";
	import { billingRequest } from "../../lib/features/billing/workflows/accounts/billing-client";
	import type { CreditLimitsOverview } from "../../lib/features/billing/workflows/accounts/credit-limit-settings";

	interface Props {
		orgId: string;
	}

	let { orgId }: Props = $props();

	let data = $state<CreditLimitsOverview | null>(null);
	let loadError = $state<string | null>(null);
	let target = $state<LimitTarget | null>(null);
	let dialogOpen = $state(false);
	let saved = $state<string | null>(null);
	let search = $state("");

	const SHOW_SEARCH_FROM = 10;
	const SOURCES = { own: "Own limit", role: "From their role", none: "", admin: "Admin" } as const;

	const people = $derived.by(() => {
		const query = search.trim().toLowerCase();
		return (data?.people ?? []).filter((person) => `${person.name} ${person.email}`.toLowerCase().includes(query));
	});

	async function load() {
		loadError = null;
		try {
			data = await billingRequest<CreditLimitsOverview>(orgId, "/limits", "Could not load credit limits");
		} catch (err) {
			loadError = err instanceof Error ? err.message : "Could not load credit limits";
		}
	}

	onMount(() => {
		// A link to one section, e.g. from a notice, finds it once it is there.
		void load().then(tick).then(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView());
	});

	function edit(next: LimitTarget) {
		saved = null;
		target = next;
		dialogOpen = true;
	}

	const count = (value: number) => value.toLocaleString();
	const fill = (used: number, limit: number) =>
		used >= limit ? "meter-fill--danger" : used >= limit * 0.8 ? "meter-fill--warning" : "";
</script>

{#snippet usage(used: number, base: number | null, raise: number)}
	{@const limit = base === null ? null : base + raise}
	<p class="text-sm tabular-nums text-ink">
		{count(used)}{limit === null ? " used" : ` of ${count(limit)} used`}
		{#if base !== null && raise > 0}<span class="text-ink-muted">· {count(raise)} added this month</span>{/if}
	</p>
	{#if limit !== null}
		<span class="meter mt-1 block max-w-48" aria-hidden="true">
			<span class="meter-fill {fill(used, limit)}" style="width: {Math.min(100, (used / limit) * 100)}%"></span>
		</span>
	{/if}
{/snippet}

{#snippet change(next: LimitTarget)}
	<button type="button" class="btn btn--secondary btn--sm shrink-0" onclick={() => edit(next)}>
		{next.set ? "Change" : "Set limit"}<span class="sr-only"> for {next.name}</span>
	</button>
{/snippet}

{#if loadError}
	<div class="notice notice--danger" role="alert">
		{loadError} <button type="button" class="link" onclick={load}>Retry</button>
	</div>
{:else if !data}
	<p class="text-sm text-ink-muted" role="status">Loading credit limits…</p>
{:else}
	<div class="space-y-5">
		<p class="text-sm text-ink-muted" role="status">
			{#if saved}
				{saved}
			{:else}
				Your organization has {count(data.balance)} credits. Limits start again on the first of each month (UTC).
			{/if}
		</p>

		<SettingsSection id="requests" title="Requests" description="Members ask here when a limit or the balance stops them. An approval lasts until the end of the month.">
			<CreditRequests
				{orgId}
				{data}
				ondecided={(next, message) => {
					data = next;
					saved = message;
				}}
			/>
		</SettingsSection>

		<SettingsSection id="role-limits" title="By role" description="Each person with the role can use this much. With several roles, the highest counts, and a role with no limit means no limit.">
			<ul class="divide-y divide-line">
				{#each data.roles as role (role.id)}
					<li class="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
						<div class="min-w-0">
							<p class="text-sm font-medium text-ink">{formatRoleName(role.name)}</p>
							<p class="text-sm text-ink-muted">{role.limit === null ? "No limit" : `${count(role.limit)} credits a month each`}</p>
						</div>
						{@render change({ scope: "role", id: role.id, name: formatRoleName(role.name), limit: role.limit, set: role.limit !== null })}
					</li>
				{/each}
			</ul>
		</SettingsSection>

		<SettingsSection id="project-limits" title="By project" description="Shared by everyone who works in the project, organization admins too.">
			{#if data.projects.length === 0}
				<p class="text-sm text-ink-muted">No projects yet.</p>
			{:else}
				<ul class="divide-y divide-line">
					{#each data.projects as project (project.id)}
						<li class="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
							<div class="min-w-0 flex-1">
								<p class="text-sm font-medium text-ink wrap-anywhere">{project.name}</p>
								{@render usage(project.used, project.limit, project.raise)}
							</div>
							{@render change({ scope: "project", id: project.id, name: project.name, limit: project.limit, set: project.limit !== null })}
						</li>
					{/each}
				</ul>
			{/if}
		</SettingsSection>

		<SettingsSection id="person-limits" title="By person" description="A person's own limit replaces what their role gives. Organization admins have none.">
			{#if data.people.length >= SHOW_SEARCH_FROM}
				<input class="form-input mb-3" type="search" placeholder="Search people" aria-label="Search people" bind:value={search} />
			{/if}
			<ul class="divide-y divide-line">
				{#each people as person (person.id)}
					<li class="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
						<div class="min-w-0 flex-1">
							<p class="flex flex-wrap items-center gap-x-2 text-sm font-medium text-ink">
								<span class="wrap-anywhere">{person.name}</span>
								{#if SOURCES[person.source]}<span class="badge badge--neutral">{SOURCES[person.source]}</span>{/if}
							</p>
							<p class="text-xs text-ink-muted wrap-anywhere">
								{[person.email !== person.name && person.email, ...person.roles.map(formatRoleName)].filter(Boolean).join(" · ")}
							</p>
							{@render usage(person.used, person.limit, person.raise)}
						</div>
						{#if person.source !== "admin"}
							{@render change({ scope: "user", id: person.id, name: person.name, limit: person.limit, set: person.source === "own" })}
						{/if}
					</li>
				{:else}
					<li class="text-sm text-ink-muted">No one matches.</li>
				{/each}
			</ul>
		</SettingsSection>
	</div>

	<CreditLimitDialog
		bind:open={dialogOpen}
		{orgId}
		{target}
		onsaved={(next, message) => {
			data = next;
			saved = message;
		}}
	/>
{/if}
