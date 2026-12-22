<script lang="ts">
  import { onMount } from "svelte";

  interface Feature {
    icon: string;
    name: string;
    description: string;
  }

  interface Tier {
    id: string;
    label: string;
    tagline: string;
    features: Feature[];
  }

  const tiers: Tier[] = [
    {
      id: "team",
      label: "Model Selection",
      tagline:
        "Organize candidates and test how they perform on your workload.",
      features: [
        {
          icon: "registry",
          name: "Model Registry",
          description:
            "Browse and filter the catalog by provider and capability. Review listed pricing, benchmarks, and compliance metadata where available.",
        },
        {
          icon: "preset",
          name: "Workspaces and Collections",
          description:
            "Organize candidates, prompts, datasets, runs, and decisions by use case. Save reusable groups of models in collections.",
        },
        {
          icon: "analysis",
          name: "Multi-Dimensional Analysis",
          description:
            "Compare models across performance, cost, compliance, and latency in a single view.",
        },
        {
          icon: "recommendation",
          name: "Quick Compare",
          description:
            "When enabled, compare how models answer the same prompt, vote on the answers, and choose one. The choice, its approval and its watches stay together on the result page.",
        },
        {
          icon: "dataset",
          name: "Golden Dataset Management",
          description:
            "Import and version test examples, start from a sample, or review a draft generated from source documents.",
        },
        {
          icon: "evaluation",
          name: "Custom Evaluation",
          description:
            "When enabled, run selected models on a dataset version, then sort and compare them by quality, latency, and cost.",
        },
        {
          icon: "share",
          name: "Share & Export Results",
          description:
            "Share evaluation results within your org or export CSV/JSON for external analysis.",
        },
        {
          icon: "history",
          name: "Decision History & Audit Trail",
          description:
            "Review approved models and the reasons for them. A model picked from a comparison can be submitted without a benchmark, with a written reason.",
        },
      ],
    },
    {
      id: "platform",
      label: "Planning & Drift",
      tagline:
        "Cost estimates, cost limits, and model watches for platform and finance teams.",
      features: [
        {
          icon: "tco",
          name: "Cost Planning Portfolio",
          description:
            "See what each project's approved models would cost in production, next to benchmark run costs and WiseStack credits.",
        },
        {
          icon: "forecast",
          name: "Workload Estimates",
          description:
            "Estimate monthly and annual costs from your expected requests, with a low and high range. Token counts can come from your own test runs, and every number shows where it came from.",
        },
        {
          icon: "usage",
          name: "Real Usage Import",
          description:
            "Already in production? Enter your usage totals, or read them from your provider's usage CSV. The file stays in your browser.",
        },
        {
          icon: "guardrail",
          name: "Cost Guardrails",
          description:
            "Set cost limits for an organization, team, or project. Each approval is checked against the current estimate, and going over needs a recorded reason.",
        },
        {
          icon: "drift",
          name: "Drift Monitoring",
          description:
            "When enabled, re-ask your prompt on a schedule to see if the answer changed, and track price, capability, and retirement changes for approved models.",
        },
        {
          icon: "alert",
          name: "Drift Alerts & Response",
          description:
            "Get alerts for changed answers, new matching models, and cheaper ones, and start a re-evaluation from an alert.",
        },
        {
          icon: "report",
          name: "Planning Reports",
          description:
            "Export CSV or JSON snapshots of assumptions, projections, test-run costs, and cheaper alternatives.",
        },
        {
          icon: "multiworkload",
          name: "Cheaper Alternatives",
          description:
            "See up to three models that meet a project's requirements, cost less, and have an equal or higher published score.",
        },
      ],
    },
    {
      id: "enterprise",
      label: "Enterprise Governance",
      tagline:
        "Policy enforcement, current compliance posture, decision evidence, and secure integration controls.",
      features: [
        {
          icon: "compliance",
          name: "Compliance Policy Engine",
          description:
            "Configure provider, residency, and compliance requirements. Enforced policies can block model selections based on registry metadata.",
        },
        {
          icon: "dashboard",
          name: "Compliance Dashboard",
          description:
            "Evaluate saved model selections against current policies and registry metadata, with flagged gaps and drill-downs.",
        },
        {
          icon: "audit",
          name: "Audit-Ready Reports",
          description:
            "Export decision, conformity, and cost-planning reports as CSV or JSON.",
        },
        {
          icon: "trail",
          name: "Governance Audit Trail",
          description:
            "Review logged governance actions, including the actor and time.",
        },
        {
          icon: "residency",
          name: "Data Residency Filtering",
          description:
            "Apply processing-region allow and deny policies across discovery, recommendations, and evaluations.",
        },
        {
          icon: "sso",
          name: "Enterprise Access Controls",
          description:
            "Use fixed organization and team roles with granular route-level permissions and tenant isolation.",
        },
        {
          icon: "rbac",
          name: "Decision Governance",
          description:
            "Capture approved models, selection rationale, policy warnings, override reasons, and actor history.",
        },
        {
          icon: "integrations",
          name: "Integration Channels",
          description:
            "Use scoped API keys on eligible plans. Configure signed outbound or Slack incoming webhooks where enabled.",
        },
      ],
    },
  ];

  const iconPaths: Record<string, string> = {
    registry:
      "M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m5.231 13.481L15 17.25m-4.5-15H5.625c-.621 0-1.125.504-1.125 1.125v16.5c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Zm3.75 11.625a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z",
    preset:
      "M6 13.5V3.75m0 9.75a1.5 1.5 0 0 1 0 3m0-3a1.5 1.5 0 0 0 0 3m0 3.75V16.5m12-3V3.75m0 9.75a1.5 1.5 0 0 1 0 3m0-3a1.5 1.5 0 0 0 0 3m0 3.75V16.5m-6-9V3.75m0 3.75a1.5 1.5 0 0 1 0 3m0-3a1.5 1.5 0 0 0 0 3m0 9.75V10.5",
    analysis:
      "M3.75 3v11.25A2.25 2.25 0 0 0 6 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0 1 18 16.5h-2.25m-7.5 0h7.5m-7.5 0-1 3m8.5-3 1 3m0 0 .5 1.5m-.5-1.5h-9.5m0 0-.5 1.5m.75-9 3-3 2.148 2.148A12.061 12.061 0 0 1 16.5 7.605",
    recommendation:
      "M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z",
    dataset:
      "M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125",
    evaluation:
      "M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
    share:
      "M7.217 10.907a2.25 2.25 0 1 0 0 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186 9.566-5.314m-9.566 7.5 9.566 5.314m0 0a2.25 2.25 0 1 0 3.935 2.186 2.25 2.25 0 0 0-3.935-2.186Zm0-12.814a2.25 2.25 0 1 0 3.933-2.185 2.25 2.25 0 0 0-3.933 2.185Z",
    history:
      "M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
    tco: "M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 0 0-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 0 1-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 0 0 3 15h-.75M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3 0h.008v.008H18V10.5Zm-12 0h.008v.008H6V10.5Z",
    usage:
      "M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5",
    forecast:
      "M2.25 18 9 11.25l4.306 4.306a11.95 11.95 0 0 1 5.814-5.518l2.74-1.22m0 0-5.94-2.281m5.94 2.28-2.28 5.941",
    guardrail:
      "M12 9v3.75m0-10.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.75c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285ZM12 15.75h.007v.008H12v-.008Z",
    drift: "M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0",
    alert:
      "M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z",
    report:
      "M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15a2.25 2.25 0 0 1 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z",
    multiworkload:
      "M6 6.878V6a2.25 2.25 0 0 1 2.25-2.25h7.5A2.25 2.25 0 0 1 18 6v.878m-12 0c.235-.083.487-.128.75-.128h10.5c.263 0 .515.045.75.128m-12 0A2.25 2.25 0 0 0 4.5 9v.878m13.5-3A2.25 2.25 0 0 1 19.5 9v.878m0 0a2.246 2.246 0 0 0-.75-.128H5.25c-.263 0-.515.045-.75.128m15 0A2.25 2.25 0 0 1 21 12v6a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 18v-6c0-.98.626-1.813 1.5-2.122",
    compliance:
      "M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z",
    dashboard:
      "M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z",
    audit:
      "M10.125 2.25h-4.5c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125v-9M10.125 2.25h.375a9 9 0 0 1 9 9v.375M10.125 2.25A3.375 3.375 0 0 1 13.5 5.625v1.5c0 .621.504 1.125 1.125 1.125h1.5a3.375 3.375 0 0 1 3.375 3.375M9 15l2.25 2.25L15 12",
    trail:
      "M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z",
    residency:
      "M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0 1 12 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 0 1 3 12c0-1.605.42-3.113 1.157-4.418",
    sso: "M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1 1 21.75 8.25Z",
    rbac: "M18 18.72a9.094 9.094 0 0 0 3.741-.479 3 3 0 0 0-4.682-2.72m.94 3.198.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0 1 12 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 0 1 6 18.719m12 0a5.971 5.971 0 0 0-.941-3.197m0 0A5.995 5.995 0 0 0 12 12.75a5.995 5.995 0 0 0-5.058 2.772m0 0a3 3 0 0 0-4.681 2.72 8.986 8.986 0 0 0 3.74.477m.94-3.197a5.971 5.971 0 0 0-.94 3.197M15 6.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm6 3a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Zm-13.5 0a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z",
    integrations:
      "M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244",
  };

  let activeTab = $state("team");
  let activeTier = $derived(tiers.find((t) => t.id === activeTab)!);

  function selectLinkedTab() {
    switch (window.location.hash) {
      case "#model-registry":
      case "#benchmarks":
        activeTab = "team";
        break;
      case "#drift-monitoring":
        activeTab = "platform";
        break;
    }
  }

  onMount(selectLinkedTab);
