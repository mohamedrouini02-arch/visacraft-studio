import type { PlacedStamp, ProtectedRegion, ReplicaElement } from "../types";
import { evaluateReplicaFormula } from "./formulaEvaluator";

export interface GlyphSprite {
  char: string;
  dataUrl: string;
  width: number;
  height: number;
  aspectRatio: number;
}

export type GlyphAtlas = Record<string, GlyphSprite>;

export interface LocalStyleProfile {
  paperHex: string;
  inkHex: string;
  inkAlpha: number;
}

/**
 * Pure pixel classifier: detects colored stamp/seal/signature ink (red, rose, crimson, blue, indigo, violet, teal)
 * while ignoring neutral gray/black printed text and white/off-white paper.
 */
export function isColoredStampPixel(r: number, g: number, b: number, chromaThreshold = 26): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  if (min > 232 && chroma < 35) return false;
  return chroma >= chromaThreshold;
}

export function isPaperPixel(r: number, g: number, b: number, luminanceThreshold = 225): boolean {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const chroma = Math.max(r, g, b) - Math.min(r, g, b);
  return lum >= luminanceThreshold && chroma < 24;
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("")
  );
}

export function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to load image for pixel processing"));
    img.src = dataUrl;
  });
}

/**
 * Extracts a pixel-for-pixel untouched Stamp & Protected Region Overlay Layer (transparent PNG).
 * Colored stamp/signature pixels and pixels inside ProtectedRegion boxes are copied 1:1 untouched.
 */
export async function buildUntouchedStampOverlay(
  imageDataUrl: string,
  options?: {
    preserveColoredStamps?: boolean;
    protectedRegions?: ProtectedRegion[];
  }
): Promise<string> {
  const img = await loadImageElement(imageDataUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;

  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = w;
  srcCanvas.height = h;
  const srcCtx = srcCanvas.getContext("2d");
  if (!srcCtx) return "";
  srcCtx.drawImage(img, 0, 0);

  const srcData = srcCtx.getImageData(0, 0, w, h);
  const outCanvas = document.createElement("canvas");
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext("2d");
  if (!outCtx) return "";
  const outData = outCtx.createImageData(w, h);

  const src = srcData.data;
  const dst = outData.data;
  const preserveColor = options?.preserveColoredStamps ?? true;
  const regions = (options?.protectedRegions ?? []).map((r) => ({
    x0: Math.floor((r.xPct / 100) * w),
    y0: Math.floor((r.yPct / 100) * h),
    x1: Math.ceil(((r.xPct + r.wPct) / 100) * w),
    y1: Math.ceil(((r.yPct + r.hPct) / 100) * h),
  }));

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = src[i];
      const g = src[i + 1];
      const b = src[i + 2];
      const a = src[i + 3];
      if (a === 0) continue;

      const inProtected = regions.some(
        (reg) => x >= reg.x0 && x <= reg.x1 && y >= reg.y0 && y <= reg.y1
      );

      if (inProtected) {
        if (!isPaperPixel(r, g, b, 238)) {
          dst[i] = r;
          dst[i + 1] = g;
          dst[i + 2] = b;
          dst[i + 3] = a;
        }
      } else if (preserveColor && isColoredStampPixel(r, g, b, 26)) {
        dst[i] = r;
        dst[i + 1] = g;
        dst[i + 2] = b;
        dst[i + 3] = a;
      }
    }
  }

  outCtx.putImageData(outData, 0, 0);
  return outCanvas.toDataURL("image/png");
}

/**
 * Samples both local paper RGB and exact local printed ink RGB inside a field box.
 */
export async function sampleLocalStyleProfile(
  imageDataUrl: string,
  box: { xPct: number; yPct: number; wPct: number; hPct: number }
): Promise<LocalStyleProfile> {
  const img = await loadImageElement(imageDataUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { paperHex: "#ffffff", inkHex: "#1f2328", inkAlpha: 0.95 };
  ctx.drawImage(img, 0, 0);

  const x0 = Math.max(0, Math.floor((box.xPct / 100) * w) - 3);
  const y0 = Math.max(0, Math.floor((box.yPct / 100) * h) - 3);
  const x1 = Math.min(w - 1, Math.ceil(((box.xPct + box.wPct) / 100) * w) + 3);
  const y1 = Math.min(h - 1, Math.ceil(((box.yPct + box.hPct) / 100) * h) + 3);

  const data = ctx.getImageData(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)).data;
  const brightPixels: Array<[number, number, number, number]> = [];
  const darkPixels: Array<[number, number, number, number]> = [];

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (lum > 195 && chroma < 24) {
      brightPixels.push([r, g, b, lum]);
    } else if (lum < 150 && chroma < 32) {
      darkPixels.push([r, g, b, lum]);
    }
  }

  let paperHex = "#ffffff";
  if (brightPixels.length > 0) {
    brightPixels.sort((a, b) => a[3] - b[3]);
    const sample = brightPixels[Math.floor(brightPixels.length * 0.72)];
    paperHex = rgbToHex(sample[0], sample[1], sample[2]);
  }

  let inkHex = "#1f2328";
  if (darkPixels.length > 0) {
    darkPixels.sort((a, b) => a[3] - b[3]);
    // Lower-quartile dark pixel captures real printed ink core without edge anti-aliasing
    const sample = darkPixels[Math.floor(darkPixels.length * 0.25)];
    inkHex = rgbToHex(sample[0], sample[1], sample[2]);
  }

  return { paperHex, inkHex, inkAlpha: 0.96 };
}

