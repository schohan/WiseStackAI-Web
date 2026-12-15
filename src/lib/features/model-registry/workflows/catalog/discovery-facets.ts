import { matchesDiscoveryTasks, type DiscoveryCategory } from "./discovery-categories";

export function countDiscoveryMatches<Row>(
  rows: readonly Row[],
  categories: readonly DiscoveryCategory[],
  capabilities: (row: Row) => string[],
  matchesRefinements: (row: Row) => boolean = () => true,
) {
  const counts = { all: 0, categories: {} as Record<string, number>, tasks: {} as Record<string, Record<string, number>> };
  const refinedRows = rows.filter(matchesRefinements);
  counts.all = refinedRows.length;
  for (const category of categories) {
    counts.categories[category.id] = refinedRows.filter((row) =>
      matchesDiscoveryTasks(category.tasks, capabilities(row)),
    ).length;
    counts.tasks[category.id] = Object.fromEntries(category.tasks.map((task) => [
      task.id,
      refinedRows.filter((row) => matchesDiscoveryTasks([task], capabilities(row))).length,
    ]));
  }
  return counts;
}

export type DiscoveryCounts = ReturnType<typeof countDiscoveryMatches>;
