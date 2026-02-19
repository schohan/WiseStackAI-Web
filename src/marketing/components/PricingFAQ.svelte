<script lang="ts">
  interface FaqItem {
    question: string;
    answer: string;
  }

  const faqs: FaqItem[] = [
    {
      question: "Can I try WiseStackAI for free?",
      answer:
        "Yes! The Free tier gives you access to the full model registry, one preset, one golden dataset, and up to five evaluations per month — no credit card required.",
    },
    {
      question: "What happens when my free evaluation limit is reached?",
      answer:
        "You'll be prompted to upgrade to the Team plan to continue running evaluations. Your existing data and results remain accessible, and you can upgrade at any time to pick up where you left off.",
    },
    {
      question: "Can I switch plans at any time?",
      answer:
        "Yes, you can upgrade or downgrade your plan at any time. Upgrades take effect immediately with prorated billing. Downgrades take effect at the end of your current billing period.",
    },
    {
      question: "Do you offer annual billing?",
      answer:
        "Yes, annual plans come with a 20% discount compared to monthly billing. You can switch between monthly and annual at any time from your billing settings.",
    },
    {
      question: "What payment methods do you accept?",
      answer:
        "We accept all major credit cards (Visa, Mastercard, American Express) and can arrange invoicing for Enterprise customers. All payments are securely processed.",
    },
    {
      question: "Is there a discount for startups?",
      answer:
        "Yes, qualifying startups with under $5M in funding get 50% off the Team plan for the first year. Contact our sales team with your company details to apply.",
    },
    {
      question: "What's included in the Enterprise plan?",
      answer:
        "Everything in the Platform plan, plus compliance policy management (HIPAA, GDPR, SOC2, EU AI Act), compliance dashboard, audit-ready reports, governance audit trail, data residency filtering, SSO/SAML, custom RBAC, integration channels (Slack, Jira, Webhooks), and dedicated support.",
    },
    {
      question: "How does seat-based pricing work?",
      answer:
        "Each seat represents one user who can log in and use the platform. You only pay for active seats. Admins can add or remove seats at any time, and billing adjusts automatically.",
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

      <div
        class="faq-body"
        class:faq-body--open={isOpen}
      >
        <div class="px-6 pb-5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {faq.answer}
        </div>
      </div>
    </div>
  {/each}
</div>

<style>
  .faq-body {
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows 0.25s ease;
  }

  .faq-body--open {
    grid-template-rows: 1fr;
  }

  .faq-body > div {
    overflow: hidden;
  }
</style>
