import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { BillingService } from "../../../../../lib/features/billing/workflows/accounts/billing.service";
import { BillingAccountNotFoundError } from "../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { ORGANIZATIONS_COLLECTION } from "../../../../../lib/modules/organization/organization.schema";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "billing.view",
  );
  if (permCheck instanceof Response) return permCheck;

  try {
    const service = new BillingService(db, orgId);
    const [billing, planUsage, org] = await Promise.all([
      service.getBillingStatus(),
      service.getPlanUsageSummary(),
      db
        .collection(ORGANIZATIONS_COLLECTION)
        .findOne({ _id: orgId }, { projection: { name: 1 } }),
    ]);
    const projectUsage = planUsage.limits.find((l) => l.key === "maxProjects");
    return jsonResponse({
      orgName: (org?.name as string) ?? null,
      billing: {
        plan: billing.plan,
        creditBalance: billing.creditBalance,
        limits: billing.limits,
        autoTopOff: billing.autoTopOff ?? null,
        pastDue: billing.status === "past_due",
        /** Whether Stripe has invoices or a card to show. */
        hasStripeCustomer: Boolean(billing.stripeCustomerId),
        subscription: billing.stripeSubscriptionId
          ? {
              currentPeriodEndsAt: billing.currentPeriodEndsAt ?? null,
              cancelAtPeriodEnd: billing.cancelAtPeriodEnd ?? false,
              scheduledPlan: billing.scheduledPlan ?? null,
            }
          : null,
      },
      projectCount: projectUsage?.current ?? 0,
      projectLimit: projectUsage?.limit ?? billing.limits.maxProjects,
    });
  } catch (err) {
    if (err instanceof BillingAccountNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "BILLING_NOT_FOUND" },
        404,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "billing.manage",
  );
  if (permCheck instanceof Response) return permCheck;

  try {
    const service = new BillingService(db, orgId);
    const billing = await service.ensureBillingAccount({
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return jsonResponse({
      billing: {
        plan: billing.plan,
        creditBalance: billing.creditBalance,
        limits: billing.limits,
        autoTopOff: billing.autoTopOff ?? null,
      },
    });
  } catch (err) {
    if (err instanceof BillingAccountNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "BILLING_NOT_FOUND" },
        404,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
