import type { GeneratedAsset, GeneratedMediaKind } from "../../generated-output";
import { MOCK_VIDEO_DATA_URL } from "./mock-clip";

const MEDIA_KINDS: readonly GeneratedMediaKind[] = ["image", "audio", "video"];

/** The media kinds among a model's output modalities. */
export function mediaKinds(outputModalities: readonly string[] | undefined): GeneratedMediaKind[] {
  return (outputModalities ?? []).filter((kind): kind is GeneratedMediaKind =>
    (MEDIA_KINDS as readonly string[]).includes(kind),
  );
}

/** Sample media for mock runs: an SVG card, a short tone, a short clip. Nothing is called. */
export function mockAssets(kinds: readonly GeneratedMediaKind[], prompt: string): GeneratedAsset[] {
  const excerpt = excerptOf(prompt);
  return kinds.map((kind): GeneratedAsset => {
    if (kind === "image") {
      return { kind, url: svgDataUri(excerpt, "MOCK IMAGE", "Generated image"), mimeType: "image/svg+xml", alt: excerpt || "Mock image" };
    }
    if (kind === "audio") {
      return { kind, url: wavDataUri(), mimeType: "audio/wav", alt: excerpt || "Mock audio" };
    }
    return {
      kind,
      url: MOCK_VIDEO_DATA_URL,
      mimeType: "video/mp4",
      alt: excerpt || "Mock video",
      posterUrl: svgDataUri(excerpt, "MOCK VIDEO", "Generated video"),
    };
  });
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
