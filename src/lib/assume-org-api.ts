/**
 * Browser-side calls to POST /api/superadmin/assume-org. The route takes its body type from
 * here, so every caller (header switcher, admin tenant page) sends the shape the route reads.
 * Runbook: docs/runbooks/05-roles-and-access.md.
 */
export const ASSUME_ORG_PATH = "/api/superadmin/assume-org";

/** `{ orgId }` assumes that organization; `{ clear: true }` goes back to the superadmin's own view. */
export type AssumeOrgRequestBody = { orgId: string; clear?: never } | { clear: true; orgId?: never };

export function assumeOrgRequestInit(body: AssumeOrgRequestBody): RequestInit {
	return {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
		credentials: "include",
	};
}

/** Sets the assumed-org cookie for `orgId`. Superadmin only. */
export function assumeOrg(orgId: string): Promise<Response> {
	return fetch(ASSUME_ORG_PATH, assumeOrgRequestInit({ orgId }));
}

/** Clears the assumed-org cookie. */
export function clearAssumedOrg(): Promise<Response> {
	return fetch(ASSUME_ORG_PATH, assumeOrgRequestInit({ clear: true }));
}

/** Where the app opens once an organization is assumed. */
export const ASSUMED_ORG_HOME = "/app";

/**
 * Assumes `orgId` and opens the app as that organization. The admin tenant page and each row of
 * the tenants list use this, so both entry points share one path. Resolves false when the
 * route refused (nothing is opened); the caller shows the error.
 */
export async function assumeOrgAndOpenApp(
	orgId: string,
	open: (url: string) => void = (url) => window.location.assign(url),
): Promise<boolean> {
	try {
		const res = await assumeOrg(orgId);
		if (!res.ok) return false;
	} catch {
		return false;
	}
	open(ASSUMED_ORG_HOME);
	return true;
}
