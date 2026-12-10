<script lang="ts">
	interface Props {
		orgId: string;
		memberId: string;
		memberName: string;
		onClose: () => void;
		onDone: (message: string) => void;
	}

	let { orgId, memberId, memberName, onClose, onDone }: Props = $props();

	let mode = $state<"set" | "link">("link");
	let newPassword = $state("");
	let confirmPassword = $state("");
	let loading = $state(false);
	let error = $state<string | null>(null);

	async function handleSubmit(e: Event) {
		e.preventDefault();
		error = null;

		if (mode === "set") {
			if (newPassword.length < 8) {
				error = "Password must be at least 8 characters.";
				return;
			}
			if (newPassword !== confirmPassword) {
				error = "Password and confirmation do not match.";
				return;
			}
		}

		loading = true;
		try {
			const res = await fetch(`/api/orgs/${orgId}/members/${memberId}/password`, {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(
					mode === "set" ? { mode, newPassword } : { mode },
				),
			});
			const data = (await res.json()) as { ok?: boolean; error?: string };
			if (!res.ok) {
				error = data.error ?? "Could not reset password.";
				return;
			}
			onDone(
				mode === "set"
					? `Password updated for ${memberName}. They were signed out and notified by email.`
					: `A reset link was sent to ${memberName}.`,
			);
		} catch (err) {
			error = err instanceof Error ? err.message : "Could not reset password.";
		} finally {
			loading = false;
		}
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div class="modal" onclick={onClose} role="presentation">
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div
		class="modal-panel max-w-md w-full"
		onclick={(e) => e.stopPropagation()}
		role="dialog"
		aria-modal="true"
		aria-labelledby="reset-password-title"
		tabindex="-1"
	>
		<form onsubmit={handleSubmit}>
			<div class="modal-body py-6">
				<h3 id="reset-password-title" class="text-lg font-semibold text-slate-900 dark:text-white mb-1">
					Reset password
				</h3>
				<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
					{memberName} signs in with a password. The email we send does not include the new password.
				</p>

				<fieldset class="space-y-2 mb-4">
					<legend class="text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">How to reset</legend>
					<label class="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
						<input type="radio" name="reset-mode" value="link" bind:group={mode} class="mt-1" />
						<span>Email a reset link so they choose the password</span>
					</label>
					<label class="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
						<input type="radio" name="reset-mode" value="set" bind:group={mode} class="mt-1" />
						<span>Set a new password now</span>
					</label>
				</fieldset>

				{#if mode === "set"}
					<div class="space-y-3">
						<div>
							<label class="form-label" for="admin-new-password">New password</label>
							<input
								id="admin-new-password"
								class="form-input"
								type="password"
								autocomplete="new-password"
								bind:value={newPassword}
								minlength={8}
								required
							/>
						</div>
						<div>
							<label class="form-label" for="admin-confirm-password">Confirm password</label>
							<input
								id="admin-confirm-password"
								class="form-input"
								type="password"
								autocomplete="new-password"
								bind:value={confirmPassword}
								minlength={8}
								required
							/>
						</div>
					</div>
				{/if}

				{#if error}
					<p class="mt-3 text-sm text-danger" role="alert">{error}</p>
				{/if}
			</div>
			<div class="modal-footer justify-end border-t border-slate-200 dark:border-gray-700 pt-4">
				<button type="button" class="btn btn--secondary" onclick={onClose} disabled={loading}>
					Cancel
				</button>
				<button aria-busy={loading} type="submit" class="btn btn--primary" disabled={loading}>
					{loading ? "Working..." : mode === "set" ? "Set password" : "Send reset link"}
				</button>
			</div>
		</form>
	</div>
</div>
