# Purchase and Upgrade User Flows

End-to-end journeys for **purchase and upgrade**: upgrading to a paid account, using and topping up evaluation credits, and subscribing to optional drift tracking. These flows apply primarily to **Org Admin** (billing owner) and **AI/ML Engineer** (credit consumption); canonical spec: **UC-P.1–UC-P.5** in [tier2.md](../../use-cases/tier2.md). Credits are consumed when evaluation runs **complete** successfully (async runs — see [05-eval-pipeline.md](../../../02-architecture/05-eval-pipeline.md)).

---

## 1. Upgrade to Paid Account

### Flow 1.1: Upgrade from Free to Paid Plan (Self-Serve)

**Trigger:** Org needs more evaluation capacity, seats, or features (e.g. drift tracking).  
**Outcome:** Organization is on a paid plan; payment method on file; credits and features per plan are active.

```mermaid
flowchart TD
    A[Org Admin opens Billing / Subscription] --> B[View current plan: Free and usage]
    B --> C[Click Upgrade or Change plan]
    C --> D[Select paid plan e.g. Team plan]
    D --> E[View price, included credits, seats, add-ons]
    E --> F[Enter or confirm payment method]
    F --> F1[Card or invoice if eligible]
    F1 --> G[Review and confirm purchase]
    G --> H[System charges per billing cycle]
    H --> I[New plan activated]
    I --> J[Confirmation shown; credit balance updated]
    J --> K[Optional: enable drift add-on]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Billing / Subscription | Settings → Billing |
| 2 | View current plan and usage | Subscription / Dashboard |
| 3 | Click Upgrade or Change plan | CTA / Plan comparison |
| 4 | Select paid plan | Plan selector |
| 5 | Enter or confirm payment method | Payment form / saved method |
| 6 | Confirm purchase | Review → Confirm |
| 7 | See confirmation and updated plan | Success / Billing summary |
| 8 | Optionally add drift subscription | Add-ons (Flow 3.1) |

**Alternatives:** Payment fails → error and retry; plan unchanged. Cancel → stay on current plan. Enterprise/quote → "Contact sales" path; no self-serve payment.

---

### Flow 1.2: Upgrade from Lower to Higher Paid Tier

**Trigger:** Need more credits, seats, or higher limits.  
**Outcome:** Org moved to higher tier; new limits and pricing apply at next cycle or immediately (per policy).

```mermaid
flowchart TD
    A[Org Admin opens Billing] --> B[Click Change plan / Upgrade]
    B --> C[Select higher tier e.g. Platform or Enterprise]
    C --> D[View prorated or next-cycle pricing]
    D --> E[Confirm upgrade]
    E --> F[System applies new tier]
    F --> G[Limits and features updated]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Billing | Settings → Billing |
| 2 | Change plan | Upgrade / Change tier |
| 3 | Select higher tier and confirm | Plan selector → Confirm |
| 4 | New tier active (immediate or next cycle) | Billing / Subscription |

---

## 2. Evaluation Credits

### Flow 2.1: View Credit Balance and Usage

**Trigger:** Check how many credits remain or how they were used.  
**Outcome:** User sees current balance and (optionally) usage history.

```mermaid
flowchart TD
    A[User opens dashboard or Billing] --> B[See credit balance in header or widget]
    B --> C[Optional: open Credits / Usage detail]
    C --> D[View balance and usage history]
    D --> D1[Per run: evaluation, credits consumed]
    D --> D2[Per team or org for admins]
    D1 --> E[Decide to run more evals or top up]
    D2 --> E
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | View balance | Header, Dashboard, or Billing → Credits |
| 2 | Open usage detail | Credits / Usage |
| 3 | Filter by team or time | Filters |
| 4 | Act: run evaluation or top up | Evaluate or Purchase credits |

---

### Flow 2.2: Run an Evaluation Using Credits

**Trigger:** Engineer runs a custom evaluation.  
**Outcome:** Estimated cost shown; run consumes credits; balance updates.

```mermaid
flowchart TD
    A[Engineer starts evaluation] --> B[System shows estimated credit cost]
    B --> B1[Based on models × samples]
    B1 --> C{Sufficient credits?}
    C -->|Yes| D[Confirm and run]
    C -->|No| E[Block or warn; prompt top up or upgrade]
    D --> F[Evaluation runs]
    F --> G[System deducts credits on success]
    G --> H[Balance and history updated]
    E --> I[Purchase credits or upgrade plan]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Start evaluation | Evaluations → New / Run |
