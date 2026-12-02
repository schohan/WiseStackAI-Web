import type { ObjectId } from "mongodb";
import type { GoldenDatasetSample } from "./golden-dataset.schema";

/**
 * A rule-based scan for personal data and secrets in test cases. It runs in the control plane
 * whenever a dataset version is stored. Findings record what was found and where (type, case
 * id, field, count), never the matched text, so the scan result itself never holds personal data.
 * Masking replaces each match with a token such as `[EMAIL]`.
 */

export const PII_TYPES = ["secret", "email", "card", "iban", "ssn", "phone", "ip", "name"] as const;
export type PiiType = (typeof PII_TYPES)[number];

export const PII_TYPE_LABELS: Record<PiiType, string> = {
  secret: "API keys and secrets",
  email: "Email addresses",
  card: "Payment card numbers",
  iban: "Bank account numbers (IBAN)",
  ssn: "US Social Security numbers",
  phone: "Phone numbers",
  ip: "IP addresses",
  name: "Labelled personal names",
};

const TOKENS: Record<PiiType, string> = {
  secret: "[SECRET]",
  email: "[EMAIL]",
  card: "[CARD]",
  iban: "[IBAN]",
  ssn: "[SSN]",
  phone: "[PHONE]",
  ip: "[IP]",
  name: "[NAME]",
};

/** "not_scanned" is the absence of a scan (versions stored before scanning existed). */
export type PiiScanStatus = "clean" | "findings" | "masked" | "acknowledged";

export interface PiiFinding {
  type: PiiType;
  caseId: string;
  field: string;
  count: number;
}

export interface DatasetPiiScan {
  status: PiiScanStatus;
  scannedAt: Date;
  /** Matches per type across the whole version. */
  totals: Partial<Record<PiiType, number>>;
  casesAffected: number;
  /** At most MAX_FINDINGS rows; `truncated` says more exist. */
  findings: PiiFinding[];
  truncated?: boolean;
  /** Set when someone accepted the findings instead of fixing them. */
  acknowledged?: { by: ObjectId; at: Date; justification: string };
  /** Set on a version made by masking or excluding cases from an earlier one. */
  derivedFrom?: { version: number; action: "mask" | "exclude" };
}

export const MAX_FINDINGS = 500;

// ── Detectors ──────────────────────────────────────────────────────

function luhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

function ibanValid(raw: string): boolean {
  const iban = raw.replace(/\s+/g, "").toUpperCase();
  if (iban.length < 15 || iban.length > 34) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const value = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const digit of value) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

interface Detector {
  type: PiiType;
  pattern: RegExp;
  /** Extra check on the match; false keeps the text as it is. */
  accept?: (match: string) => boolean;
  /** For label-led detectors: mask only the captured value, keeping the label. */
  group?: number;
}

/**
 * Order matters: earlier detectors replace their matches first, so a card number is never also
 * counted as a phone number, and the token text can't match a later detector.
 */
const DETECTORS: Detector[] = [
  {
    type: "secret",
    pattern:
      /\b(?:sk|pk|rk)[-_](?:live|test|proj|ant)[-_][A-Za-z0-9_-]{12,}|\bsk-[A-Za-z0-9]{20,}|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bxox[abprs]-[A-Za-z0-9-]{10,}|\bAIza[0-9A-Za-z_-]{35}\b|\bBearer\s+[A-Za-z0-9._~+/-]{20,}=*/g,
  },
  { type: "email", pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g },
  {
    type: "card",
    pattern: /\b\d(?:[ -]?\d){12,18}\b/g,
    accept: (match) => {
      const digits = match.replace(/\D/g, "");
      return digits.length >= 13 && digits.length <= 19 && luhn(digits);
    },
  },
  {
    type: "iban",
    pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g,
    accept: ibanValid,
  },
  { type: "ssn", pattern: /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g },
  {
    type: "phone",
    // Not inside a longer run of digit groups (order numbers, unmasked card-like ids).
    pattern: /(?<![\w+]|\d[ .-])(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,4}\)[ .-]?|\d{2,4}[ .-])\d{3,4}[ .-]\d{3,4}(?![\w-]|[ .-]\d)/g,
    accept: (match) => {
      const digits = match.replace(/\D/g, "");
      return digits.length >= 9 && digits.length <= 15;
    },
  },
  {
    type: "ip",
    pattern: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
    accept: (match) => !["0.0.0.0", "127.0.0.1", "255.255.255.255"].includes(match),
  },
  {
    type: "name",
    pattern:
      /\b((?:Full name|Patient name|Customer name|Name|Patient|Customer|Client|Employee|Member|Applicant|Claimant|Passenger)\s*:\s*)([A-Z][a-z'’-]+(?: [A-Z][a-z'’-]+){0,3})/g,
    group: 2,
  },
];

