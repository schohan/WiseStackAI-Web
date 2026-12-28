<script lang="ts">
  import { CREDIT_PACKS } from "../../lib/features/billing/workflows/accounts/catalog";
  import { FREE_SEED_CREDITS } from "../../lib/features/billing/workflows/accounts/plan-config";
  interface FaqItem {
    question: string;
    answer: string;
  }

  const packs = CREDIT_PACKS.map(
    ({ credits, priceUsd }) => `${credits.toLocaleString("en-US")} for $${priceUsd.toLocaleString("en-US")}`,
  ).join(", ");

  const faqs: FaqItem[] = [
    {
      question: "Can I try WiseStackAI for free?",
      answer:
        `Yes. Sign up without a credit card to use every feature on one project. Your organization starts with ${FREE_SEED_CREDITS.toLocaleString("en-US")} one-time credits.`,
    },
    {
      question: "What are credits used for?",
      answer:
        "Every plan includes every feature. Quick Compares, benchmarks, dataset synthesis, answer watches and functional drift checks use credits. Check the estimate before starting a run.",
    },
    {
      question: "Do you charge per seat?",
      answer:
        "Starter and Growth are billed monthly per organization, with included credits and the option to buy additional credits.",
    },
    {
      question: "What happens when I run out of credits?",
      answer:
        "A run that needs more credits than you have will not start. Any member who manages billing can buy a credit pack or upgrade the plan from Billing, then start the run again.",
    },
    {
      question: "What do extra credits cost?",
      answer:
        `1¢ each, on any plan: ${packs}. Buy a pack whenever you like, or turn on auto top-off to buy one when your balance runs low, up to a monthly limit you set. Unused credits stay in your balance.`,
    },
    {
      question: "How do I change or cancel my plan?",
      answer:
        "Organization admins do both in Billing. An upgrade starts right away. A cancellation or a move to a lower plan starts when the month you paid for ends, and your credits stay. Contact sales for Enterprise.",
    },
    {
      question: "Can I get a refund?",
      answer:
        "Yes, for credit packs: contact us within 14 days and we refund the credits you haven't used. Plan months aren't refunded, but you can cancel at any time and won't be charged again.",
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