| 2 | See estimated credit cost | Summary / Confirm step |
| 3 | Confirm run (if sufficient credits) | Confirm |
| 4 | Credits deducted after run | Background; balance in header/Billing |
| 5 | If insufficient: top up or upgrade | Prompt → Billing / Credits |

**Alternatives:** Free tier exhausted → prompt upgrade or purchase credits. Soft limit → allow run with warning and then prompt to top up.

---

### Flow 2.3: Purchase or Top-Up Evaluation Credits

**Trigger:** Credit balance low or exhausted; need more runs without changing plan.  
**Outcome:** One-time credit purchase; balance increased; receipt in billing history.

```mermaid
flowchart TD
    A[Org Admin opens Billing → Credits] --> B[View current balance and usage]
    B --> C[Click Purchase credits or Top up]
    C --> D[Select credit pack or amount]
    D --> D1[e.g. 100, 500, 2000 or custom]
    D1 --> E[View one-time price]
    E --> F{Payment method on file?}
    F -->|Yes| G[Confirm purchase]
    F -->|No| H[Add payment method then confirm]
    G --> I[System charges one-time]
    H --> I
    I --> J[Credits added to org balance]
    J --> K[Confirmation and receipt]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Billing → Credits | Settings → Billing → Credits |
| 2 | View balance; click Purchase / Top up | Credits section |
| 3 | Select pack or custom amount | Pack selector |
| 4 | Add payment method if needed | Payment form |
| 5 | Confirm purchase | Confirm |
| 6 | See updated balance and receipt | Success / Billing history |

**Alternatives:** No payment method → add then complete. Credit purchase only on paid plan → prompt to upgrade first.

---

## 3. Optional Drift Tracking Subscription

### Flow 3.1: Subscribe to Drift Tracking (Add-On)

**Trigger:** Org wants proactive drift alerts (economic, pricing, capability, deprecation, terms).  
**Outcome:** Drift tracking add-on active; billed with subscription; Platform Lead can configure alerts.

```mermaid
flowchart TD
    A[Org Admin or Platform Lead opens Billing → Add-ons] --> B[View Drift tracking add-on]
    B --> B1[Price: monthly or yearly]
    B1 --> C[Click Enable / Subscribe]
    C --> D[Confirm add-on and billing]
    D --> E[System adds subscription to org billing]
    E --> F[Drift monitoring activated for org]
    F --> G[Platform Lead configures alert types and channels]
    G --> H[Add-on appears on next invoice]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Billing → Add-ons (or Settings → Drift) | Billing / Add-ons |
| 2 | View Drift tracking option and price | Add-on card |
| 3 | Enable / Subscribe | Enable button |
| 4 | Confirm | Confirm modal |
| 5 | Drift monitoring active | Settings → Drift (configure per UC-2.4) |
| 6 | Add-on on invoice | Billing history |

**Alternatives:** Already subscribed → show status and option to cancel. Plan does not support add-ons → prompt to upgrade plan. Cancel → disabled at end of billing period.

---

### Flow 3.2: Cancel Drift Tracking Add-On

**Trigger:** Org no longer wants drift subscription.  
**Outcome:** Add-on cancelled; drift disabled at end of current billing period.