/** Masks one string and counts what it replaced, by type. */
export function maskText(text: string): { text: string; counts: Partial<Record<PiiType, number>> } {
  const counts: Partial<Record<PiiType, number>> = {};
  let out = text;
  for (const detector of DETECTORS) {
    out = out.replace(detector.pattern, (match, ...groups: unknown[]) => {
      if (detector.accept && !detector.accept(match)) return match;
      counts[detector.type] = (counts[detector.type] ?? 0) + 1;
      if (detector.group) {
        const label = String(groups[0] ?? "");
        return `${label}${TOKENS[detector.type]}`;
      }
      return TOKENS[detector.type];
    });
  }
  return { text: out, counts };
}

// ── Walking test cases ─────────────────────────────────────────────

/** Fields holding text a person or model wrote. Ids, tags and file references are left alone. */
const SCANNED_FIELDS = [
  "input",
  "context",
  "expected",
  "reference",
  "referenceContexts",
  "scenario",
  "expectedOutcome",
  "rubric",
  "observation",
  "metadata",
  "environment",
] as const;

/** A deep copy of a JSON value with every string passed through `fn`. Object keys are kept. */
function mapStrings(value: unknown, fn: (text: string) => string): unknown {
  if (typeof value === "string") return fn(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, fn));
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) out[key] = mapStrings(item, fn);
    return out;
  }
  return value;
}

/** Masks a case's text fields; returns the masked case and what each field held. */
export function maskSample(sample: GoldenDatasetSample): {
  sample: GoldenDatasetSample;
  findings: PiiFinding[];
} {
  const masked: Record<string, unknown> = { ...sample };
  const findings: PiiFinding[] = [];
  for (const field of SCANNED_FIELDS) {
    if (masked[field] === undefined) continue;
    const perType: Partial<Record<PiiType, number>> = {};
    masked[field] = mapStrings(masked[field], (text) => {
      const result = maskText(text);
      for (const [type, count] of Object.entries(result.counts) as Array<[PiiType, number]>) {
        perType[type] = (perType[type] ?? 0) + count;
      }
      return result.text;
    });
    for (const type of PII_TYPES) {
      if (perType[type]) findings.push({ type, caseId: sample.id, field, count: perType[type]! });
    }
  }
  return { sample: masked as unknown as GoldenDatasetSample, findings };
}

/** Scans a version's cases. Nothing is changed; only what was found and where is recorded. */
export function scanSamples(samples: GoldenDatasetSample[], now = new Date()): DatasetPiiScan {
  const all: PiiFinding[] = [];
  for (const sample of samples) all.push(...maskSample(sample).findings);
  const totals: Partial<Record<PiiType, number>> = {};
  for (const finding of all) totals[finding.type] = (totals[finding.type] ?? 0) + finding.count;
  return {
    status: all.length > 0 ? "findings" : "clean",
    scannedAt: now,
    totals,
    casesAffected: new Set(all.map((finding) => finding.caseId)).size,
    findings: all.slice(0, MAX_FINDINGS),
    ...(all.length > MAX_FINDINGS ? { truncated: true } : {}),
  };
}

/** Scans free text such as pasted synthesis contexts. */
export function scanTexts(texts: string[]): Partial<Record<PiiType, number>> {
  const totals: Partial<Record<PiiType, number>> = {};
  for (const text of texts) {
    for (const [type, count] of Object.entries(maskText(text).counts) as Array<[PiiType, number]>) {
      totals[type] = (totals[type] ?? 0) + count;
    }
  }
  return totals;
}

/** Whether a scan leaves nothing open: clean, masked, or findings someone accepted. */
export function piiScanIsSettled(scan: DatasetPiiScan | undefined | null): boolean {
  return Boolean(scan && scan.status !== "findings");
}

/** "Email addresses (3), Phone numbers (1)". */
export function describePiiTotals(totals: Partial<Record<PiiType, number>>): string {
  return PII_TYPES.filter((type) => totals[type])
    .map((type) => `${PII_TYPE_LABELS[type]} (${totals[type]})`)
    .join(", ");
}
