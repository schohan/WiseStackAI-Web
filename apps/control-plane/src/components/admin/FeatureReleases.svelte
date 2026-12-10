<script lang="ts">
	type ReleaseMode = "off" | "selected" | "all" | "inherit";

	interface Tenant {
		id: string;
		name: string;
		slug: string;
	}

	interface FeatureRelease {
		key: string;
		label: string;
		kind: "plan" | "release";
		mode: ReleaseMode;
		tenantIds: string[];
		tenants: Tenant[];
	}

	interface OrgHit {
		_id: string;
		name: string;
		slug: string;
	}

	let features = $state<FeatureRelease[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let savingKey = $state<string | null>(null);
	let searchQuery = $state<Record<string, string>>({});
	let searchHits = $state<Record<string, OrgHit[]>>({});
	let searchingKey = $state<string | null>(null);

	const modesFor = (feature: FeatureRelease): { id: ReleaseMode; label: string }[] => {
		const choices: { id: ReleaseMode; label: string }[] = [
			{ id: "off", label: "Off" },
			{ id: "selected", label: "Selected tenants" },
			{ id: "all", label: "All tenants" },
		];
		if (feature.kind === "plan") {
			return [{ id: "inherit", label: "Plan default" }, ...choices];
		}
		return choices;
	};

	function tenantCountLabel(feature: FeatureRelease): string {
		const count = feature.tenantIds.length;
		if (count === 1) return "1 tenant";
		return `${count} tenants`;
	}

	async function load() {
		loading = true;
		error = null;
		try {
			const res = await fetch("/api/admin/features", { credentials: "include" });
			const data = (await res.json().catch(() => ({}))) as { features?: FeatureRelease[]; error?: string };
			if (!res.ok) throw new Error(data.error ?? "Failed to load features");
			features = data.features ?? [];
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to load features";
		} finally {
			loading = false;
		}
	}

	function setMode(key: string, mode: ReleaseMode) {
		features = features.map((feature) => (feature.key === key ? { ...feature, mode } : feature));
	}

	function removeTenant(key: string, tenantId: string) {
		features = features.map((feature) => {
			if (feature.key !== key) return feature;
			return {
				...feature,
				tenantIds: feature.tenantIds.filter((id) => id !== tenantId),
				tenants: feature.tenants.filter((tenant) => tenant.id !== tenantId),
			};
		});
	}

	function addTenant(key: string, hit: OrgHit) {
		features = features.map((feature) => {
			if (feature.key !== key || feature.tenantIds.includes(hit._id)) return feature;
			return {
				...feature,
				tenantIds: [...feature.tenantIds, hit._id],
				tenants: [...feature.tenants, { id: hit._id, name: hit.name, slug: hit.slug }],
			};
		});
		searchQuery = { ...searchQuery, [key]: "" };
		searchHits = { ...searchHits, [key]: [] };
	}

	async function searchTenants(key: string) {
		const query = (searchQuery[key] ?? "").trim();
		if (query.length < 1) {
			searchHits = { ...searchHits, [key]: [] };
			return;
		}
		searchingKey = key;
		try {
			const res = await fetch(
				`/api/admin/organizations?search=${encodeURIComponent(query)}&limit=8`,
				{ credentials: "include" },
			);
			const data = (await res.json().catch(() => ({}))) as { organizations?: OrgHit[] };
			if (!res.ok) return;
			const feature = features.find((entry) => entry.key === key);
			const taken = new Set(feature?.tenantIds ?? []);
			searchHits = {
				...searchHits,
				[key]: (data.organizations ?? []).filter((org) => !taken.has(org._id)),
			};
		} finally {
			searchingKey = null;
		}
	}

	async function save(feature: FeatureRelease) {
		savingKey = feature.key;
		error = null;
		try {
			const res = await fetch("/api/admin/features", {
				method: "PUT",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					key: feature.key,
					mode: feature.mode,
					tenantIds: feature.tenantIds,
				}),
			});
			const data = (await res.json().catch(() => ({}))) as {
				feature?: FeatureRelease;
				error?: string;
			};
			if (!res.ok || !data.feature) {
				throw new Error(data.error ?? "Failed to save feature");
			}
			features = features.map((entry) => (entry.key === feature.key ? data.feature! : entry));
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to save feature";
		} finally {
			savingKey = null;
		}
	}

	$effect(() => {
		void load();
	});
</script>

