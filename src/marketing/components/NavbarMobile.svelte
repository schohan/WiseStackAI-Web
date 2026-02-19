<script lang="ts">
  let isOpen = $state(false);

  const navLinks = [
    { href: "/features", label: "Features" },
    { href: "/pricing", label: "Pricing" },
    { href: "/blog", label: "Blog" },
    { href: "/about", label: "About" },
  ];

  function toggle() {
    isOpen = !isOpen;
  }

  function close() {
    isOpen = false;
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === "Escape" && isOpen) {
      close();
    }
  }

  function handleBackdropClick(event: MouseEvent) {
    if (event.target === event.currentTarget) {
      close();
    }
  }

  $effect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }

    return () => {
      document.body.style.overflow = "";
    };
  });
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- Hamburger button (visible on mobile only) -->
<button
  class="md:hidden relative z-50 flex items-center justify-center w-10 h-10 rounded-lg
         text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-gray-800
         transition-colors"
  onclick={toggle}
  aria-label={isOpen ? "Close menu" : "Open menu"}
  aria-expanded={isOpen}
  aria-controls="mobile-menu"
>
  <div class="hamburger" class:hamburger--open={isOpen}>
    <span></span>
    <span></span>
    <span></span>
  </div>
</button>

<!-- Mobile menu overlay -->
{#if isOpen}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm md:hidden"
    onclick={handleBackdropClick}
    role="presentation"
  >
    <nav
      id="mobile-menu"
      class="absolute top-0 right-0 h-full w-72 max-w-[80vw]
             bg-white dark:bg-gray-900 shadow-elevated
             flex flex-col pt-20 px-6 pb-8
             animate-slide-in"
      aria-label="Mobile navigation"
    >
      <div class="flex flex-col gap-1">
        {#each navLinks as link}
          <a
            href={link.href}
            class="mkt-nav-link block py-3 px-3 rounded-lg text-base
                   hover:bg-slate-50 dark:hover:bg-gray-800 transition-colors"
            onclick={close}
          >
            {link.label}
          </a>
        {/each}
      </div>

      <hr class="my-6 border-slate-200 dark:border-gray-700" />

      <div class="flex flex-col gap-3">
        <a
          href="/login"
          class="mkt-nav-link block py-3 px-3 rounded-lg text-base text-center
                 hover:bg-slate-50 dark:hover:bg-gray-800 transition-colors"
          onclick={close}
        >
          Log in
        </a>
        <a
          href="/register"
          class="btn--primary text-sm px-4 py-2.5 text-center"
          onclick={close}
        >
          Get Started Free
        </a>
      </div>
    </nav>
  </div>
{/if}

<style>
  .hamburger {
    width: 20px;
    height: 14px;
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .hamburger span {
    display: block;
    width: 100%;
    height: 2px;
    background: currentColor;
    border-radius: 1px;
    transition: transform 0.3s ease, opacity 0.3s ease;
    transform-origin: center;
  }

  .hamburger--open span:nth-child(1) {
    transform: translateY(6px) rotate(45deg);
  }

  .hamburger--open span:nth-child(2) {
    opacity: 0;
  }

  .hamburger--open span:nth-child(3) {
    transform: translateY(-6px) rotate(-45deg);
  }

  .animate-slide-in {
    animation: slideIn 0.25s ease-out;
  }

  @keyframes slideIn {
    from {
      transform: translateX(100%);
    }
    to {
      transform: translateX(0);
    }
  }
</style>
