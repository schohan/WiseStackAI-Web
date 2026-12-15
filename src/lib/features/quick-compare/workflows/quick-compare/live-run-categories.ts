export const LIVE_RUN_CATEGORY_IDS = [
  "text-generation",
  "reasoning",
  "code",
  "structured-outputs",
  "tools",
  "text-to-image",
] as const;

export type LiveRunCategoryId = (typeof LIVE_RUN_CATEGORY_IDS)[number];

export function isLiveRunCategory(categoryId: string): boolean {
  return (LIVE_RUN_CATEGORY_IDS as readonly string[]).includes(categoryId);
}