<div class="space-y-4">
	<p class="text-sm text-slate-600 dark:text-slate-400">
		Every feature is on for every plan by default; credits gate paid actions. Release features
		(today only drift monitoring) start off for every tenant. Choose selected tenants for a canary, or all tenants
		when the feature is ready. Saving a selected list turns the feature on for those tenants and
		clears an older force-off. A force set afterward on the tenant page still applies.
	</p>

	{#if error}
		<p class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300" role="alert">
			{error}
		</p>
	{/if}

	{#if loading}
		<p class="text-sm text-slate-500 dark:text-slate-400">Loading features…</p>
	{:else}
		<ul class="space-y-3">
			{#each features as feature (feature.key)}
				<li class="rounded-lg border border-slate-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
					<div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
						<div class="min-w-0">
							<div class="flex flex-wrap items-center gap-2">
								<h2 class="text-sm font-semibold text-slate-900 dark:text-white">{feature.label}</h2>
								<span class="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-300">
									{feature.kind === "release" ? "Release" : "Plan"}
								</span>
							</div>
							<p class="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">{feature.key}</p>
						</div>
						<div class="flex flex-wrap gap-1" role="group" aria-label="{feature.label} availability">
							{#each modesFor(feature) as option (option.id)}
								<button
									type="button"
									aria-pressed={feature.mode === option.id}
									onclick={() => setMode(feature.key, option.id)}
									class="rounded-md px-2.5 py-1 text-xs font-medium {feature.mode === option.id
										? 'bg-brand-600 text-white'
										: 'border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-gray-600 dark:text-slate-200 dark:hover:bg-gray-800'}"
								>
									{option.label}
								</button>
							{/each}
						</div>
					</div>

					{#if feature.mode === "selected"}
						<div class="mt-4 space-y-2">
							<p class="text-xs text-slate-500 dark:text-slate-400">{tenantCountLabel(feature)}</p>
							{#if feature.tenants.length > 0}
								<ul class="flex flex-wrap gap-2">
									{#each feature.tenants as tenant (tenant.id)}
										<li class="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 dark:border-gray-700 dark:bg-gray-800 dark:text-slate-100">
											<span>{tenant.name}</span>
											<span class="font-mono text-slate-500">{tenant.slug}</span>
											<button
												type="button"
												class="text-slate-500 hover:text-slate-900 dark:hover:text-white"
												aria-label="Remove {tenant.name}"
												onclick={() => removeTenant(feature.key, tenant.id)}
											>
												×
											</button>
										</li>
									{/each}
								</ul>
							{:else}
								<p class="text-sm text-slate-500 dark:text-slate-400">No tenants selected. The feature stays off.</p>
							{/if}
							<form
								class="flex flex-col gap-2 sm:flex-row"
								onsubmit={(event) => {
									event.preventDefault();
									void searchTenants(feature.key);
								}}
							>
								<input
									type="search"
									class="form-input w-full sm:max-w-sm"
									placeholder="Search tenants by name or slug"
									aria-label="Search tenants for {feature.label}"
									value={searchQuery[feature.key] ?? ""}
									oninput={(event) => {
										searchQuery = {
											...searchQuery,
											[feature.key]: (event.currentTarget as HTMLInputElement).value,
										};
									}}
								/>
								<button aria-busy={searchingKey === feature.key} type="submit" class="btn btn--secondary" disabled={searchingKey === feature.key}>
									{searchingKey === feature.key ? "Searching…" : "Search"}
								</button>
							</form>
							{#if (searchHits[feature.key] ?? []).length > 0}
								<ul class="max-w-sm divide-y divide-slate-200 rounded-md border border-slate-200 dark:divide-gray-700 dark:border-gray-700">
									{#each searchHits[feature.key] as hit (hit._id)}
										<li>
											<button
												type="button"
												class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-gray-800"
												onclick={() => addTenant(feature.key, hit)}
											>
												<span class="text-slate-900 dark:text-white">{hit.name}</span>
												<span class="font-mono text-xs text-slate-500">{hit.slug}</span>
											</button>
										</li>
									{/each}
								</ul>
							{/if}
						</div>
					{:else if feature.mode === "all"}
						<p class="mt-3 text-sm text-slate-600 dark:text-slate-400">On for every tenant, on any plan.</p>
					{:else if feature.mode === "inherit"}
						<p class="mt-3 text-sm text-slate-600 dark:text-slate-400">Follows each tenant’s plan (on by default).</p>
					{:else}
						<p class="mt-3 text-sm text-slate-600 dark:text-slate-400">Off for every tenant.</p>
					{/if}

					<div class="mt-4">
						<button aria-busy={savingKey === feature.key}
							type="button"
							class="btn btn--primary"
							disabled={savingKey === feature.key}
							onclick={() => save(feature)}
						>
							{savingKey === feature.key ? "Saving…" : "Save"}
						</button>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>
