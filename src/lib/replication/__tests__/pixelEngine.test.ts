import { describe, expect, it } from "vitest";
import { isColoredStampPixel, isPaperPixel, rgbToHex } from "../pixelEngine";

describe("Pixel Engine — Stamp & Paper Separation", () => {
  it("isolates red and blue stamp ink while ignoring black text and white paper", () => {
    // Red ministry stamp ink
    expect(isColoredStampPixel(195, 45, 58)).toBe(true);
    // Blue Algérie Poste / BEA stamp ink
    expect(isColoredStampPixel(36, 72, 175)).toBe(true);
    // Black printed text (neutral gray/black)
    expect(isColoredStampPixel(20, 22, 24)).toBe(false);
    // Slightly warm scanned paper
    expect(isColoredStampPixel(248, 246, 241)).toBe(false);
  });

  it("identifies paper pixels for transparent stamp cropping without touching ink", () => {
    expect(isPaperPixel(248, 247, 244)).toBe(true);
    expect(isPaperPixel(195, 45, 58)).toBe(false);
    expect(isPaperPixel(35, 38, 42)).toBe(false);
  });

  it("formats sampled local paper RGB to hex", () => {
    expect(rgbToHex(249, 247, 242)).toBe("#f9f7f2");
  });
});
