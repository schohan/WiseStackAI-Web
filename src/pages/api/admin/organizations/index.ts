import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { listOrganizations } from "../../../../lib/modules/admin/admin.service";
import {
  OrganizationService,
  SlugConflictError,
} from "../../../../lib/modules/organization/organization.service";
import type { OrganizationPlan } from "../../../../lib/modules/organization/organization.schema";
import { CUSTOMER_PLANS } from "../../../../lib/features/billing/workflows/accounts/plan-config";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

/** Plans an admin can create an organisation on (legacy ids are only read, never written). */
const VALID_PLANS: readonly OrganizationPlan[] = CUSTOMER_PLANS;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const url = new URL(request.url);
  const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "50", 10), 100);
  const offset = Math.max(parseInt(url.searchParams.get("offset") ?? "0", 10), 0);
  const search = url.searchParams.get("search") ?? undefined;

  try {
    const result = await listOrganizations(db, { limit, offset, search });
    return jsonResponse(result);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

export async function POST({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const { name, slug, plan, ownerEmail, settings } = body;

  if (!name || typeof name !== "string" || name.trim().length === 0) {
    return jsonResponse({ error: "name is required", code: "VALIDATION_ERROR" }, 400);
  }
  if (!slug || typeof slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return jsonResponse(
      { error: "slug must be a lowercase URL-safe identifier (e.g. my-org)", code: "VALIDATION_ERROR" },
      400,
    );
  }
  if (!plan || !VALID_PLANS.includes(plan as OrganizationPlan)) {
    return jsonResponse(
      { error: `plan must be one of: ${VALID_PLANS.join(", ")}`, code: "VALIDATION_ERROR" },
      400,
    );
  }
  if (!ownerEmail || typeof ownerEmail !== "string" || !ownerEmail.includes("@")) {
    return jsonResponse({ error: "ownerEmail must be a valid email", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const service = new OrganizationService(db);
    const org = await service.createOrganization(
      {
        name: name.trim(),
        slug,
        plan: plan as OrganizationPlan,
        ownerEmail: (ownerEmail as string).toLowerCase().trim(),
        settings: settings as Record<string, unknown> | undefined,
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(org, 201);
  } catch (err) {
    if (err instanceof SlugConflictError) {
      return jsonResponse({ error: err.message, code: "SLUG_CONFLICT" }, 409);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
