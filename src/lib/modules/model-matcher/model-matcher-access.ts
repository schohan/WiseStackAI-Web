/**
 * Superadmins always see Model Matcher. Org plan flags still hide it from everyone else.
 */
export function modelMatcherOpenForViewer(
  flagEnabled: boolean,
  isSuperadmin: boolean,
): boolean {
  return flagEnabled || isSuperadmin;
}
