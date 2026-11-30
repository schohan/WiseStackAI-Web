interface DraftScope {
	userId: string;
	orgId: string;
	workspaceId: string;
	teamId?: string;
	flowId?: string;
}

export function createWorkspaceCreationDraft<T>(
	kind: "quick-compare" | "benchmark",
	{ userId, orgId, workspaceId, teamId, flowId }: DraftScope,
	schema: { safeParse(input: unknown): { success: true; data: T } | { success: false } },
) {
	const key = `wisestack:creation-draft:v1:${JSON.stringify([kind, userId, orgId, workspaceId, teamId, flowId])}`;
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
