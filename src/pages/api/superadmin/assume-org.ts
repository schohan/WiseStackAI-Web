import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import type { AssumeOrgRequestBody } from "../../../lib/assume-org-api";
import { ASSUMED_ORG_COOKIE_NAME } from "../../../lib/app-user-context";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../lib/middleware";
import { buildActiveTeamClearCookie } from "../../../lib/team-context";

export const prerender = false;

const COOKIE_MAX_AGE_DAYS = 7;
const COOKIE_PATH = "/";

function jsonResponse(data: unknown, status: number, setCookies?: string[]): Response {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (setCookies) {
    for (const cookie of setCookies) {
      headers.append("Set-Cookie", cookie);
    }
  }
  return new Response(JSON.stringify(data), { status, headers });
}

/**
 * POST /api/superadmin/assume-org
 * Set or clear the assumed-org cookie. Superadmin only. No DB changes.
 * Body (AssumeOrgRequestBody): { orgId: string } to assume an org, or { clear: true } to clear.
 * Browser callers go through lib/assume-org-api.ts so they send this exact shape.
 */
export async function POST({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  let body: Partial<AssumeOrgRequestBody>;
  try {
    body = (await request.json()) as Partial<AssumeOrgRequestBody>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  if (body.clear) {
    const clearCookie = `${ASSUMED_ORG_COOKIE_NAME}=; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=0`;
    return jsonResponse(
      { ok: true, assumedOrgId: null },
      200,
      [clearCookie, buildActiveTeamClearCookie()],
    );
  }

  const orgId = body.orgId;
  if (!orgId || typeof orgId !== "string") {
    return jsonResponse(
      { error: "orgId is required when not clearing", code: "VALIDATION_ERROR" },
      400,
    );
  }

  if (!ObjectId.isValid(orgId)) {
    return jsonResponse({ error: "Invalid orgId", code: "INVALID_ORG_ID" }, 400);
  }

  const org = await db.collection("organizations").findOne({ _id: new ObjectId(orgId) });
  if (!org) {
    return jsonResponse({ error: "Organization not found", code: "ORG_NOT_FOUND" }, 404);
  }

  const maxAge = COOKIE_MAX_AGE_DAYS * 24 * 60 * 60;
  const setCookie = `${ASSUMED_ORG_COOKIE_NAME}=${orgId}; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
  return jsonResponse(
    { ok: true, assumedOrgId: orgId },
    200,
    [setCookie, buildActiveTeamClearCookie()],
  );
}
