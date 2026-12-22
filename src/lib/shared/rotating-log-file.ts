import fs from "node:fs";
import path from "node:path";
import { Writable } from "node:stream";
import type { FileLogConfig } from "./log-config";

/** A rotation takes milliseconds; a lock older than this belongs to a process that died. */
const STALE_LOCK_MS = 10_000;

/**
 * Active file stays at or under maxBytes, except a single write that is
 * itself larger than the cap. Completed files are name.1 ... name.{backupCount}.
 * The oldest file past that count is deleted.
 *
 * Several processes may share one file (web, worker and scheduler do, so one file tells the whole
 * story of a request): each line is one append, and only one process rotates at a time.
 * A file that can't be written never stops the app: the problem goes to stderr, once until it clears.
 */
export class RotatingLogFile extends Writable {
  private readonly directory: string;
  private readonly fileName: string;
  private readonly maxBytes: number;
  private readonly backupCount: number;
  private failing = false;

  constructor(config: FileLogConfig) {
    super({ decodeStrings: false });
    this.directory = config.directory;
    this.fileName = config.fileName;
    this.maxBytes = config.maxBytes;
    this.backupCount = config.backupCount;
  }

  override _write(
    chunk: Buffer | string,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    try {
      this.append(typeof chunk === "string" ? chunk : chunk.toString("utf8"));
      this.failing = false;
    } catch (err) {
      if (!this.failing) {
        const reason = err instanceof Error ? err.message : String(err);
        process.stderr.write(`log file not written (${this.activePath()}): ${reason}\n`);
      }
      this.failing = true;
    }
    callback();
  }

  private activePath(): string {
    return path.join(this.directory, this.fileName);
  }

  private append(text: string): void {
    if (!text) return;
    if (this.isFull(Buffer.byteLength(text))) this.rotate(Buffer.byteLength(text));
    try {
      fs.appendFileSync(this.activePath(), text, { mode: 0o640 });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      // The folder is made on the first line, so a process that logs nothing leaves nothing behind.
      fs.mkdirSync(this.directory, { recursive: true });
      fs.appendFileSync(this.activePath(), text, { mode: 0o640 });
    }
  }

  private isFull(incoming: number): boolean {
    const size = fs.statSync(this.activePath(), { throwIfNoEntry: false })?.size ?? 0;
    return size > 0 && size + incoming > this.maxBytes;
  }

  private rotate(incoming: number): void {
    const lock = `${this.activePath()}.lock`;
    if (!this.takeLock(lock)) return; // Another process is rotating; this line may land just before or after.
    try {
      // It may have rotated between our check and the lock.
      if (!this.isFull(incoming)) return;
      const base = this.activePath();
      fs.rmSync(`${base}.${this.backupCount}`, { force: true });
      for (let index = this.backupCount - 1; index >= 1; index -= 1) {
        this.shift(`${base}.${index}`, `${base}.${index + 1}`);
      }
      this.shift(base, `${base}.1`);
    } finally {
      fs.rmSync(lock, { recursive: true, force: true });
    }
  }

  /** mkdir either makes the folder or fails, so only one process gets the lock. */
  private takeLock(lock: string): boolean {
    try {
      fs.mkdirSync(lock);
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      const taken = fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs;
      if (taken !== undefined && Date.now() - taken > STALE_LOCK_MS) fs.rmSync(lock, { recursive: true, force: true });
      return false;
    }
  }

  private shift(from: string, to: string): void {
    if (fs.existsSync(from)) fs.renameSync(from, to);
  }
}
