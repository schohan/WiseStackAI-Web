<script lang="ts">
	/** Invite token; component will POST accept then redirect to /app. */
	interface Props {
		token: string;
	}
	let { token }: Props = $props();

	let status = $state<"idle" | "accepting" | "done" | "error">("idle");
	let errorMessage = $state<string | null>(null);
	let started = false;

	$effect(() => {
		if (started || !token) return;
		started = true;
		status = "accepting";
		fetch(`/api/invites/${token}`, {
			method: "POST",
			credentials: "include",
			headers: { "Content-Type": "application/json" },
		})
			.then((res) => {
				if (res.ok) {
					status = "done";
					window.location.href = "/app";
				} else {
					return res.json().then((body) => {
						errorMessage = (body as { error?: string })?.error ?? "Failed to accept invite.";
						status = "error";
					});
				}
			})
			.catch(() => {
				errorMessage = "Network error. Please try again.";
				status = "error";
			});
	});
</script>

{#if status === "accepting" || status === "done"}
	<p class="text-slate-600 dark:text-slate-400">Accepting invite…</p>
	{#if status === "accepting"}
		<div class="mt-2 h-2 w-48 rounded-full bg-slate-200 dark:bg-gray-700 overflow-hidden" aria-hidden="true">
			<div class="h-full w-1/2 animate-pulse bg-brand-500 rounded-full"></div>
		</div>
	{/if}
{:else if status === "error"}
	<p class="text-danger text-sm">{errorMessage}</p>
	<a href="/app" class="btn btn--secondary mt-4">Go to Dashboard</a>
{/if}
