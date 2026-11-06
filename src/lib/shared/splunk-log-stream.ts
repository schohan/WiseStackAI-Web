import { Writable } from "node:stream";
import type { SplunkLogConfig } from "./log-config";

type FetchImpl = typeof fetch;

/**
 * Batches JSON log lines into Splunk HEC events.
 * Delivery failures are reported on stderr and do not fail the workflow.
 */
export class SplunkLogStream extends Writable {
  private readonly queue: string[] = [];
  private readonly maxQueue = 5000;
  private timer: NodeJS.Timeout | null = null;
  private sending = false;
  private failures = 0;
  private dropped = 0;

  constructor(
    private readonly config: SplunkLogConfig,
    private readonly fetchImpl: FetchImpl = fetch,
  ) {
    super();
  }

  override _write(
    chunk: Buffer | string,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    const text = (typeof chunk === "string" ? chunk : chunk.toString("utf8")).trim();
    if (text) {
      if (this.queue.length >= this.maxQueue) {
        this.dropped += 1;
        this.noteFailure(`splunk log queue full; dropped ${this.dropped}`);
      } else {
        this.queue.push(text);
        this.schedule();
      }
    }
    callback();
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.sending) return;
    const batch = this.queue.splice(0, 50);
    if (batch.length === 0) return;
    this.sending = true;
    try {
      const body = batch
        .map((line) =>
          JSON.stringify({
            event: parseEvent(line),
            source: this.config.source,
            sourcetype: this.config.sourcetype,
            ...(this.config.index ? { index: this.config.index } : {}),
          }),
        )
        .join("");
      const response = await this.fetchImpl(this.config.url, {
        method: "POST",
        headers: {
          Authorization: `Splunk ${this.config.token}`,
          "Content-Type": "application/json",
        },
        body,
      });
      if (!response.ok) {
        this.noteFailure(`splunk log delivery failed: HTTP ${response.status}`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.noteFailure(`splunk log delivery failed: ${message}`);
    } finally {
      this.sending = false;
      if (this.queue.length > 0) this.schedule();
    }
  }

  private schedule(): void {
    if (this.timer || this.sending) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, 200);
    this.timer.unref?.();
  }

  private noteFailure(message: string): void {
    this.failures += 1;
    if (this.failures === 1 || this.failures % 100 === 0) {
      process.stderr.write(`${message}\n`);
    }
  }
}

function parseEvent(line: string): unknown {
  try {
    return JSON.parse(line) as unknown;
  } catch {
    return line;
  }
}
