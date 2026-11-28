import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ModelMatcherRunOutput } from "@contracts";

type GeneratedAsset = NonNullable<ModelMatcherRunOutput["assets"]>[number];

const MEDIA_KINDS = ["image", "audio", "video"] as const;
type MediaKind = (typeof MEDIA_KINDS)[number];

const clipPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../apps/execution-plane/app/jobs/model_matcher/fixtures/mock-clip.mp4",
);
const videoDataUri = `data:video/mp4;base64,${readFileSync(clipPath).toString("base64")}`;

export function mediaKinds(outputModalities: readonly string[] | undefined): MediaKind[] {
  if (!outputModalities?.length) return [];
  return outputModalities.filter((kind): kind is MediaKind =>
    (MEDIA_KINDS as readonly string[]).includes(kind),
  );
}

export function mockAssets(kinds: readonly string[], prompt: string): GeneratedAsset[] {
  const excerpt = excerptOf(prompt);
  const assets: GeneratedAsset[] = [];
  for (const kind of kinds) {
    if (kind === "image") {
      assets.push({
        kind: "image",
        url: svgDataUri(excerpt, "MOCK IMAGE", "Generated image"),
        mime_type: "image/svg+xml",
        alt: excerpt || "Mock image",
      });
    } else if (kind === "audio") {
      assets.push({
        kind: "audio",
        url: wavDataUri(),
        mime_type: "audio/wav",
        alt: excerpt || "Mock audio",
      });
    } else if (kind === "video") {
      assets.push({
        kind: "video",
        url: videoDataUri,
        mime_type: "video/mp4",
        alt: excerpt || "Mock video",
        poster_url: svgDataUri(excerpt, "MOCK VIDEO", "Generated video"),
      });
    }
  }
  return assets;
}

function excerptOf(prompt: string): string {
  return prompt.replace(/\s+/g, " ").trim().slice(0, 160);
}

function xml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function wrap(text: string, width = 46): string[] {
  const words = text.split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > width && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
    if (lines.length === 4) break;
  }
  if (current && lines.length < 4) lines.push(current);
  return lines;
}

function svgDataUri(prompt: string, label: string, title: string): string {
  const lines = wrap(prompt);
  const body = (lines.length > 0 ? lines : ["Sample response"])
    .map(
      (line, index) =>
        `<text x="40" y="${168 + index * 28}" fill="#e2e8f0" font-size="18" font-family="ui-sans-serif, system-ui, sans-serif">${xml(line)}</text>`,
    )
    .join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="#1e293b"/><stop offset="1" stop-color="#0f766e"/>` +
    `</linearGradient></defs>` +
    `<rect width="640" height="360" fill="url(#g)"/>` +
    `<text x="40" y="72" fill="#99f6e4" font-size="14" letter-spacing="2" font-family="ui-sans-serif, system-ui, sans-serif">${xml(label)}</text>` +
    `<text x="40" y="118" fill="#ffffff" font-size="28" font-family="ui-sans-serif, system-ui, sans-serif">${xml(title)}</text>` +
    `${body}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function wavDataUri(): string {
  const rate = 8000;
  const count = Math.floor(rate * 0.7);
  const frequency = 440;
  const pcm = Buffer.alloc(count * 2);
  for (let index = 0; index < count; index += 1) {
    const fade = Math.min(1, index / 240, (count - index) / 240);
    const sample = Math.max(
      -32767,
      Math.min(32767, Math.round(fade * 12000 * Math.sin((2 * Math.PI * frequency * index) / rate))),
    );
    pcm.writeInt16LE(sample, index * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return `data:audio/wav;base64,${Buffer.concat([header, pcm]).toString("base64")}`;
}
