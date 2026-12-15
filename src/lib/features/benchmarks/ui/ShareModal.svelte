<script lang="ts">
	interface Member {
		userId: string;
		name: string;
		email: string;
		role: string;
	}

	interface SharedEntry {
		userId: string;
		sharedAt: string;
		sharedBy: string;
	}

	interface Props {
		orgId: string;
		benchmarkId: string;
		onclose: () => void;
		onsuccess: () => void;
	}

	let { orgId, benchmarkId, onclose, onsuccess }: Props = $props();

	let members = $state<Member[]>([]);
	let sharedWith = $state<SharedEntry[]>([]);
	let selectedUserIds = $state<Set<string>>(new Set());
	let search = $state("");
	let loading = $state(true);
	let submitting = $state(false);
	let error = $state<string | null>(null);
	let success = $state(false);

	let alreadySharedIds = $derived(new Set(sharedWith.map((s) => s.userId)));

	let availableMembers = $derived(
		members.filter(
			(m) =>
				!alreadySharedIds.has(m.userId) &&
				(m.name.toLowerCase().includes(search.toLowerCase()) ||
					m.email.toLowerCase().includes(search.toLowerCase())),
		),
	);

	async function fetchData() {
		loading = true;
		error = null;

		try {
			const [membersRes, sharedRes] = await Promise.all([
				fetch(`/api/orgs/${orgId}/members`),
				fetch(`/api/orgs/${orgId}/benchmarks/${benchmarkId}/share`),
			]);

			if (membersRes.ok) {
				const data = (await membersRes.json()) as { members: Member[] };
				members = data.members;
			}

			if (sharedRes.ok) {
				const data = (await sharedRes.json()) as { sharedWith: SharedEntry[] };
				sharedWith = data.sharedWith;
			}
		} catch {
			error = "Failed to load data";
		} finally {
			loading = false;
		}
	}

	function toggleUser(userId: string) {
		const next = new Set(selectedUserIds);
		if (next.has(userId)) {
			next.delete(userId);
		} else {
			next.add(userId);
		}
		selectedUserIds = next;
	}

	async function handleShare() {
		if (selectedUserIds.size === 0) return;

		submitting = true;
		error = null;

		try {
			const res = await fetch(
				`/api/orgs/${orgId}/benchmarks/${benchmarkId}/share`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ userIds: [...selectedUserIds] }),
				},
			);

			if (!res.ok) {
				const data = (await res.json().catch(() => ({}))) as Record<string, string>;
				throw new Error(data.error ?? `Failed to share (HTTP ${res.status})`);
			}

			const data = (await res.json()) as { sharedWith: SharedEntry[] };
			sharedWith = data.sharedWith;
			selectedUserIds = new Set();
			success = true;
			setTimeout(() => onsuccess(), 1200);
		} catch (err) {
			error = err instanceof Error ? err.message : "Failed to share benchmark";
		} finally {
			submitting = false;
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === "Escape") onclose();
	}

	function formatDate(dateStr: string): string {
		return new Date(dateStr).toLocaleDateString("en-US", {
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	}

	function getMemberName(userId: string): string {
		const member = members.find((m) => m.userId === userId);
		return member?.name ?? member?.email ?? userId.slice(-6);
	}

	$effect(() => {
		fetchData();
	});
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div class="modal" onclick={onclose} role="presentation">
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div class="modal-panel" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Share benchmark" tabindex="-1">
		<div class="modal-header">
			<h2 class="text-lg font-semibold text-slate-900 dark:text-white">Share Benchmark</h2>
			<button
				class="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-md"
				onclick={onclose}
				aria-label="Close"
			>
				<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		</div>

		<div class="modal-body space-y-4">
			{#if success}
				<div class="rounded-md bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 p-3">
					<p class="text-sm text-emerald-800 dark:text-emerald-200">
						Benchmark shared successfully
					</p>
				</div>
			{/if}

			{#if error}
				<div class="rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3">
					<p class="text-sm text-red-800 dark:text-red-200">{error}</p>
				</div>
			{/if}

			{#if loading}
				<div class="flex justify-center py-6">
					<div class="w-6 h-6 rounded-full border-2 border-primary border-t-transparent animate-spin"></div>
				</div>
			{:else}
				<!-- Already shared -->
				{#if sharedWith.length > 0}
					<div>
						<h3 class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
							Already shared with
						</h3>
						<div class="space-y-1.5">
							{#each sharedWith as entry (entry.userId)}
								<div class="flex items-center justify-between py-1.5 px-2 rounded bg-slate-50 dark:bg-gray-800/50">
									<span class="text-sm text-slate-700 dark:text-slate-300">
										{getMemberName(entry.userId)}
									</span>
									<span class="text-xs text-slate-400">
										{formatDate(entry.sharedAt)}
									</span>
								</div>
							{/each}
						</div>
					</div>
				{/if}

				<!-- Search and select members -->
				<div>
					<h3 class="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
						Share with members
					</h3>
					<input
						type="text"
						class="form-input text-sm mb-2"
						placeholder="Search members..."
						bind:value={search}
						disabled={submitting || success}
					/>

					{#if availableMembers.length === 0}
						<p class="text-sm text-slate-400 dark:text-slate-500 py-2 text-center">
							{search ? "No matching members found" : "All members already have access"}
						</p>
					{:else}
						<div class="max-h-48 overflow-y-auto border border-slate-200 dark:border-gray-700 rounded-md divide-y divide-slate-100 dark:divide-gray-700">
							{#each availableMembers as member (member.userId)}
								<label class="flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-gray-800/50 cursor-pointer">
									<input
										type="checkbox"
										class="rounded border-slate-300 dark:border-gray-600 text-primary focus:ring-primary"
										checked={selectedUserIds.has(member.userId)}
										onchange={() => toggleUser(member.userId)}
										disabled={submitting || success}
									/>
									<div class="min-w-0 flex-1">
										<p class="text-sm font-medium text-slate-900 dark:text-white truncate">
											{member.name}
										</p>
										<p class="text-xs text-slate-500 dark:text-slate-400 truncate">
											{member.email}
										</p>
									</div>
									<span class="text-xs text-slate-400 capitalize shrink-0">
										{member.role}
									</span>
								</label>
							{/each}
						</div>
					{/if}
				</div>
			{/if}
		</div>

		<div class="modal-footer">
			<button
				type="button"
				class="btn btn--secondary"
				onclick={onclose}
				disabled={submitting}
			>
				Cancel
			</button>
			<button aria-busy={submitting}
				type="button"
				class="btn btn--primary"
				onclick={handleShare}
				disabled={submitting || success || selectedUserIds.size === 0}
			>
				{#if submitting}
					Sharing...
				{:else}
					Share with {selectedUserIds.size} {selectedUserIds.size === 1 ? "member" : "members"}
				{/if}
			</button>
		</div>
	</div>
</div>
