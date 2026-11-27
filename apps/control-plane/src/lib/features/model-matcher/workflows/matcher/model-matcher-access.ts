/**
 * Model Matcher follows the tenant feature flag.
 * A superadmin viewing or assuming the org sees the same state as that tenant.
 */
export function modelMatcherOpenForViewer(flagEnabled: boolean): boolean {
  return flagEnabled;
}
