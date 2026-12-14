import { mockPayments } from "../../../../config";

/** Whether simulated purchases, plan changes and auto top-off may run here. */
export function mockPaymentsEnabled(): boolean {
  return mockPayments.enabled;
}

/** A 403 for the mock billing routes when simulated payments are off; null when they may run. */
export function mockPaymentsDisabledResponse(): Response | null {
  if (mockPaymentsEnabled()) return null;
  return new Response(
    JSON.stringify({
      error: "Simulated payments are turned off on this deployment",
      code: "MOCK_PAYMENTS_DISABLED",
    }),
    { status: 403, headers: { "Content-Type": "application/json" } },
  );
}
