import { isProviderAccountLimitFailure, PROVIDER_ACCOUNT_LIMIT_MESSAGE } from "../../../../shared/provider-account-failure";
import { evaluationModelAvailabilityMessage } from "./evaluation-failure-message";

const OPERATOR_FAILURE_KEYS = ["failureCode", "failureDetail", "failureSource"] as const;

/** Drop operator-only failure fields before an org or workspace response. */
export function toCustomerEvaluation<T>(value: T): T {
	if (Array.isArray(value)) {
		return value.map((item) => toCustomerEvaluation(item)) as T;
	}
	if (!value || typeof value !== "object") return value;
	if (value instanceof Date) return value;
	const bsonType = (value as { _bsontype?: string })._bsontype;
	if (bsonType === "ObjectId" || bsonType === "Long" || bsonType === "Decimal128") return value;
	const record = value as Record<string, unknown>;
	const correctedMessage = record.status === "failed" &&
		record.errorMessage === PROVIDER_ACCOUNT_LIMIT_MESSAGE &&
		typeof record.failureDetail === "string" &&
		!isProviderAccountLimitFailure(record.failureDetail)
		? evaluationModelAvailabilityMessage(record.failureDetail)
		: undefined;
	const copy: Record<string, unknown> = {};
	for (const [key, child] of Object.entries(record)) {
		if ((OPERATOR_FAILURE_KEYS as readonly string[]).includes(key)) continue;
		copy[key] = key === "errorMessage" && correctedMessage ? correctedMessage : toCustomerEvaluation(child);
	}
	return copy as T;
}
