# Access: Billing

| Check | Who | Workflows | Where it is enforced |
| --- | --- | --- | --- |
| `billing.view` | Billing reader | Overview, usage, invoices, credit balance | `/api/orgs/:orgId/billing/*` read routes. The legacy spend path still checks this permission and delegates to Spend. |
| `billing.manage` | Billing admin | Plan change, portal, credit packs, drift add-on | Billing write routes |
| Stripe signature | Stripe | Webhook | `STRIPE_WEBHOOK_SECRET` on `/api/webhooks/stripe` |
| Superadmin | Superadmin | Admin billing detail, credit grants | `/api/admin/billing/:orgId` |
