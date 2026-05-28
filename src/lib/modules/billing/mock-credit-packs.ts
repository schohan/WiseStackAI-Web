/**
 * Credit packs for mock (non-Stripe) checkout. Prices are display-only.
 */
export interface MockCreditPack {
  id: string;
  credits: number;
  label: string;
  /** Display price in USD (not charged). */
  priceUsd: number;
}

export const MOCK_CREDIT_PACKS: readonly MockCreditPack[] = [
  { id: "100", credits: 100, label: "100 credits", priceUsd: 29 },
  { id: "500", credits: 500, label: "500 credits", priceUsd: 129 },
  { id: "2000", credits: 2000, label: "2,000 credits", priceUsd: 449 },
] as const;

export function getMockCreditPackById(packId: string): MockCreditPack | undefined {
  return MOCK_CREDIT_PACKS.find((p) => p.id === packId);
}
