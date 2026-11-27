# Config: Billing

| Key | Kind | Required | Used by | Effect when unset |
| --- | --- | --- | --- | --- |
| `STRIPE_SECRET_KEY` | env | yes, for live Stripe calls | Accounts | Stripe client calls fail. |
| `STRIPE_WEBHOOK_SECRET` | env | yes, to accept webhooks | Accounts | Webhook signature check fails. |
| `STRIPE_PRICE_STARTER_MONTHLY` | env | no | Accounts | Falls back to `STRIPE_PRICE_TEAM_MONTHLY`. |
| `STRIPE_PRICE_GROWTH_MONTHLY` | env | no | Accounts | Falls back to `STRIPE_PRICE_PLATFORM_MONTHLY`. |
| `STRIPE_PRICE_BUSINESS_MONTHLY` | env | no | Accounts | Business checkout price is missing. |
| `STRIPE_PRICE_CREDITS_20K` | env | no | Accounts | Falls back to `STRIPE_PRICE_CREDITS_100`. |
| `STRIPE_PRICE_CREDITS_120K` | env | no | Accounts | Falls back to `STRIPE_PRICE_CREDITS_500`. |
| `STRIPE_PRICE_CREDITS_300K` | env | no | Accounts | Falls back to `STRIPE_PRICE_CREDITS_2000`. |
| `STRIPE_PRICE_DRIFT_ADDON_MONTHLY` | env | no | Accounts | Drift add-on checkout price is missing. |

Defined on the Stripe section of `apps/control-plane/src/lib/config.ts`.
