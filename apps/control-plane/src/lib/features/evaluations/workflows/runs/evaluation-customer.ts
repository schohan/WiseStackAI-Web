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
	const copy: Record<string, unknown> = {};
	for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
		if ((OPERATOR_FAILURE_KEYS as readonly string[]).includes(key)) continue;
		copy[key] = toCustomerEvaluation(child);
	}
	return copy as T;
}
