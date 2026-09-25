/** Inclusive calendar-day bounds. `YYYY-MM-DD` is interpreted as a UTC day. */

export function parseAdminDateBound(
  value: string | undefined | null,
  bound: "start" | "end",
): Date | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;

  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (day) {
    const year = Number(day[1]);
    const month = Number(day[2]);
    const date = Number(day[3]);
    if (month < 1 || month > 12 || date < 1 || date > 31) return undefined;
    return bound === "start"
      ? new Date(Date.UTC(year, month - 1, date, 0, 0, 0, 0))
      : new Date(Date.UTC(year, month - 1, date, 23, 59, 59, 999));
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function timestampInAdminDateRange(
  iso: string,
  from?: string,
  to?: string,
): boolean {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return false;
  const start = parseAdminDateBound(from, "start");
  const end = parseAdminDateBound(to, "end");
  if (start && at < start.getTime()) return false;
  if (end && at > end.getTime()) return false;
  return true;
}
