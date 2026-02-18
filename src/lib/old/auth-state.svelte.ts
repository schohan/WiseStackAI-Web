import { authClient } from "./auth-client";

/**
 * A Svelte 5 reactive wrapper for the Better-Auth session.
 * This allows components to react to authentication changes globally.
 */
class AuthState {
    session = $state<any>(null);
    user = $derived(this.session?.user || null);
    isLoggedIn = $derived(!!this.session);
    isLoading = $state(true);

    constructor() {
        this.refresh();
    }

    async refresh() {
        this.isLoading = true;
        try {
            const { data } = await authClient.useSession();
            this.session = data;
        } catch (error) {
            console.error("Failed to fetch session:", error);
            this.session = null;
        } finally {
            this.isLoading = false;
        }
    }

    async logout() {
        await authClient.signOut();
        this.session = null;
        window.location.href = "/";
    }
}

export const auth = new AuthState();
