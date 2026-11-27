<script lang="ts">
	import { authClient } from "../../lib/auth-client";
	import {
		getAuthState,
		initAuthState,
		refreshAuthState,
		seedAuthStateFromServer,
		type NavAuthUser,
	} from "../../lib/auth-state.svelte";

	interface Props {
		/** When true, layout is vertical (e.g. mobile menu). */
		vertical?: boolean;
		/** User from server-side session (SSR); ensures nav CTAs appear on first paint. */
		initialUser?: NavAuthUser | null;
	}
	let { vertical = false, initialUser = null }: Props = $props();

	seedAuthStateFromServer(initialUser);

	$effect(() => {
		initAuthState();
	});

	const authState = $derived(getAuthState());

	function getInitial(name: string): string {
		const parts = name.trim().split(/\s+/);
		if (parts.length >= 2) {
			return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
		}
		return name.trim().slice(0, 2).toUpperCase() || "?";
	}

	async function handleSignOut() {
		await authClient.signOut();
		refreshAuthState();
		window.location.href = "/";
	}
</script>

{#if authState.isPending}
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
{:else if authState.user}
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
			aria-label="Open your dashboard"
		>
			{#if authState.user.image}
				<img
					src={authState.user.image}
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
					{getInitial(authState.user.name ?? authState.user.email)}
				</span>
			{/if}
			<span class="truncate max-w-[10rem]">
				{authState.user.name?.trim() || "Dashboard"}
			</span>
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
