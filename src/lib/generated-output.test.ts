import { describe, expect, it } from "vitest";
import {
  promptHasMedia,
  promptOutputKinds,
  promptOutputKindsFromModel,
  promptPlaceholder,
  safeMediaSrc,
} from "./generated-output";

describe("prompt output kinds", () => {
  it("keeps a text model on text", () => {
    expect(promptOutputKinds(["Chat", "Text-to-text"])).toEqual(["text"]);
    expect(promptHasMedia(["text"])).toBe(false);
  });

  it("maps image, audio, and video capabilities", () => {
    expect(promptOutputKinds(["Text-to-image", "Image editing"])).toEqual(["image"]);
    expect(promptOutputKinds(["Text-to-speech", "Audio-to-audio"])).toEqual(["audio"]);
    expect(promptOutputKinds(["Text-to-video", "Image-to-video"])).toEqual(["video"]);
    expect(promptHasMedia(["video"])).toBe(true);
  });

  it("keeps text when a model also generates media", () => {
    expect(promptOutputKinds(["Chat", "Text-to-image"])).toEqual(["text", "image"]);
  });

  it("uses catalog output modalities ahead of input capability chips", () => {
    expect(
      promptOutputKindsFromModel({
        capabilities: ["Vision", "Video understanding", "Speech-to-text", "Text-to-video"],
        outputModalities: ["video"],
      }),
    ).toEqual(["video"]);
  });

  it("falls back to text when the model has no recognized output", () => {
    expect(promptOutputKinds([])).toEqual(["text"]);
    expect(promptOutputKinds(["Unknown chip"])).toEqual(["text"]);
  });

  it("asks for the kind of output the model generates", () => {
    expect(promptPlaceholder(["Text-to-video"])).toMatch(/video/i);
    expect(promptPlaceholder(["Text-to-image"])).toMatch(/image/i);
    expect(promptPlaceholder(["Text-to-speech"])).toMatch(/audio/i);
    expect(promptPlaceholder(["Chat"])).toMatch(/Ask this model/);
  });

  it("accepts http urls and matching data urls", () => {
    expect(safeMediaSrc("https://cdn.example/clip.mp4", "video")).toBe(
      "https://cdn.example/clip.mp4",
    );
    expect(safeMediaSrc("data:image/svg+xml,abc", "image")).toBe("data:image/svg+xml,abc");
    expect(safeMediaSrc("data:text/html,hi", "image")).toBeNull();
    expect(safeMediaSrc("javascript:alert(1)", "video")).toBeNull();
  });
});