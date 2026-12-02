import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import type { PlacedStamp, ReplicaElement } from "../types";
import { evaluateReplicaFormula } from "./formulaEvaluator";

/**
 * Downloads a PNG Data URL directly at native scan resolution.
 */
export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Wraps one or more PNG page data URLs into an A4 PDF (595.28 x 841.89 pt).
 */
export async function exportPngPagesAsExactA4Pdf(
  pngDataUrls: string[],
  filename = "document-replica.pdf"
): Promise<void> {
  const pdfDoc = await PDFDocument.create();
  const A4_W = 595.28;
  const A4_H = 841.89;

  for (const dataUrl of pngDataUrls) {
    const res = await fetch(dataUrl);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const embedded = await pdfDoc.embedPng(bytes);
    const page = pdfDoc.addPage([A4_W, A4_H]);
    page.drawImage(embedded, { x: 0, y: 0, width: A4_W, height: A4_H });
  }

  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  downloadDataUrl(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Exports a Clean Brand-New Vector A4 PDF directly from ReplicaElement[] + PlacedStamp[]
 * onto a pure white sheet (no scan artifacts).
 */
export async function exportCleanVectorReplicaPdf(params: {
  elements: ReplicaElement[];
  placedStamps?: PlacedStamp[];
  filename?: string;
}): Promise<void> {
  const { elements, placedStamps = [], filename = "Clean_Template.pdf" } = params;
  const pdfDoc = await PDFDocument.create();
  const A4_W = 595.28;
  const A4_H = 841.89;

  const fontSans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontSerif = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const fontSerifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);
  const fontMonoBold = await pdfDoc.embedFont(StandardFonts.CourierBold);

  const page = pdfDoc.addPage([A4_W, A4_H]);

  for (const el of elements) {
    const text =
      el.type === "formula"
        ? evaluateReplicaFormula(el.formula ?? "", elements)
        : el.text;
    if (!text.trim()) continue;

    // Skip non-ASCII Arabic in standard PDF-lib Type1 fonts gracefully (browser Print handles Arabic RTL cleanly)
    const hasNonWinAnsi = /[^\x00-\xFF]/.test(text);
    if (hasNonWinAnsi) continue;

    const bold = el.fontWeight === "bold";
    const font =
      el.fontFamily === "mono"
        ? bold
          ? fontMonoBold
          : fontMono
        : el.fontFamily === "serif"
        ? bold
          ? fontSerifBold
          : fontSerif
        : bold
        ? fontSansBold
        : fontSans;

    const size = Math.max(6, Math.min(36, el.fontSizePt));
    const boxX = (el.xPct / 100) * A4_W;
    const boxW = (el.wPct / 100) * A4_W;
    const boxTopY = A4_H - (el.yPct / 100) * A4_H;

    // Parse #rrggbb color
    const hex = (el.color || "#000000").replace("#", "");
    const r = parseInt(hex.slice(0, 2) || "00", 16) / 255;
    const g = parseInt(hex.slice(2, 4) || "00", 16) / 255;
    const b = parseInt(hex.slice(4, 6) || "00", 16) / 255;

    const textW = font.widthOfTextAtSize(text, size);
    let drawX = boxX;
    if (el.align === "right") drawX = boxX + Math.max(0, boxW - textW);
    else if (el.align === "center") drawX = boxX + Math.max(0, (boxW - textW) / 2);

    page.drawText(text, {
      x: drawX,
      y: Math.max(10, boxTopY - size * 0.9),
      size,
      font,
      color: rgb(Number.isNaN(r) ? 0 : r, Number.isNaN(g) ? 0 : g, Number.isNaN(b) ? 0 : b),
    });
  }

  for (const st of placedStamps) {
    try {
      const res = await fetch(st.imageDataUrl);
      const bytes = new Uint8Array(await res.arrayBuffer());
      const img = await pdfDoc.embedPng(bytes);
      const sw = (st.wPct / 100) * A4_W;
      const sh = sw * (img.height / Math.max(1, img.width));
      const sx = (st.xPct / 100) * A4_W;
      const sy = A4_H - (st.yPct / 100) * A4_H - sh;
      page.drawImage(img, {
        x: sx,
        y: sy,
        width: sw,
        height: sh,
        rotate: degrees(-st.rotationDeg),
        opacity: st.opacity,
      });
    } catch {
      // ignore non-PNG stamp
    }
  }

  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  downloadDataUrl(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