</script>

<svelte:window onhashchange={selectLinkedTab} />

<div>
  <!-- Tab buttons -->
  <div class="flex justify-center mb-10">
    <div class="tab-bar">
      {#each tiers as tier}
        {@const isActive = activeTab === tier.id}
        <button
          type="button"
          aria-pressed={isActive}
          class="tab-btn {isActive ? 'tab-btn--active' : ''}"
          onclick={() => (activeTab = tier.id)}
        >
          {tier.label}
        </button>
      {/each}
    </div>
  </div>

  <!-- Tier description -->
  {#key activeTab}
    <div class="fade-in">
      <p class="text-center text-slate-600 dark:text-slate-400 max-w-2xl mx-auto mb-10">
        {activeTier.tagline}
      </p>

      <!-- Feature grid -->
      <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {#each activeTier.features as feature}
          <div class="mkt-feature-card flex flex-col">
            <div class="mkt-feature-icon">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                class="w-6 h-6"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                stroke-width="1.5"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d={iconPaths[feature.icon]}
                />
              </svg>
            </div>
            <h3 class="mkt-feature-title">{feature.name}</h3>
            <p class="mkt-feature-desc">{feature.description}</p>
          </div>
        {/each}
      </div>
    </div>
  {/key}
</div>

<style>
  .tab-bar {
    display: inline-flex;
    gap: 0.25rem;
    padding: 0.25rem;
    border-radius: 9999px;
    background: oklch(0.96 0.005 260);
    border: 1px solid oklch(0.92 0.01 260);
  }
  :global(.dark) .tab-bar {
    background: oklch(0.2 0.02 260);
    border-color: oklch(0.3 0.02 260);
  }

  .tab-btn {
    padding: 0.5rem 1.25rem;
    border-radius: 9999px;
    font-size: 0.875rem;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s;
    color: oklch(0.5 0.02 260);
    background: transparent;
    border: none;
    white-space: nowrap;
  }
  .tab-btn:hover {
    color: oklch(0.35 0.02 260);
  }
  :global(.dark) .tab-btn {
    color: oklch(0.65 0.02 260);
  }
  :global(.dark) .tab-btn:hover {
    color: oklch(0.85 0.02 260);
  }

  .tab-btn--active {
    background: white;
    color: oklch(0.48 0.2 260);
    box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.06);
    font-weight: 600;
  }
  :global(.dark) .tab-btn--active {
    background: oklch(0.3 0.1 260);
    color: oklch(0.85 0.08 260);
  }

  .fade-in {
    animation: fadeIn 0.25s ease-out;
  }

  @keyframes fadeIn {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
</style>
