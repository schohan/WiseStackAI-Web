# ANS registration checklist

Ops runs this after the public hostname is fixed. There is no ANS client on the request path. Bronze assurance only. Defer TLSA (Silver) and the transparency log (Gold) until the certificate and the Registration Authority are ready.

1. Confirm `AGENT_HOST` and `PUBLIC_ORIGIN` in production match the hostname that will be registered.
2. Review a dry run: `pnpm dns:publish`. Then publish with `pnpm dns:publish --apply` when `DNS_PROVIDER=cloudflare` and the Cloudflare token and zone id are set.
3. Run `pnpm dns:verify` and keep the command output in the deployment record.
4. Register `ans://v1.0.0.agent.<product-domain>` with an ANS Registration Authority at Bronze (ACME proof of control, public TLS certificate, RA identity certificate). Record the RA name and the ANSName.
5. Confirm the `_ans` TXT record matches `scripts/dns/out/agent-access.zone`.
