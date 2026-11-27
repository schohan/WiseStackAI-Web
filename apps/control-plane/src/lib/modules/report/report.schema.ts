import type { ObjectId } from "mongodb";

export const REPORT_SNAPSHOTS_COLLECTION = "reportSnapshots";
export const REPORT_TYPES = [
  "cost_planning",
  "decision_audit",
  "compliance_conformity",
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];
export type ReportFormat = "json" | "csv";

export interface ReportSnapshotDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  type: ReportType;
  schemaVersion: 1;
  generatedAt: Date;
  generatedBy: ObjectId;
  payload: Record<string, unknown>;
}
