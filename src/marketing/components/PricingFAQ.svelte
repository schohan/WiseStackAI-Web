<script lang="ts">
  interface FaqItem {
    question: string;
    answer: string;
  }

  const faqs: FaqItem[] = [
    {
      question: "Can I try WiseStackAI for free?",
      answer:
        "Yes. Sign up with no credit card — your organization gets 1,000 evaluation credits to start, plus access to the model registry and workspaces. Run real evaluations before you upgrade.",
    },
    {
      question: "What are credits and how do they work?",
      answer:
        "Credits are a single usage unit for evaluations, drift monitoring, and storage overage. One test case (one model × one sample) typically costs 1 credit. Plans include monthly credits; you can buy more anytime. We show equivalents like “≈ 10 evaluation runs” so you never have to guess.",
    },
    {
      question: "Do you charge per seat?",
      answer:
        "No. Starter, Growth, and Business plans include unlimited users. You pay a flat monthly price per organization plus credits for usage — not per team member.",
    },
    {
      question: "What happens when I run out of credits?",
      answer:
        "New evaluation runs pause until you buy a credit pack or upgrade your plan. Your data and results stay accessible. Credit packs start at $100 for 20,000 credits.",
    },
    {
      question: "Can I switch plans at any time?",
      answer:
        "Yes. Upgrades take effect immediately with prorated billing. Downgrades take effect at the end of your billing period.",
    },
    {
      question: "What's included in Enterprise?",
      answer:
        "Everything in Business, plus compliance policies, posture dashboards, governance and planning exports, scoped API keys, signed webhooks, dedicated support, and annual contracted credit pools.",
    },
  ];

  let openIndex = $state<number | null>(null);

  function toggle(index: number) {
    openIndex = openIndex === index ? null : index;
  }
</script>

<div class="divide-y divide-slate-200 dark:divide-gray-700 rounded-card border border-slate-200 dark:border-gray-700 overflow-hidden">
  {#each faqs as faq, i}
    {@const isOpen = openIndex === i}
    <div class="bg-white dark:bg-gray-800">
      <button
        type="button"
        class="w-full flex items-center justify-between gap-4 px-6 py-5 text-left text-sm font-medium text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-gray-750 transition-colors"
        onclick={() => toggle(i)}
        aria-expanded={isOpen}
      >
        <span>{faq.question}</span>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          class="w-5 h-5 shrink-0 text-slate-400 dark:text-slate-500 transition-transform duration-200"
          class:rotate-180={isOpen}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="2"
        >
          <path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
        </svg>
      </button>

      {#if isOpen}
        <div class="px-6 pb-5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {faq.answer}
        </div>
      {/if}
    </div>
  {/each}
</div>
