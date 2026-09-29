import { MissingEnvError, renderZone } from "./zone-lib.ts";

const capIndex = process.argv.indexOf("--cap-file");
const capFile = capIndex >= 0 ? process.argv[capIndex + 1] : undefined;

try {
  const text = await renderZone({
    capFile,
    fetchImpl: capFile ? undefined : fetch,
    write: true,
  });
  process.stdout.write(text);
} catch (err) {
  if (err instanceof MissingEnvError) {
    console.error(err.message);
    process.exit(1);
  }
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
