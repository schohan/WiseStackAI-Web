<script>
  import LoginModal from "./LoginModal.svelte";
  import { auth } from "../lib/auth-state.svelte";

  let isOpen = $state(false);
  let isLoginModalOpen = $state(false);
  let isProfileOpen = $state(false);

  function toggleMenu() {
    isOpen = !isOpen;
  }

  function openLoginModal() {
    isLoginModalOpen = true;
  }

  function toggleProfile() {
    isProfileOpen = !isProfileOpen;
  }

  async function handleLogout() {
    await auth.logout();
    isProfileOpen = false;
  }
</script>

<nav
  class="bg-white border-b border-gray-100 dark:bg-gray-900 dark:border-gray-800"
>
  <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
    <div class="flex justify-between h-16">
      <div class="flex">
        <div class="shrink-0 flex items-center">
          <a href="/" class="text-xl font-bold text-gray-900 dark:text-white"
            >AI Stack Pilot</a
          >
        </div>
        <div class="hidden sm:ml-6 sm:flex sm:space-x-8">
          <a
            href="/features"
            class="border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:text-gray-300 dark:hover:text-white inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
            >features</a
          >
          <a
            href="/pricing"
            class="border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:text-gray-300 dark:hover:text-white inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
            >pricing</a
          >
          <a
            href="/sample-reports"
            class="border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:text-gray-300 dark:hover:text-white inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
            >sample reports</a
          >
          <a
            href="/rag"
            class="border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:text-gray-300 dark:hover:text-white inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
            >rag optimizer</a
          >
          
          <a
            href="/analyze"
            class="border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:text-gray-300 dark:hover:text-white inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
            >Analyze (new)</a
          >

          <a
            href="/stack-analyzer"
            class="border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:text-gray-300 dark:hover:text-white inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
            >stack analyzer</a
          >
          <a
            href="/stack-analysis"
            class="border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:text-gray-300 dark:hover:text-white inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
            >stack analysis</a
          >
        </div>
      </div>
      <div class="hidden sm:ml-6 sm:flex sm:items-center">
        {#if auth.isLoading}
          <div
            class="h-8 w-20 bg-gray-200 dark:bg-gray-700 animate-pulse rounded-md"
          ></div>
        {:else if auth.isLoggedIn}
          <div class="relative ml-3">
            <div>
              <button
                onclick={toggleProfile}
                type="button"
                class="flex rounded-full bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 dark:bg-gray-800"
                id="user-menu-button"
                aria-expanded="false"
                aria-haspopup="true"
              >
                <span class="sr-only">Open user menu</span>
                <div
                  class="h-8 w-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold border border-blue-200"
                >
                  {auth.user?.name?.[0].toUpperCase() || "U"}
                </div>
              </button>
            </div>

            {#if isProfileOpen}
              <div
                class="absolute right-0 z-10 mt-2 w-48 origin-top-right rounded-md bg-white py-1 shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none dark:bg-gray-800 dark:ring-gray-700"
                role="menu"
                aria-orientation="vertical"
                aria-labelledby="user-menu-button"
                tabindex="-1"
              >
                <a
                  href="/dashboard"
                  class="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700"
                  role="menuitem"
                  tabindex="-1"
                  id="user-menu-item-0">Your Dashboard</a
                >
                <button
                  onclick={handleLogout}
                  class="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700"
                  role="menuitem"
                  tabindex="-1"
                  id="user-menu-item-2">Sign out</button
                >
              </div>
            {/if}
          </div>
        {:else}
          <button
            onclick={openLoginModal}
            class="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md text-sm font-medium transition-colors duration-150"
          >
            Log In
          </button>
        {/if}
      </div>
      <div class="-mr-2 flex items-center sm:hidden">
        <button
          onclick={toggleMenu}
          type="button"
          class="inline-flex items-center justify-center p-2 rounded-md text-gray-400 hover:text-gray-500 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500"
          aria-controls="mobile-menu"
          aria-expanded="false"
        >
          <span class="sr-only">Open main menu</span>
          {#if !isOpen}
            <svg
              class="block h-6 w-6"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M4 6h16M4 12h16M4 18h16"
              />
            </svg>
          {:else}
            <svg
              class="block h-6 w-6"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          {/if}
        </button>
      </div>
    </div>
  </div>

  <div class="{isOpen ? 'block' : 'hidden'} sm:hidden" id="mobile-menu">
    <div class="pt-2 pb-3 space-y-1">
      <a
        href="/features"
        class="border-transparent text-gray-500 hover:bg-gray-50 hover:border-gray-300 hover:text-gray-700 block pl-3 pr-4 py-2 border-l-4 text-base font-medium"
        >features</a
      >
      <a
        href="/pricing"
        class="border-transparent text-gray-500 hover:bg-gray-50 hover:border-gray-300 hover:text-gray-700 block pl-3 pr-4 py-2 border-l-4 text-base font-medium"
        >pricing</a
      >
      <a
        href="/sample-reports"
        class="border-transparent text-gray-500 hover:bg-gray-50 hover:border-gray-300 hover:text-gray-700 block pl-3 pr-4 py-2 border-l-4 text-base font-medium"
        >sample reports</a
      >
      <a
        href="/rag"
        class="border-transparent text-gray-500 hover:bg-gray-50 hover:border-gray-300 hover:text-gray-700 block pl-3 pr-4 py-2 border-l-4 text-base font-medium"
        >rag optimizer</a
      >
      <a
        href="/stack-analyzer"
        class="border-transparent text-gray-500 hover:bg-gray-50 hover:border-gray-300 hover:text-gray-700 block pl-3 pr-4 py-2 border-l-4 text-base font-medium"
        >stack analyzer</a
      >
      <a
        href="/stack-analysis"
        class="border-transparent text-gray-500 hover:bg-gray-50 hover:border-gray-300 hover:text-gray-700 block pl-3 pr-4 py-2 border-l-4 text-base font-medium"
        >stack analysis</a
      >

      {#if auth.isLoading}
        <div class="pl-3 pr-4 py-2">
          <div
            class="h-10 bg-gray-200 dark:bg-gray-700 animate-pulse rounded-md"
          ></div>
        </div>
      {:else if auth.isLoggedIn}
        <a
          href="/dashboard"
          class="border-transparent text-gray-500 hover:bg-gray-50 hover:border-gray-300 hover:text-gray-700 block pl-3 pr-4 py-2 border-l-4 text-base font-medium"
          onclick={() => toggleMenu()}>dashboard</a
        >
        <button
          onclick={() => {
            handleLogout();
            toggleMenu();
          }}
          class="w-full text-left border-transparent text-red-600 hover:bg-red-50 hover:border-red-300 block pl-3 pr-4 py-2 border-l-4 text-base font-medium"
        >
          Sign Out
        </button>
      {:else}
        <button
          onclick={() => {
            openLoginModal();
            toggleMenu();
          }}
          class="w-full text-left bg-blue-600 hover:bg-blue-700 text-white block pl-3 pr-4 py-2 border-l-4 border-blue-700 text-base font-medium mt-2"
        >
          Log In
        </button>
      {/if}
    </div>
  </div>
</nav>

<LoginModal bind:isOpen={isLoginModalOpen} />