export async function sampleLocalPaperHex(
  imageDataUrl: string,
  box: { xPct: number; yPct: number; wPct: number; hPct: number }
): Promise<string> {
  const profile = await sampleLocalStyleProfile(imageDataUrl, box);
  return profile.paperHex;
}

/**
 * Stroke-Only Inpainting:
 * Erases ONLY dark printed text strokes inside a box by interpolating from the nearest non-text
 * neighboring background pixels (preserving subtle paper grain, watermarks, and colored stamps!).
 * Leaves bright paper & colored stamps 100% untouched — zero ugly solid white rectangle edges.
 */
export function inpaintDarkTextInRegion(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  darkLuminanceCutoff = 178
) {
  const ix = Math.max(0, Math.floor(x));
  const iy = Math.max(0, Math.floor(y));
  const iw = Math.max(1, Math.min(ctx.canvas.width - ix, Math.ceil(w)));
  const ih = Math.max(1, Math.min(ctx.canvas.height - iy, Math.ceil(h)));

  const imgData = ctx.getImageData(ix, iy, iw, ih);
  const d = imgData.data;

  // Identify dark neutral strokes to remove (preserve paper & colored stamps)
  const isDarkStroke = new Uint8Array(iw * ih);
  for (let p = 0; p < iw * ih; p++) {
    const i = p * 4;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum < darkLuminanceCutoff && !isColoredStampPixel(r, g, b, 26)) {
      isDarkStroke[p] = 1;
    }
  }

  // Dilate mask by 1px to remove anti-aliased gray halos around old characters
  const dilated = new Uint8Array(iw * ih);
  for (let py = 0; py < ih; py++) {
    for (let px = 0; px < iw; px++) {
      const idx = py * iw + px;
      if (isDarkStroke[idx]) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = px + dx;
            const ny = py + dy;
            if (nx >= 0 && nx < iw && ny >= 0 && ny < ih) {
              dilated[ny * iw + nx] = 1;
            }
          }
        }
      }
    }
  }

  // Fill masked stroke pixels by sampling nearest clean background pixel in 4 directions
  const out = new Uint8ClampedArray(d);
  for (let py = 0; py < ih; py++) {
    for (let px = 0; px < iw; px++) {
      const idx = py * iw + px;
      if (!dilated[idx]) continue;

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let count = 0;

      const dirs = [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ];

      for (const [dx, dy] of dirs) {
        for (let step = 1; step <= 18; step++) {
          const sx = px + dx * step;
          const sy = py + dy * step;
          if (sx < 0 || sx >= iw || sy < 0 || sy >= ih) break;
          const sIdx = sy * iw + sx;
          if (!dilated[sIdx]) {
            const si = sIdx * 4;
            const sr = d[si];
            const sg = d[si + 1];
            const sb = d[si + 2];
            if (!isColoredStampPixel(sr, sg, sb, 26)) {
              sumR += sr;
              sumG += sg;
              sumB += sb;
              count++;
              break;
            }
          }
        }
      }

      if (count > 0) {
        const oi = idx * 4;
        out[oi] = Math.round(sumR / count);
        out[oi + 1] = Math.round(sumG / count);
        out[oi + 2] = Math.round(sumB / count);
      }
    }
  }

  imgData.data.set(out);
  ctx.putImageData(imgData, ix, iy);
}

/**
 * Crops an exact stamp/signature region from an uploaded document scan.
 * Never alters stamp RGB pixels; optionally strips pure paper background to transparent PNG.
 */
