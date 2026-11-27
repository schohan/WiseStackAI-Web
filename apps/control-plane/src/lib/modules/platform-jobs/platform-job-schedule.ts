import {
  PlatformJobValidationError,
  type PlatformJobCadence,
  type PlatformJobSchedule,
} from "./platform-job.schema";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

function requireInt(value: unknown, min: number, max: number, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new PlatformJobValidationError(`${field} must be an integer from ${min} to ${max}`);
  }
  return value;
}

export function parsePlatformJobSchedule(input: unknown): PlatformJobSchedule {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new PlatformJobValidationError("A schedule is required");
  }
  const raw = input as Record<string, unknown>;
  const cadence = raw.cadence;
  if (cadence !== "hourly" && cadence !== "daily" && cadence !== "weekly") {
    throw new PlatformJobValidationError("Schedule must be hourly, daily, or weekly");
  }
  const minuteUtc = requireInt(raw.minuteUtc, 0, 59, "minuteUtc");
  const hourUtc = cadence === "hourly" ? 0 : requireInt(raw.hourUtc, 0, 23, "hourUtc");
  const weekdayUtc = cadence === "weekly" ? requireInt(raw.weekdayUtc, 0, 6, "weekdayUtc") : 0;
  return { cadence, minuteUtc, hourUtc, weekdayUtc };
}

/** Next UTC slot strictly after `from`. */
export function computeNextRunAt(schedule: PlatformJobSchedule, from: Date): Date {
  if (schedule.cadence === "hourly") {
    const candidate = new Date(Date.UTC(
      from.getUTCFullYear(),
      from.getUTCMonth(),
      from.getUTCDate(),
      from.getUTCHours(),
      schedule.minuteUtc,
      0,
      0,
    ));
    if (candidate.getTime() <= from.getTime()) {
      candidate.setUTCHours(candidate.getUTCHours() + 1);
    }
    return candidate;
  }

  const candidate = new Date(Date.UTC(
    from.getUTCFullYear(),
    from.getUTCMonth(),
    from.getUTCDate(),
    schedule.hourUtc,
    schedule.minuteUtc,
    0,
    0,
  ));

  if (schedule.cadence === "weekly") {
    const delta = (schedule.weekdayUtc - candidate.getUTCDay() + 7) % 7;
    candidate.setUTCDate(candidate.getUTCDate() + delta);
  }

  if (candidate.getTime() <= from.getTime()) {
    candidate.setUTCDate(candidate.getUTCDate() + (schedule.cadence === "weekly" ? 7 : 1));
  }
  return candidate;
}

export function schedulesEqual(left: PlatformJobSchedule, right: PlatformJobSchedule): boolean {
  return left.cadence === right.cadence
    && left.minuteUtc === right.minuteUtc
    && left.hourUtc === right.hourUtc
    && left.weekdayUtc === right.weekdayUtc;
}

export function formatPlatformJobSchedule(schedule: PlatformJobSchedule): string {
  const minute = String(schedule.minuteUtc).padStart(2, "0");
  const hour = String(schedule.hourUtc).padStart(2, "0");
  if (schedule.cadence === "hourly") return `Hourly at :${minute} UTC`;
  if (schedule.cadence === "daily") return `Daily at ${hour}:${minute} UTC`;
  return `Weekly on ${WEEKDAYS[schedule.weekdayUtc] ?? "Sunday"} at ${hour}:${minute} UTC`;
}

export function isPlatformJobCadence(value: string): value is PlatformJobCadence {
  return value === "hourly" || value === "daily" || value === "weekly";
}
