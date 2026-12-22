import pino from "pino";
import { logger } from "../../lib/shared/logger";

/** Runs `fn` and returns every line the app logger wrote meanwhile, parsed, as the log files would hold it. */
export async function captureLogs(fn: () => Promise<unknown>): Promise<Record<string, unknown>[]> {
  const symbols = pino.symbols as unknown as { streamSym: symbol };
  const target = logger as unknown as Record<symbol, unknown>;
  const { level } = logger;
  const stream = target[symbols.streamSym];
  const raw: string[] = [];
  target[symbols.streamSym] = { write: (line: string) => void raw.push(line) };
  logger.level = "info";
  try {
    await fn();
  } finally {
    logger.level = level;
    target[symbols.streamSym] = stream;
  }
  return raw.map((line) => JSON.parse(line) as Record<string, unknown>);
}