```mermaid
flowchart TD
    A[Org Admin opens Billing → Add-ons] --> B[View active Drift tracking add-on]
    B --> C[Click Cancel add-on]
    C --> D[Confirm cancellation]
    D --> E[Add-on set to cancel at period end]
    E --> F[Drift monitoring continues until end of period]
    F --> G[After period end: drift disabled; no further charge]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Billing → Add-ons | Billing / Add-ons |
| 2 | Open Drift tracking | Add-on card |
| 3 | Cancel add-on | Cancel |
| 4 | Confirm | Confirm |
| 5 | Effective at period end | Billing summary |

---

## 4. Manage Subscription and Payment

### Flow 4.1: Update Payment Method

**Trigger:** Card expired or org wants to use a different payment method.  
**Outcome:** New payment method saved; used for future charges.

```mermaid
flowchart TD
    A[Org Admin opens Billing → Payment method] --> B[View current payment method]
    B --> C[Click Update payment method]
    C --> D[Enter new card or select existing]
    D --> E[System validates and stores]
    E --> F[Confirmation; future charges use new method]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Billing → Payment | Billing / Subscription |
| 2 | Update payment method | Link / Button |
| 3 | Enter card or select saved | Payment form |
| 4 | Save | Confirm |
| 5 | Validated and stored | Success |

---

### Flow 4.2: View Invoices and Billing History

**Trigger:** Need invoice for finance or audit.  
**Outcome:** User sees and downloads past invoices.

```mermaid
flowchart TD
    A[Org Admin opens Billing → Invoices] --> B[View list of past invoices]
    B --> C[Filter by date or type]
    C --> D[Click invoice to view or download]
    D --> E[PDF or in-app view]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Billing → Invoices / History | Billing |
| 2 | Filter and select invoice | Table / list |
| 3 | View or download | Detail / PDF |

---

### Flow 4.3: Cancel or Downgrade Subscription

**Trigger:** Org wants to cancel paid plan or downgrade to free.  
**Outcome:** Subscription set to cancel or downgrade at period end; access continues until then.

```mermaid
flowchart TD
    A[Org Admin opens Billing → Subscription] --> B[Click Cancel or Downgrade]
    B --> C[Select: Cancel to free or Downgrade to lower tier]
    C --> D[Confirm and optional reason]
    D --> E[Subscription remains active until period end]
    E --> F[At period end: revert to free or lower tier]
    F --> G[No further charge; credits/features per new tier]
```

| Step | Action | Screen / area |
|------|--------|----------------|
| 1 | Open Billing → Subscription | Billing |
| 2 | Cancel or Downgrade | Action |
| 3 | Confirm (and optional reason) | Modal |
| 4 | Active until period end | Billing summary |
| 5 | After period end: new tier | Automatic |

**Alternatives:** Failed renewal payment → retry then notify; optional grace period before downgrade. Re-subscribe before period end → cancellation reversed.

---

## Summary: Purchase and Upgrade Flows

| Area | Flows |
|------|--------|
| **Upgrade to paid** | 1.1 Upgrade from free to paid (self-serve), 1.2 Upgrade to higher paid tier |
| **Evaluation credits** | 2.1 View credit balance and usage, 2.2 Run evaluation using credits, 2.3 Purchase or top-up credits |
| **Drift subscription** | 3.1 Subscribe to drift tracking (add-on), 3.2 Cancel drift add-on |
| **Subscription management** | 4.1 Update payment method, 4.2 View invoices and billing history, 4.3 Cancel or downgrade subscription |

---

## Use Case to Flow Mapping

| Use case | Primary flow(s) |
|----------|------------------|
| UC-P.1 Upgrade to paid account | Flow 1.1, 1.2 |
| UC-P.2 View and use evaluation credits | Flow 2.1, 2.2 |
| UC-P.3 Purchase or top-up credits | Flow 2.3 |
| UC-P.4 Subscribe to drift tracking | Flow 3.1, 3.2 |
| UC-P.5 Manage subscription and payment | Flow 4.1, 4.2, 4.3 |
