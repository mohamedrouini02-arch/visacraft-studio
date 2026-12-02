import type { ComputedBankRow } from "../calculations/banking";
import { formatSpacedNumber } from "../formatters/french";
import {
  buildUntouchedStampOverlay,
  harvestGlyphAtlasFromSymbols,
  inpaintDarkTextInRegion,
  loadImageElement,
  sampleLocalStyleProfile,
  type GlyphAtlas,
} from "./pixelEngine";

export interface CcpMasterAssets {
  baseImageUrl: string;
  stampOverlayUrl: string;
  glyphAtlas: GlyphAtlas;
  inkHex: string;
}

/**
 * Loads a CCP scan (either page 11 of sample PDF or user-uploaded image/PDF page),
 * isolates the blue Algérie Poste stamp + diagonal watermark untouched,
 * and harvests the dot-matrix GlyphAtlas directly from the scan.
 */
export async function prepareCcpMasterAssets(baseImageUrl: string): Promise<CcpMasterAssets> {
  const img = await loadImageElement(baseImageUrl);
  const stampOverlayUrl = await buildUntouchedStampOverlay(baseImageUrl, {
    preserveColoredStamps: true,
    protectedRegions: [],
  });

  const style = await sampleLocalStyleProfile(baseImageUrl, {
    xPct: 3,
    yPct: 26,
    wPct: 20,
    hPct: 12,
  });

  // Harvest dot-matrix glyphs from the scan via Tesseract
  let glyphAtlas: GlyphAtlas = {};
  try {
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("fra+eng");
    try {
      const result = await worker.recognize(baseImageUrl, {}, { blocks: true });
      const symbols: Array<{
        text: string;
        confidence: number;
        bbox: { x0: number; y0: number; x1: number; y1: number };
      }> = [];
      for (const b of result.data.blocks ?? []) {
        for (const p of b.paragraphs ?? []) {
          for (const l of p.lines ?? []) {
            for (const w of l.words ?? []) {
              for (const s of w.symbols ?? []) {
                if (s.text && s.bbox) {
                  symbols.push({
                    text: s.text,
                    confidence: s.confidence ?? 0,
                    bbox: s.bbox,
                  });
                }
              }
            }
          }
        }
      }
      glyphAtlas = await harvestGlyphAtlasFromSymbols(baseImageUrl, symbols);
    } finally {
      await worker.terminate();
    }
  } catch {
    glyphAtlas = {};
  }

  void img;
  return {
    baseImageUrl,
    stampOverlayUrl,
    glyphAtlas,
    inkHex: style.inkHex,
  };
}

function drawGlyphOrDotMatrix(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  charH: number,
  align: "left" | "right",
  inkHex: string,
  loadedGlyphs: Map<string, HTMLImageElement>,
  glyphAtlas: GlyphAtlas
) {
  if (!text) return;
  const canUseAtlas =
    Object.keys(glyphAtlas).length > 0 &&
    text.split("").every((c) => c === " " || loadedGlyphs.has(c));

  if (canUseAtlas) {
    const spaceW = charH * 0.56;
    const widths: number[] = [];
    let totalW = 0;
    for (const ch of text) {
      if (ch === " ") {
        widths.push(spaceW);
        totalW += spaceW;
      } else {
        const sp = glyphAtlas[ch];
        const cw = Math.max(charH * 0.36, charH * (sp?.aspectRatio ?? 0.52));
        widths.push(cw);
        totalW += cw + charH * 0.08;
      }
    }
    let cx = align === "right" ? x - totalW : x;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch !== " ") {
        const gImg = loadedGlyphs.get(ch);
        if (gImg) ctx.drawImage(gImg, cx, y, widths[i], charH);
      }
      cx += widths[i] + (ch === " " ? 0 : charH * 0.08);
    }
  } else {
    ctx.save();
    ctx.font = `${Math.round(charH * 1.15)}px 'Courier New', ui-monospace, monospace`;
    ctx.fillStyle = inkHex;
    ctx.textBaseline = "top";
    ctx.textAlign = align;
    ctx.filter = "blur(0.2px)";
    ctx.fillText(text, x, y);
    ctx.restore();
  }
}

