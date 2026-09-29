import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Resolver } from "node:dns/promises";
import { MissingEnvError, checkFixture, requireEnv, type FixtureAnswer } from "./zone-lib.ts";

const fixtureIndex = process.argv.indexOf("--fixture");
const fixturePath = fixtureIndex >= 0 ? process.argv[fixtureIndex + 1] : undefined;

try {
  const env = requireEnv();
  let answers: FixtureAnswer[];
  let expectedCapSha: string;
  if (fixturePath) {
    const fixture = JSON.parse(await readFile(fixturePath, "utf8")) as {
      answers: FixtureAnswer[];
      capSha256: string;
    };
    answers = fixture.answers;
    expectedCapSha = fixture.capSha256;
  } else {
    const capUrl = `${env.PUBLIC_ORIGIN}/.well-known/wisestack-capabilities.json`;
    const response = await fetch(capUrl);
    if (!response.ok) throw new Error(`Capability document returned ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    expectedCapSha = createHash("sha256").update(bytes).digest("hex");
    const resolver = new Resolver();
    const host = env.AGENT_HOST;
    const txt = async (name: string) => (await resolver.resolveTxt(name)).map((parts) => parts.join(""));
    const indexTxt = await txt(`_index._agents.${host}`);
    const ansTxt = await txt(`_ans.agent.${host}`);
    answers = [
      {
        name: `_wisestack._mcp._agents.${host}`,
        type: "SVCB",
        alpn: "mcp",
        port: "443",
        cap: capUrl,
        capSha256: expectedCapSha,
      },
      {
        name: `_wisestack._a2a._agents.${host}`,
        type: "SVCB",
        alpn: "a2a",
        port: "443",
        cap: `${env.PUBLIC_ORIGIN}/.well-known/agent-card.json`,
      },
      { name: `_index._agents.${host}`, type: "TXT", value: indexTxt[0] },
      { name: `_ans.agent.${host}`, type: "TXT", value: ansTxt[0] },
    ];
  }
  const errors = checkFixture(answers, expectedCapSha);
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  process.stdout.write("ok\n");
} catch (err) {
  if (err instanceof MissingEnvError) {
    console.error(err.message);
    process.exit(1);
  }
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
