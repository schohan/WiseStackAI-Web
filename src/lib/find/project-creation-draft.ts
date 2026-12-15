interface DraftScope {
	userId: string;
	orgId: string;
	projectId: string;
	teamId?: string;
	flowId?: string;
}

export function createProjectCreationDraft<T>(
	kind: "quick-compare" | "benchmark",
	{ userId, orgId, projectId, teamId, flowId }: DraftScope,
	schema: { safeParse(input: unknown): { success: true; data: T } | { success: false } },
) {
	const key = `wisestack:creation-draft:v1:${JSON.stringify([kind, userId, orgId, projectId, teamId, flowId])}`;
	return {
		read(): T | null {
			try {
				const raw = window.localStorage.getItem(key);
				if (raw === null) return null;
				const result = schema.safeParse(JSON.parse(raw));
				return result.success ? result.data : null;
			} catch {
				return null;
			}
		},
		save(value: T): boolean {
			try {
				window.localStorage.setItem(key, JSON.stringify(value));
				return true;
			} catch {
				return false;
			}
		},
		clear(): void {
			try {
				window.localStorage.removeItem(key);
			} catch {
				/* Storage may be unavailable. */
			}
		},
	};
}