export async function cropStampExactPixels(
  imageDataUrl: string,
  cropPct: { xPct: number; yPct: number; wPct: number; hPct: number },
  options?: { transparentPaperBg?: boolean; paperThreshold?: number }
): Promise<{ dataUrl: string; aspectRatio: number }> {
  const img = await loadImageElement(imageDataUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;

  const sx = Math.max(0, Math.floor((cropPct.xPct / 100) * w));
  const sy = Math.max(0, Math.floor((cropPct.yPct / 100) * h));
  const sw = Math.max(10, Math.min(w - sx, Math.ceil((cropPct.wPct / 100) * w)));
  const sh = Math.max(10, Math.min(h - sy, Math.ceil((cropPct.hPct / 100) * h)));

  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { dataUrl: imageDataUrl, aspectRatio: 1 };

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  if (options?.transparentPaperBg !== false) {
    const threshold = options?.paperThreshold ?? 226;
    const imgData = ctx.getImageData(0, 0, sw, sh);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      if (isPaperPixel(r, g, b, threshold)) {
        d[i + 3] = 0;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return {
    dataUrl: canvas.toDataURL("image/png"),
    aspectRatio: sw / sh,
  };
}

/**
 * Harvests actual character pixel sprites (digits, punctuation, letters) directly from the
 * uploaded scan's OCR symbol bounding boxes so edited numbers/dates use the exact scanner/printer glyphs!
 */
export async function harvestGlyphAtlasFromSymbols(
  imageDataUrl: string,
  symbols: Array<{ text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }>
): Promise<GlyphAtlas> {
  const img = await loadImageElement(imageDataUrl);
  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = img.naturalWidth;
  srcCanvas.height = img.naturalHeight;
  const srcCtx = srcCanvas.getContext("2d");
  if (!srcCtx) return {};
  srcCtx.drawImage(img, 0, 0);

  const atlas: GlyphAtlas = {};
  const bestConf: Record<string, number> = {};

  for (const sym of symbols) {
    const ch = (sym.text || "").trim();
    if (ch.length !== 1) continue;
    if (sym.confidence < 72) continue;
    const sw = Math.max(1, Math.ceil(sym.bbox.x1 - sym.bbox.x0));
    const sh = Math.max(1, Math.ceil(sym.bbox.y1 - sym.bbox.y0));
    if (sw < 3 || sh < 6 || sw > 120 || sh > 140) continue;

    if (bestConf[ch] !== undefined && bestConf[ch] >= sym.confidence) continue;

    const c = document.createElement("canvas");
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext("2d");
    if (!ctx) continue;

    ctx.drawImage(
      srcCanvas,
      Math.max(0, Math.floor(sym.bbox.x0)),
      Math.max(0, Math.floor(sym.bbox.y0)),
      sw,
      sh,
      0,
      0,
      sw,
      sh
    );

    // Make paper transparent so only the real ink pixels of the glyph are stamped!
    const imgData = ctx.getImageData(0, 0, sw, sh);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum > 188 || isColoredStampPixel(r, g, b, 26)) {
        d[i + 3] = 0;
      } else {
        // Soft anti-aliased alpha ramp preserving authentic scan edges
        d[i + 3] = Math.min(255, Math.max(0, Math.round(((188 - lum) / 70) * 255)));
      }
    }
    ctx.putImageData(imgData, 0, 0);

    bestConf[ch] = sym.confidence;
    atlas[ch] = {
      char: ch,
      dataUrl: c.toDataURL("image/png"),
      width: sw,
      height: sh,
      aspectRatio: sw / sh,
    };
  }

  return atlas;
}

/**
 * Renders the complete 3-layer composite at native 1:1 scan resolution onto a canvas:
 *  1) Original scan pixels (100% untouched wherever bgMask === false)
 *  2) For edited fields (bgMask === true): stroke-only background inpainting + exact ink/glyph rendering
 *  3) Top untouched Stamp & Protected Region overlay + Placed Vault Stamps
 */
export async function renderPixelExactComposite(params: {
  baseImageDataUrl: string;
  stampOverlayDataUrl?: string;
  elements: ReplicaElement[];
  placedStamps?: PlacedStamp[];
  glyphAtlas?: GlyphAtlas;
  useScanGlyphs?: boolean;
}): Promise<string> {
  const {
    baseImageDataUrl,
    stampOverlayDataUrl,
    elements,
    placedStamps = [],
    glyphAtlas = {},
    useScanGlyphs = true,
  } = params;

  const baseImg = await loadImageElement(baseImageDataUrl);
  const w = baseImg.naturalWidth;
  const h = baseImg.naturalHeight;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return baseImageDataUrl;

  // Layer 1: Exact 1:1 Base Pixels
  ctx.drawImage(baseImg, 0, 0, w, h);

  // Preload glyph images if needed
  const loadedGlyphImgs = new Map<string, HTMLImageElement>();
  if (useScanGlyphs) {
    await Promise.all(
      Object.values(glyphAtlas).map(async (g) => {
        try {
          loadedGlyphImgs.set(g.char, await loadImageElement(g.dataUrl));
        } catch {
          // ignore
        }
      })
    );
  }

  // Layer 2: Edited fields only (untouched fields leave zero modification!)
  for (const el of elements) {
    if (!el.bgMask) continue;

    const x = (el.xPct / 100) * w;
    const y = (el.yPct / 100) * h;
    const bw = (el.wPct / 100) * w;
    const bh = (el.hPct / 100) * h;

    // Seamless stroke-only inpainting preserves paper grain & watermarks
    inpaintDarkTextInRegion(ctx, x, y, bw, bh);

    const textToDraw =
      el.type === "formula" ? evaluateReplicaFormula(el.formula ?? "", elements) : el.text;

    const fontPx = Math.max(8, Math.round((el.fontSizePt / 842) * h));
    const fontFamilyCss =
      el.fontFamily === "serif"
        ? "Georgia, 'Times New Roman', serif"
        : el.fontFamily === "mono"
        ? "ui-monospace, 'Courier New', monospace"
        : el.fontFamily === "arabic"
        ? "'Amiri', 'Traditional Arabic', 'Tahoma', sans-serif"
        : "Arial, system-ui, sans-serif";

    const canUseGlyphAtlas =
      useScanGlyphs &&
      el.dir === "ltr" &&
      textToDraw.length > 0 &&
      textToDraw.split("").every((c) => c === " " || loadedGlyphImgs.has(c));

    if (canUseGlyphAtlas) {
      // Draw character-by-character using the document's OWN scanned glyph pixels!
      const targetCharH = Math.min(bh * 0.85, fontPx * 0.95);
      const spaceW = targetCharH * 0.38;
      let totalW = 0;
      const charWidths: number[] = [];
      for (const ch of textToDraw) {
        if (ch === " ") {
          charWidths.push(spaceW);
          totalW += spaceW;
        } else {
          const sprite = glyphAtlas[ch];
          const cw = targetCharH * (sprite?.aspectRatio ?? 0.55);
          charWidths.push(cw);
          totalW += cw + targetCharH * 0.06;
        }
      }

      let cursorX = x + 1;
      if (el.align === "right") cursorX = x + bw - totalW - 1;
      else if (el.align === "center") cursorX = x + (bw - totalW) / 2;

      const drawY = y + Math.max(0, (bh - targetCharH) / 2);
      textToDraw.split("").forEach((ch, idx) => {
        if (ch !== " ") {
          const gImg = loadedGlyphImgs.get(ch);
          if (gImg) {
            ctx.drawImage(gImg, cursorX, drawY, charWidths[idx], targetCharH);
          }
        }
        cursorX += charWidths[idx] + (ch === " " ? 0 : targetCharH * 0.06);
      });
    } else {
      ctx.save();
      ctx.font = `${el.fontWeight === "bold" ? "bold " : ""}${fontPx}px ${fontFamilyCss}`;
      ctx.fillStyle = el.color;
      ctx.textBaseline = "middle";
      ctx.direction = el.dir;
      // Subtle scan anti-aliasing match
      ctx.filter = "blur(0.2px)";

      let drawX = x + 2;
      if (el.align === "right") {
        ctx.textAlign = "right";
        drawX = x + bw - 2;
      } else if (el.align === "center") {
        ctx.textAlign = "center";
        drawX = x + bw / 2;
      } else {
        ctx.textAlign = "left";
      }

      ctx.fillText(textToDraw, drawX, y + bh / 2);
      ctx.restore();
    }
  }

  // Layer 3A: 100% Untouched Original Stamp & Protected Region Overlay
  if (stampOverlayDataUrl) {
    try {
      const overlayImg = await loadImageElement(stampOverlayDataUrl);
      ctx.drawImage(overlayImg, 0, 0, w, h);
    } catch {
      // ignore
    }
  }

  // Layer 3B: Placed Vault Stamps
  for (const s of placedStamps) {
    try {
      const sImg = await loadImageElement(s.imageDataUrl);
      const sx = (s.xPct / 100) * w;
      const sy = (s.yPct / 100) * h;
      const sw = (s.wPct / 100) * w;
      const sh = sw * (sImg.naturalHeight / Math.max(1, sImg.naturalWidth));
      ctx.save();
      ctx.globalAlpha = s.opacity;
      ctx.translate(sx + sw / 2, sy + sh / 2);
      ctx.rotate((s.rotationDeg * Math.PI) / 180);
      ctx.drawImage(sImg, -sw / 2, -sh / 2, sw, sh);
      ctx.restore();
    } catch {
      // ignore
    }
  }

  return canvas.toDataURL("image/png");
}
