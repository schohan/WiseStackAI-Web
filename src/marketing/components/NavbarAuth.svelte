<script lang="ts">
	import { authClient } from "../../lib/auth-client";

	interface SessionUser {
		name: string;
		email: string;
		image?: string | null;
	}

	let session = $state<{ user: SessionUser } | null>(null);
	let loading = $state(true);

	interface Props {
		/** When true, layout is vertical (e.g. mobile menu). */
		vertical?: boolean;
	}
	let { vertical = false }: Props = $props();

	$effect(() => {
		authClient.getSession()
			.then((res) => {
				session = res.data ?? null;
			})
			.catch(() => {
				session = null;
			})
			.finally(() => {
				loading = false;
			});
	});

	function getInitial(name: string): string {
		const parts = name.trim().split(/\s+/);
		if (parts.length >= 2) {
			return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
		}
		return name.trim().slice(0, 2).toUpperCase() || "?";
	}

	async function handleSignOut() {
		await authClient.signOut();
		window.location.href = "/";
	}
</script>

{#if loading}
	<!-- Skeleton to avoid layout shift -->
	<div
		class="flex items-center gap-4 min-h-10"
		class:flex-col={vertical}
		class:items-stretch={vertical}
		aria-hidden="true"
	>
		<span class="invisible text-sm px-4 py-2">Log in</span>
		<span class="invisible btn btn--primary text-sm px-4 py-2">Get Started Free</span>
	</div>
{:else if session?.user}
	<div
		class="flex items-center gap-4"
		class:flex-col={vertical}
		class:items-stretch={vertical}
	>
		<a
			href="/app"
			class="btn btn--primary text-sm px-4 py-2 inline-flex items-center gap-2"
			class:w-full={vertical}
			class:justify-center={vertical}
		>
			{#if session.user.image}
				<img
					src={session.user.image}
					alt=""
					class="w-6 h-6 rounded-full shrink-0"
					width="24"
					height="24"
				/>
			{:else}
				<span
					class="w-6 h-6 rounded-full bg-brand-200 dark:bg-brand-800 text-brand-700 dark:text-brand-200 text-xs font-medium flex items-center justify-center shrink-0"
					aria-hidden="true"
				>
					{getInitial(session.user.name ?? session.user.email)}
				</span>
			{/if}
			Go to Dashboard
		</a>
		<button
			type="button"
			class="mkt-nav-link text-sm px-4 py-2 rounded-button hover:bg-slate-100 dark:hover:bg-gray-800"
			class:w-full={vertical}
			class:text-center={vertical}
			onclick={handleSignOut}
		>
			Sign out
		</button>
	</div>
{:else}
	<div
		class="flex items-center gap-4"
		class:flex-col={vertical}
		class:items-stretch={vertical}
	>
		<a
			href="/login"
			class="mkt-nav-link"
			class:block={vertical}
			class:py-3={vertical}
			class:px-3={vertical}
			class:rounded-lg={vertical}
			class:text-center={vertical}
			class:text-base={vertical}
			class:hover:bg-slate-50={vertical}
			class:dark:hover:bg-gray-800={vertical}
		>
			Log in
		</a>
		<a
			href="/register"
			class="btn btn--primary text-sm px-4 py-2"
			class:w-full={vertical}
			class:text-center={vertical}
		>
			Get Started Free
		</a>
	</div>
{/if}
