<script lang="ts">
	import AiDefaultsForm from "../settings/AiDefaultsForm.svelte";
	interface Props {
		userName: string;
	}

	interface InviteRow {
		email: string;
		role: string;
	}

	interface OrgResult {
		_id: string;
		name: string;
		slug: string;
	}

	const STEPS = ["Organization", "AI defaults", "Invite", "Get started"] as const;

	const INDUSTRIES = [
		"Technology",
		"Healthcare",
		"Finance",
		"Manufacturing",
		"Retail",
		"Education",
		"Government",
		"Media",
		"Other",
	];

	const TEAM_SIZES = ["1-10", "11-50", "51-200", "201-500", "500+"];

	const INVITE_ROLES = [
		{ value: "org_admin", label: "Org Admin" },
		{ value: "org_member", label: "Org Member" },
	];

	let { userName }: Props = $props();

	let currentStep = $state(0);
	let loading = $state(false);
	let error = $state<string | null>(null);

	// Step 1 state
	let orgName = $state("");
	let industry = $state("");
	let teamSize = $state("");

	// Step 2 state (Invite)
	let invites = $state<InviteRow[]>([{ email: "", role: "org_member" }]);

	// Results tracked across steps
	let createdOrg = $state<OrgResult | null>(null);
	let sentInvites = $state<string[]>([]);

	let step1Valid = $derived(orgName.trim().length > 0);
	let step2Valid = $derived(
		invites.some((inv) => inv.email.trim().length > 0 && inv.email.includes("@")),
	);

	let progressPercent = $derived(((currentStep + 1) / STEPS.length) * 100);

	function addInviteRow() {
		invites = [...invites, { email: "", role: "org_member" }];
	}

	function removeInviteRow(index: number) {
		invites = invites.filter((_, i) => i !== index);
		if (invites.length === 0) {
			invites = [{ email: "", role: "org_member" }];
		}
	}

	async function submitStep1() {
		if (!step1Valid) return;
		loading = true;
		error = null;

		try {
			const res = await fetch("/api/orgs", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: orgName.trim(),
					industry: industry || undefined,
					teamSize: teamSize || undefined,
				}),
			});

			const data = await res.json();
			if (!res.ok) {
				error = data.error ?? "Failed to create organization";
				return;
			}

			createdOrg = { _id: data._id, name: data.name, slug: data.slug };
			currentStep = 1; // Go to AI defaults step
		} catch {
			error = "Network error. Please try again.";
		} finally {
			loading = false;
		}
	}

	async function submitStep2() {
		if (!createdOrg) return;
		loading = true;
		error = null;

		const validInvites = invites.filter(
			(inv) => inv.email.trim().length > 0 && inv.email.includes("@"),
		);

		if (validInvites.length === 0) {
			skipStep();
			return;
		}

		const succeeded: string[] = [];
		const errors: string[] = [];

		for (const inv of validInvites) {
			try {
				const res = await fetch(`/api/orgs/${createdOrg._id}/invites`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						email: inv.email.trim(),
						role: inv.role,
					}),
				});

				if (res.ok) {
					succeeded.push(inv.email.trim());
				} else {
					const data = await res.json();
					errors.push(`${inv.email}: ${data.error ?? "failed"}`);
				}
			} catch {
				errors.push(`${inv.email}: network error`);
			}
		}

		sentInvites = succeeded;
		if (errors.length > 0 && succeeded.length === 0) {
			error = errors.join("; ");
			loading = false;
			return;
		}
		if (errors.length > 0) {
			error = `Some invites failed: ${errors.join("; ")}`;
		}

		currentStep = 3; // Done
		loading = false;
	}

	function skipStep() {
		error = null;
		currentStep++;
	}

	function goToDashboard() {
		window.location.href = "/app/projects";
	}

	function goToProjects() {
		window.location.href = "/app/projects";
	}
</script>

