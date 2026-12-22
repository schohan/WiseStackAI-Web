import { describe, expect, it } from "vitest";
import { readLogConfig } from "./log-config";

describe("readLogConfig", () => {
  it("defaults to the console and a 10 MiB file cap with 10 rotated files", () => {
    const config = readLogConfig({}, true);
    expect(config.sink).toBe("stdout");
    expect(config.level).toBe("info");
    expect(config.file.maxBytes).toBe(10_485_760);
    expect(config.file.backupCount).toBe(10);
    expect(config.file.fileName).toBe("wisestack.log");
  });

  it("keeps files beside stdout only while no external service collects the logs", () => {
    expect(readLogConfig({}).alsoFile).toBe(true);
    expect(readLogConfig({ MONITORING: "0" }).alsoFile).toBe(true);
    expect(readLogConfig({ MONITORING: "1" }).alsoFile).toBe(false);
    expect(readLogConfig({ MONITORING: "1", LOG_FILE_FALLBACK: "on" }).alsoFile).toBe(true);
    expect(readLogConfig({ LOG_FILE_FALLBACK: "off" }).alsoFile).toBe(false);
    // The files are the main sink then, not a second copy.
    expect(readLogConfig({ LOG_SINK: "file", LOG_FILE_FALLBACK: "on" }).alsoFile).toBe(false);
    const splunk = { LOG_SINK: "splunk", SPLUNK_HEC_URL: "https://splunk.example", SPLUNK_HEC_TOKEN: "t" };
    expect(readLogConfig(splunk).alsoFile).toBe(false);
    expect(() => readLogConfig({ LOG_FILE_FALLBACK: "yes" })).toThrow(/LOG_FILE_FALLBACK/);
  });

  it("accepts file rotation settings", () => {
    const config = readLogConfig({
      LOG_SINK: "file",
      LOG_DIR: "/var/log/wisestack",
      LOG_FILE_NAME: "api.log",
      LOG_FILE_MAX_BYTES: "10MB",
      LOG_FILE_BACKUP_COUNT: "3",
      LOG_LEVEL: "debug",
    });
    expect(config.sink).toBe("file");
    expect(config.level).toBe("debug");
    expect(config.file).toEqual({
      directory: "/var/log/wisestack",
      fileName: "api.log",
      maxBytes: 10 * 1024 * 1024,
      backupCount: 3,
    });
  });

  it("accepts MB and GB sizes in any case", () => {
    expect(readLogConfig({ LOG_FILE_MAX_BYTES: "10mb" }).file.maxBytes).toBe(10 * 1024 * 1024);
    expect(readLogConfig({ LOG_FILE_MAX_BYTES: "10 MB" }).file.maxBytes).toBe(10 * 1024 * 1024);
    expect(readLogConfig({ LOG_FILE_MAX_BYTES: "1gb" }).file.maxBytes).toBe(1024 ** 3);
    expect(readLogConfig({ LOG_FILE_MAX_BYTES: "1GB" }).file.maxBytes).toBe(1024 ** 3);
    expect(readLogConfig({ LOG_FILE_MAX_BYTES: "4096" }).file.maxBytes).toBe(4096);
  });

  it("requires a Splunk URL and token when that sink is selected", () => {
    expect(() =>
      readLogConfig({
        LOG_SINK: "splunk",
        SPLUNK_HEC_URL: "https://splunk.example/services/collector/event",
      }),
    ).toThrow(/SPLUNK_HEC_TOKEN/);
    const config = readLogConfig({
      LOG_SINK: "splunk",
      SPLUNK_HEC_URL: "https://splunk.example:8088/services/collector/event",
      SPLUNK_HEC_TOKEN: "hec-token",
      SPLUNK_HEC_INDEX: "wisestack",
      SPLUNK_HEC_SOURCE: "wisestack",
    });
    expect(config.splunk.token).toBe("hec-token");
    expect(config.splunk.index).toBe("wisestack");
  });

  it("rejects a non-positive rotation count and a path as the file name", () => {
    expect(() => readLogConfig({ LOG_FILE_BACKUP_COUNT: "0" })).toThrow(/LOG_FILE_BACKUP_COUNT/);
    expect(() => readLogConfig({ LOG_FILE_MAX_BYTES: "10tb" })).toThrow(/LOG_FILE_MAX_BYTES/);
    expect(() => readLogConfig({ LOG_FILE_MAX_BYTES: "0MB" })).toThrow(/LOG_FILE_MAX_BYTES/);
    expect(() => readLogConfig({ LOG_FILE_NAME: "../api.log" })).toThrow(/LOG_FILE_NAME/);
    expect(() => readLogConfig({ LOG_SINK: "papertrail" })).toThrow(/LOG_SINK/);
  });
});
