import { capabilityDocumentJson } from "../../apps/control-plane/src/lib/agent-access/capability-document.ts";
import { MissingEnvError, publishZone, renderZone } from "./zone-lib.ts";

const apply = process.argv.includes("--apply");

try {
  const zoneText = await renderZone({
    capBytes: Buffer.from(capabilityDocumentJson()),
    write: true,
  });
  const result = await publishZone({
    apply,
    zoneText,
    fetchImpl: fetch,
  });
  process.stdout.write(
    `${result.applied ? "applied" : "dry-run"}\n${JSON.stringify(result.changes, null, 2)}\n`,
  );
} catch (err) {
  if (err instanceof MissingEnvError) {
    console.error(err.message);
    process.exit(1);
  }
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