/**
 * Composites live auto-calculated CCP ledger rows onto the 1:1 Algérie Poste master scan.
 * Preserves header, colons, borders, diagonal ORIGINAL ALGERIE POSTE watermark, and blue stamp 100% untouched.
 */
export async function renderCcpMasterComposite(params: {
  assets: CcpMasterAssets;
  rows: ComputedBankRow[];
  periodStart: string;
  periodEnd: string;
  issuedDate: string;
  accountNumber: string;
  accountKey: string;
  holderName: string;
  addressLine1: string;
  addressLine2: string;
  pageNumber: number;
}): Promise<string> {
  const { assets, rows } = params;
  const baseImg = await loadImageElement(assets.baseImageUrl);
  const w = baseImg.naturalWidth;
  const h = baseImg.naturalHeight;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return assets.baseImageUrl;

  ctx.drawImage(baseImg, 0, 0, w, h);

  const loadedGlyphs = new Map<string, HTMLImageElement>();
  await Promise.all(
    Object.values(assets.glyphAtlas).map(async (g) => {
      try {
        loadedGlyphs.set(g.char, await loadImageElement(g.dataUrl));
      } catch {
        // ignore
      }
    })
  );

  // Stroke-only inpaint on the variable header metadata & transaction body area
  // (preserves paper grain, blue ORIGINAL ALGERIE POSTE watermark, and borders!)
  inpaintDarkTextInRegion(ctx, w * 0.28, h * 0.05, w * 0.45, h * 0.11, 182);
  inpaintDarkTextInRegion(ctx, w * 0.015, h * 0.245, w * 0.918, h * 0.665, 182);

  const charH = h * 0.0108;

  // Header metadata coordinates matched to Algérie Poste page 11
  drawGlyphOrDotMatrix(
    ctx,
    `ALGERIE POSTE`,
    w * 0.358,
    h * 0.052,
    charH,
    "left",
    assets.inkHex,
    loadedGlyphs,
    assets.glyphAtlas
  );
  drawGlyphOrDotMatrix(
    ctx,
    `PAGE : ${params.pageNumber}`,
    w * 0.63,
    h * 0.052,
    charH,
    "left",
    assets.inkHex,
    loadedGlyphs,
    assets.glyphAtlas
  );
  drawGlyphOrDotMatrix(
    ctx,
    `LE : ${params.issuedDate}`,
    w * 0.578,
    h * 0.072,
    charH,
    "left",
    assets.inkHex,
    loadedGlyphs,
    assets.glyphAtlas
  );
  drawGlyphOrDotMatrix(
    ctx,
    `EFFECTUEES DU ${params.periodStart} AU ${params.periodEnd}`,
    w * 0.288,
    h * 0.094,
    charH,
    "left",
    assets.inkHex,
    loadedGlyphs,
    assets.glyphAtlas
  );
  drawGlyphOrDotMatrix(
    ctx,
    `SUR LE COMPTE COURANT POSTAL NO : ${params.accountNumber} CLE : ${params.accountKey}`,
    w * 0.288,
    h * 0.109,
    charH,
    "left",
    assets.inkHex,
    loadedGlyphs,
    assets.glyphAtlas
  );
  drawGlyphOrDotMatrix(
    ctx,
    `OUVERT A : ${params.holderName}`,
    w * 0.288,
    h * 0.123,
    charH,
    "left",
    assets.inkHex,
    loadedGlyphs,
    assets.glyphAtlas
  );
  drawGlyphOrDotMatrix(
    ctx,
    params.addressLine1,
    w * 0.373,
    h * 0.137,
    charH,
    "left",
    assets.inkHex,
    loadedGlyphs,
    assets.glyphAtlas
  );
  drawGlyphOrDotMatrix(
    ctx,
    params.addressLine2,
    w * 0.373,
    h * 0.151,
    charH,
    "left",
    assets.inkHex,
    loadedGlyphs,
    assets.glyphAtlas
  );

  // Transaction rows (up to 32 rows comfortably fit in the Algérie Poste body grid)
  const visibleRows = rows.slice(0, 32);
  const startY = h * 0.268;
  const rowStep = (h * 0.61) / Math.max(24, visibleRows.length);

  visibleRows.forEach((row, idx) => {
    const ry = startY + idx * rowStep;
    // Exact colon columns & data matching Algérie Poste print grid
    drawGlyphOrDotMatrix(ctx, ":", w * 0.017, ry, charH, "left", assets.inkHex, loadedGlyphs, assets.glyphAtlas);
    drawGlyphOrDotMatrix(ctx, row.date, w * 0.029, ry, charH, "left", assets.inkHex, loadedGlyphs, assets.glyphAtlas);
    drawGlyphOrDotMatrix(ctx, ":", w * 0.133, ry, charH, "left", assets.inkHex, loadedGlyphs, assets.glyphAtlas);
    drawGlyphOrDotMatrix(ctx, row.designation, w * 0.146, ry, charH, "left", assets.inkHex, loadedGlyphs, assets.glyphAtlas);
    drawGlyphOrDotMatrix(ctx, row.reference, w * 0.238, ry, charH, "left", assets.inkHex, loadedGlyphs, assets.glyphAtlas);
    drawGlyphOrDotMatrix(ctx, ":", w * 0.326, ry, charH, "left", assets.inkHex, loadedGlyphs, assets.glyphAtlas);

    if (row.credit > 0) {
      drawGlyphOrDotMatrix(
        ctx,
        formatSpacedNumber(row.credit, true),
        w * 0.466,
        ry,
        charH,
        "right",
        assets.inkHex,
        loadedGlyphs,
        assets.glyphAtlas
      );
    }
    drawGlyphOrDotMatrix(ctx, ":", w * 0.478, ry, charH, "left", assets.inkHex, loadedGlyphs, assets.glyphAtlas);

    if (row.debit > 0) {
      drawGlyphOrDotMatrix(
        ctx,
        formatSpacedNumber(row.debit, true),
        w * 0.629,
        ry,
        charH,
        "right",
        assets.inkHex,
        loadedGlyphs,
        assets.glyphAtlas
      );
    }
    drawGlyphOrDotMatrix(ctx, ":", w * 0.640, ry, charH, "left", assets.inkHex, loadedGlyphs, assets.glyphAtlas);

    if (row.effectiveTax > 0) {
      drawGlyphOrDotMatrix(
        ctx,
        formatSpacedNumber(row.effectiveTax, true),
        w * 0.742,
        ry,
        charH,
        "right",
        assets.inkHex,
        loadedGlyphs,
        assets.glyphAtlas
      );
    }
    drawGlyphOrDotMatrix(ctx, ":", w * 0.753, ry, charH, "left", assets.inkHex, loadedGlyphs, assets.glyphAtlas);

    drawGlyphOrDotMatrix(
      ctx,
      formatSpacedNumber(row.runningBalance, true),
      w * 0.913,
      ry,
      charH,
      "right",
      assets.inkHex,
      loadedGlyphs,
      assets.glyphAtlas
    );
    drawGlyphOrDotMatrix(ctx, ":", w * 0.923, ry, charH, "left", assets.inkHex, loadedGlyphs, assets.glyphAtlas);
  });

  // Top layer: 100% Untouched blue Algérie Poste stamp & diagonal watermark
  if (assets.stampOverlayUrl) {
    try {
      const ov = await loadImageElement(assets.stampOverlayUrl);
      ctx.drawImage(ov, 0, 0, w, h);
    } catch {
      // ignore
    }
  }

  return canvas.toDataURL("image/png");
}
