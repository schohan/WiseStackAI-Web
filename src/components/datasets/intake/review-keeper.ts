/**
 * Keeps changes to generated questions on the server as they are made: waits for a pause, sends one
 * request at a time, and holds on to anything that couldn't be sent.
 */
import type { ReviewEdit, ReviewPatch } from "../../../lib/features/golden-synthesis/workflows/synthesis/review-edits";

export type KeepState = "kept" | "keeping" | "failed" | "conflict";

export type KeepReply = { revision: number; nameTaken: boolean } | { conflict: true } | { error: string };

const PAUSE_MS = 800;

/** `older` with `newer` made after it. */
function merge(older: ReviewPatch, newer: ReviewPatch): ReviewPatch {
	const edits = new Map<string, ReviewEdit>();
	for (const edit of [...older.edits, ...newer.edits]) edits.set(edit.id, { ...edits.get(edit.id), ...edit });
	return { ...older, ...newer, edits: [...edits.values()] };
}

export class ReviewKeeper {
	private pending: ReviewPatch | null = null;
	private sending: Promise<boolean> | null = null;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private conflicted = false;

	constructor(
		/** The last change the server has, sent back so two open pages can't overwrite each other. */
		public revision: number,
		private send: (body: ReviewPatch & { revision: number }, leaving: boolean) => Promise<KeepReply>,
		private onstate: (state: KeepState, detail: { error?: string; nameTaken?: boolean }) => void,
	) {}

	change(patch: Partial<ReviewPatch>) {
		this.pending = merge(this.pending ?? { edits: [] }, { edits: [], ...patch });
		if (this.conflicted) return;
		this.onstate("keeping", {});
		clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.flush(), PAUSE_MS);
	}

	/** Sends what is waiting. True when the server has every change. */
	async flush(leaving = false): Promise<boolean> {
		clearTimeout(this.timer);
		while (this.sending) if (!(await this.sending)) return false;
		if (this.conflicted) return false;
		if (!this.pending) return true;
		const patch = this.pending;
		this.pending = null;
		this.sending = this.sendOne(patch, leaving);
		const sent = await this.sending;
		return sent && (this.pending === null || this.flush(leaving));
	}

	private async sendOne(patch: ReviewPatch, leaving: boolean): Promise<boolean> {
		let reply: KeepReply;
		try {
			reply = await this.send({ revision: this.revision, ...patch }, leaving);
		} catch {
			reply = { error: "" };
		}
		this.sending = null;
		if ("revision" in reply) {
			this.revision = reply.revision;
			this.onstate(this.pending ? "keeping" : "kept", { nameTaken: reply.nameTaken });
			return true;
		}
		this.pending = merge(patch, this.pending ?? { edits: [] });
		clearTimeout(this.timer);
		this.conflicted = "conflict" in reply;
		this.onstate(this.conflicted ? "conflict" : "failed", "error" in reply && reply.error ? { error: reply.error } : {});
		return false;
	}
}
