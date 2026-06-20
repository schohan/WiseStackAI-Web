/**
 * Mock credit packs for dev/demo when Stripe is not configured.
 */

export interface MockCreditPack {
  id: string;
  credits: number;
  priceUsd: number;
  label: string;
}

export const MOCK_CREDIT_PACKS: MockCreditPack[] = [
  {
    id: "20k",
    credits: 20_000,
    priceUsd: 100,
    label: "20,000 credits ($100)",
  },
  {
    id: "120k",
    credits: 120_000,
    priceUsd: 500,
    label: "120,000 credits ($500)",
  },
  {
    id: "300k",
    credits: 300_000,
    priceUsd: 1000,
    label: "300,000 credits ($1,000)",
  },
];

export function getMockCreditPackById(id: string): MockCreditPack | undefined {
  return MOCK_CREDIT_PACKS.find((p) => p.id === id);
}