<div class="mx-auto max-w-2xl">
	<!-- Header -->
	<div class="mb-8 text-center">
		<h1 class="text-2xl font-bold text-slate-900 dark:text-white">
			Welcome, {userName}
		</h1>
		<p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
			Let's set up your organization in a few quick steps.
		</p>
	</div>

	<!-- Progress bar -->
	<div class="mb-8">
		<div class="mb-3 flex justify-between">
			{#each STEPS as step, i}
				<div class="flex flex-col items-center gap-1">
					<div
						class="flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold transition-colors
							{i < currentStep
							? 'bg-brand-600 text-white'
							: i === currentStep
								? 'bg-brand-100 text-brand-700 ring-2 ring-brand-600 dark:bg-brand-950 dark:text-brand-300'
								: 'bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-slate-500'}"
					>
						{#if i < currentStep}
							<svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" />
							</svg>
						{:else}
							{i + 1}
						{/if}
					</div>
					<span
						class="text-xs font-medium
							{i <= currentStep
							? 'text-slate-700 dark:text-slate-300'
							: 'text-slate-400 dark:text-slate-500'}"
					>
						{step}
					</span>
				</div>
			{/each}
		</div>
		<div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800">
			<div
				class="h-full rounded-full bg-brand-600 transition-all duration-300"
				style="width: {progressPercent}%"
			></div>
		</div>
	</div>

	<!-- Error banner -->
	{#if error}
		<div class="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
			{error}
		</div>
	{/if}

	<!-- Step content -->
	<div class="card">
		<!-- Step 1: Organization Profile -->
		{#if currentStep === 0}
			<div class="card-header">
				<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Organization Profile</h2>
				<p class="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
					Create your project. You can name it anything — a company, a project, or your name if you're working solo.
				</p>
			</div>
			<div class="card-body space-y-5">
				<div class="form-group">
					<label for="org-name" class="form-label">
						Organization Name <span class="text-danger">*</span>
					</label>
					<p class="mb-1.5 text-xs text-slate-500 dark:text-slate-400">
						Use any name you like (e.g. "Acme Inc", "My ML Project", or "Jane Smith" for personal use).
					</p>
					<input
						id="org-name"
						type="text"
						class="form-input"
						placeholder="e.g. Acme AI Labs, My Project, or your name"
						bind:value={orgName}
					/>
				</div>

				<div class="form-group">
					<label for="industry" class="form-label">Industry</label>
					<select id="industry" class="form-select" bind:value={industry}>
						<option value="">Select industry…</option>
						{#each INDUSTRIES as ind}
							<option value={ind}>{ind}</option>
						{/each}
					</select>
				</div>

				<div class="form-group">
					<label for="team-size" class="form-label">Team Size</label>
					<select id="team-size" class="form-select" bind:value={teamSize}>
						<option value="">Select team size…</option>
						{#each TEAM_SIZES as size}
							<option value={size}>{size}</option>
						{/each}
					</select>
				</div>

				<div class="flex justify-end pt-2">
					<button aria-busy={loading}
						class="btn btn--primary"
						disabled={!step1Valid || loading}
						onclick={submitStep1}
					>
						{#if loading}
							Creating…
						{:else}
							Create Organization
						{/if}
					</button>
				</div>
			</div>

		<!-- Step 3: Invite Members -->
		{:else if currentStep === 1 && createdOrg}
			<!-- Step 2: AI defaults -->
			<div class="space-y-4">
				<div>
					<h2 class="text-lg font-semibold text-slate-900 dark:text-white">AI defaults</h2>
					<p class="text-sm text-slate-600 dark:text-slate-400">
						The models that draft test cases and generate datasets for you, and how much they may spend.
						The defaults work as they are.
					</p>
				</div>
				<AiDefaultsForm orgId={createdOrg._id} mode="onboarding" oncontinue={() => (currentStep = 2)} />
			</div>
		{:else if currentStep === 2}
			<div class="card-header">
				<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Invite Members</h2>
				<p class="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
					Invite colleagues to join your organization.
				</p>
			</div>
			<div class="card-body space-y-4">
				{#each invites as invite, i}
					<div class="flex items-start gap-3">
						<div class="flex-1">
							<input
								type="email"
								class="form-input"
								placeholder="colleague@company.com"
								bind:value={invite.email}
							/>
						</div>
						<div class="w-40">
							<select class="form-select" bind:value={invite.role}>
								{#each INVITE_ROLES as role}
									<option value={role.value}>{role.label}</option>
								{/each}
							</select>
						</div>
						<button
							class="mt-1.5 text-slate-400 hover:text-danger transition-colors"
							onclick={() => removeInviteRow(i)}
							aria-label="Remove invite"
						>
							<svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
							</svg>
						</button>
					</div>
				{/each}

				<button
					class="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-500 transition-colors"
					onclick={addInviteRow}
				>
					<svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
					</svg>
					Add another
				</button>

				<div class="flex justify-between pt-2">
					<button class="btn btn--ghost" onclick={() => skipStep()}>
						Skip
					</button>
					<button aria-busy={loading}
						class="btn btn--primary"
						disabled={!step2Valid || loading}
						onclick={submitStep2}
					>
						{#if loading}
							Sending…
						{:else}
							Send Invites
						{/if}
					</button>
				</div>
			</div>

		<!-- Step 3: Confirmation -->
		{:else if currentStep === 3}
			<div class="card-body py-8 text-center">
				<div class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/40">
					<svg class="h-7 w-7 text-emerald-600 dark:text-emerald-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" />
					</svg>
				</div>
				<h2 class="text-xl font-bold text-slate-900 dark:text-white">You're all set!</h2>
				<p class="mt-2 text-sm text-slate-500 dark:text-slate-400">
					Your organization includes <strong>1,000 free credits</strong> — enough to run your first benchmarks.
					No credit card required.
				</p>

				<div class="mx-auto mt-6 max-w-sm space-y-3 text-left">
					{#if createdOrg}
						<div class="flex items-center gap-3 rounded-lg bg-slate-50 px-4 py-3 dark:bg-gray-900">
							<svg class="h-5 w-5 shrink-0 text-brand-600" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" d="M3.75 21h16.5M4.5 3h15M5.25 3v18m13.5-18v18M9 6.75h1.5m-1.5 3h1.5m-1.5 3h1.5m3-6H15m-1.5 3H15m-1.5 3H15M9 21v-3.375c0-.621.504-1.125 1.125-1.125h3.75c.621 0 1.125.504 1.125 1.125V21" />
							</svg>
							<div>
								<p class="text-sm font-medium text-slate-900 dark:text-white">{createdOrg.name}</p>
								<p class="text-xs text-slate-500 dark:text-slate-400">Organization created</p>
							</div>
						</div>
					{/if}
					{#if sentInvites.length > 0}
						<div class="flex items-center gap-3 rounded-lg bg-slate-50 px-4 py-3 dark:bg-gray-900">
							<svg class="h-5 w-5 shrink-0 text-brand-600" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
							</svg>
							<div>
								<p class="text-sm font-medium text-slate-900 dark:text-white">
									{sentInvites.length} invite{sentInvites.length === 1 ? "" : "s"} sent
								</p>
								<p class="text-xs text-slate-500 dark:text-slate-400">
									{sentInvites.join(", ")}
								</p>
							</div>
						</div>
					{/if}
				</div>

				<button class="btn btn--primary mt-8" onclick={goToProjects}>
					Run your first benchmark
				</button>
				<button class="btn btn--ghost mt-3 text-sm" onclick={goToDashboard}>
					Go to dashboard
				</button>
			</div>
		{/if}
	</div>
</div>
