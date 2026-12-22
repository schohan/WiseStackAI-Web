/**
 * Logs what the app asks of other systems, inside whichever request or job asked: every outgoing
 * HTTP call (model providers, email, catalog sources) and any slow or failed database command.
 * Hosts, paths, status and timing only, never bodies, headers or query strings.
 */
import diagnosticsChannel from "node:diagnostics_channel";
import type { MongoClient } from "mongodb";
import { asyncLocalStorage, type RequestStore } from "../request-context";
import { logger } from "./logger";
import { loggablePath } from "./request-log";

const SLOW_DB_COMMAND_MS = 500;

interface OutgoingRequest {
  origin?: string | URL;
  method?: string;
  path?: string;
}

interface OutgoingCall {
  store: RequestStore | undefined;
  startedAt: number;
  status?: number;
}

let watchingCalls = false;

/** Watches Node's own `fetch`, which reports every call on these channels. Safe to call twice. */
export function watchOutgoingCalls(): void {
  if (watchingCalls) return;
  watchingCalls = true;
  const calls = new WeakMap<object, OutgoingCall>();
  // Sending a log line to Splunk must not write another log line.
  const ownLogs = process.env.SPLUNK_HEC_URL ? URL.parse(process.env.SPLUNK_HEC_URL)?.origin : undefined;

  const finish = (request: OutgoingRequest, error?: unknown) => {
    const call = calls.get(request);
    if (!call) return;
    calls.delete(request);
    const fields = {
      method: request.method,
      // `host` is this machine, on every line.
      to: URL.parse(String(request.origin))?.host,
      path: loggablePath(request.path ?? ""),
      ...(call.status ? { status: call.status } : {}),
      durationMs: Math.round(performance.now() - call.startedAt),
      ...(error ? { err: error } : {}),
    };
    const write = () => logger[error || (call.status ?? 0) >= 400 ? "warn" : "info"](fields, "outgoing call");
    // The answer arrives outside the request that asked for it.
    if (call.store) asyncLocalStorage.run(call.store, write);
    else write();
  };

  diagnosticsChannel.subscribe("undici:request:create", (message) => {
    const { request } = message as { request: OutgoingRequest };
    if (ownLogs && String(request.origin) === ownLogs) return;
    calls.set(request, { store: asyncLocalStorage.getStore(), startedAt: performance.now() });
  });
  diagnosticsChannel.subscribe("undici:request:headers", (message) => {
    const { request, response } = message as { request: OutgoingRequest; response: { statusCode: number } };
    const call = calls.get(request);
    if (call) call.status = response.statusCode;
  });
  diagnosticsChannel.subscribe("undici:request:trailers", (message) => {
    finish((message as { request: OutgoingRequest }).request);
  });
  diagnosticsChannel.subscribe("undici:request:error", (message) => {
    const { request, error } = message as { request: OutgoingRequest; error: unknown };
    finish(request, error);
  });
}

/** Commands that wait on purpose: change streams and cursors held open for the next event. */
const WAITING_COMMANDS = new Set(["getMore", "hello", "ismaster"]);

/** Counts a client's commands for the request's closing line, and logs the slow and failed ones. */
export function watchDatabase(client: MongoClient): void {
  const collections = new Map<number, string>();
  client.on("commandStarted", (event) => {
    const target = event.command[event.commandName] as unknown;
    if (typeof target === "string") collections.set(event.requestId, target);
  });
  const ended = (event: { requestId: number; commandName: string; duration: number }) => {
    const collection = collections.get(event.requestId);
    collections.delete(event.requestId);
    const db = asyncLocalStorage.getStore()?.db;
    if (db) {
      db.calls += 1;
      db.ms += event.duration;
    }
    return { command: event.commandName, ...(collection ? { collection } : {}), durationMs: event.duration };
  };
  client.on("commandSucceeded", (event) => {
    const fields = ended(event);
    if (event.duration >= SLOW_DB_COMMAND_MS && !WAITING_COMMANDS.has(event.commandName)) {
      logger.warn(fields, "slow database command");
    }
  });
  client.on("commandFailed", (event) => {
    const fields = ended(event);
    // A closed change stream ends in a failed getMore.
    if (!WAITING_COMMANDS.has(event.commandName)) logger.warn({ ...fields, err: event.failure }, "database command failed");
  });
}
