import fs from "node:fs";
import path from "node:path";
import { Writable } from "node:stream";
import type { FileLogConfig } from "./log-config";

/**
 * Active file stays at or under maxBytes, except a single write that is
 * itself larger than the cap. Completed files are name.1 ... name.{backupCount}.
 * The oldest file past that count is deleted.
 */
export class RotatingLogFile extends Writable {
  private readonly directory: string;
  private readonly fileName: string;
  private readonly maxBytes: number;
  private readonly backupCount: number;

  constructor(config: FileLogConfig) {
    super();
    this.directory = config.directory;
    this.fileName = config.fileName;
    this.maxBytes = config.maxBytes;
    this.backupCount = config.backupCount;
    fs.mkdirSync(this.directory, { recursive: true });
  }

  override _write(
    chunk: Buffer | string,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    try {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      this.append(text);
      callback();
    } catch (err) {
      callback(err instanceof Error ? err : new Error(String(err)));
    }
  }

  private activePath(): string {
    return path.join(this.directory, this.fileName);
  }

  private append(text: string): void {
    if (!text) return;
    const bytes = Buffer.byteLength(text);
    const active = this.activePath();
    const size = fs.existsSync(active) ? fs.statSync(active).size : 0;
    if (size > 0 && size + bytes > this.maxBytes) {
      this.rotate();
    }
    fs.appendFileSync(active, text);
  }

  private rotate(): void {
    const base = this.activePath();
    const oldest = `${base}.${this.backupCount}`;
    if (fs.existsSync(oldest)) fs.rmSync(oldest);
    for (let index = this.backupCount - 1; index >= 1; index -= 1) {
      this.shift(`${base}.${index}`, `${base}.${index + 1}`);
    }
    this.shift(base, `${base}.1`);
  }

  private shift(from: string, to: string): void {
    if (!fs.existsSync(from)) return;
    if (fs.existsSync(to)) fs.rmSync(to);
    fs.renameSync(from, to);
  }
}
