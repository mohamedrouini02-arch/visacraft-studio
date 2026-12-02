import type { ReplicaElement } from "../types";
import {
  harvestGlyphAtlasFromSymbols,
  sampleLocalStyleProfile,
  type GlyphAtlas,
} from "./pixelEngine";

export interface RenderedPdfPage {
  pageNumber: number;
  width: number;
  height: number;
  dataUrl: string;
  nativeText: string;
  vectorElements: ReplicaElement[];
}

/**
 * Renders all (or up to maxPages) pages of a PDF File/Blob into crisp PNG previews AND
 * extracts exact vector text coordinates (when present in digital PDFs like Relevé CCP Nouri.pdf)
 * into clean visible ReplicaElement[] blocks!
 */
export async function renderPdfToPages(
  fileOrBlob: Blob,
  options?: { maxPages?: number; scale?: number; onProgress?: (page: number, total: number) => void }
): Promise<RenderedPdfPage[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await fileOrBlob.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const totalPages = pdf.numPages;
  const limit = options?.maxPages ? Math.min(totalPages, options.maxPages) : totalPages;
  const scale = options?.scale ?? 2.0;
  const pages: RenderedPdfPage[] = [];

  for (let p = 1; p <= limit; p++) {
    const page = await pdf.getPage(p);
    const vp1 = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    await page.render({ canvasContext: ctx, viewport }).promise;
    const textContent = await page.getTextContent();
    const styles = (textContent.styles ?? {}) as Record<string, { fontFamily?: string }>;

    const nativeText = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .trim();

    // Build exact vector ReplicaElements from PDF text items
    const vectorElements: ReplicaElement[] = [];
    let idx = 1;
    for (const item of textContent.items) {
      if (!("str" in item)) continue;
      const txt = item.str;
      if (!txt || !txt.trim()) continue;

      const xPt = item.transform[4];
      const yPt = item.transform[5];
      const hPt = Math.max(6, item.height || Math.abs(item.transform[3]) || 10);
      const wPt = Math.max(4, item.width || txt.length * hPt * 0.55);

      const xPct = Math.max(0, Math.min(98, (xPt / vp1.width) * 100));
      const yPct = Math.max(0, Math.min(98, ((vp1.height - yPt - hPt * 0.9) / vp1.height) * 100));
      const wPct = Math.max(1.2, Math.min(99 - xPct, (wPt / vp1.width) * 100 + 0.5));
      const hPct = Math.max(1.2, Math.min(18, (hPt / vp1.height) * 100 + 0.3));

      const styleFont = styles[item.fontName]?.fontFamily?.toLowerCase() ?? "";
      const hasArabic = /[\u0600-\u06FF]/.test(txt);
      const fontFamily: ReplicaElement["fontFamily"] = hasArabic
        ? "arabic"
        : styleFont.includes("mono") || styleFont.includes("courier")
        ? "mono"
        : styleFont.includes("serif") || styleFont.includes("times")
        ? "serif"
        : "sans";

      vectorElements.push({
        id: `vec-${p}-${idx}`,
        type: "text",
        name: `field_${idx}`,
        xPct: Number(xPct.toFixed(2)),
        yPct: Number(yPct.toFixed(2)),
        wPct: Number(wPct.toFixed(2)),
        hPct: Number(hPct.toFixed(2)),
        text: txt.trim(),
        fontSizePt: Number(Math.max(6.5, Math.min(28, hPt)).toFixed(1)),
        fontFamily,
        fontWeight: hPt >= 12 || styleFont.includes("bold") ? "bold" : "normal",
        color: "#000000",
        align: hasArabic ? "right" : "left",
        dir: hasArabic ? "rtl" : "ltr",
        bgMask: true,
        bgMaskColor: "#ffffff",
      });
      idx++;
    }

    pages.push({
      pageNumber: p,
      width: canvas.width,
      height: canvas.height,
      dataUrl: canvas.toDataURL("image/png"),
      nativeText,
      vectorElements,
    });

    options?.onProgress?.(p, limit);
  }

  return pages;
}

export function readImageFileAsDataUrl(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file"));
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onload = () => resolve({ dataUrl, width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error("Invalid image"));
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Extracts clean visible ReplicaElement blocks onto white paper using local OCR
 * (for scanned PDFs or images without an embedded PDF text layer).
 */
export async function extractReplicaElementsWithLocalOcr(
  imageDataUrl: string,
  imgWidth: number,
  imgHeight: number,
  langs = "fra+eng",
  granularity: "word" | "line" = "line"
): Promise<{ text: string; elements: ReplicaElement[]; glyphAtlas: GlyphAtlas }> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(langs);
  try {
    const result = await worker.recognize(imageDataUrl, {}, { blocks: true });
    const text = result.data.text || "";
    const elements: ReplicaElement[] = [];
    const collectedSymbols: Array<{
      text: string;
      confidence: number;
      bbox: { x0: number; y0: number; x1: number; y1: number };
    }> = [];

    const blocks = result.data.blocks ?? [];
    let idx = 1;

    for (const block of blocks) {
      for (const para of block.paragraphs ?? []) {
        for (const line of para.lines ?? []) {
          for (const word of line.words ?? []) {
            for (const sym of word.symbols ?? []) {
              if (sym.text && sym.bbox) {
                collectedSymbols.push({
                  text: sym.text,
                  confidence: sym.confidence ?? 0,
                  bbox: sym.bbox,
                });
              }
            }
          }

          const items =
            granularity === "word"
              ? (line.words ?? []).map((w) => ({
                  text: (w.text || "").trim(),
                  bbox: w.bbox,
                }))
              : [
                  {
                    text: (line.text || "").trim(),
                    bbox: line.bbox,
                  },
                ];

          for (const item of items) {
            if (!item.text || item.text.length < 1) continue;
            const bbox = item.bbox;
            const xPct = Math.max(0, Math.min(97, (bbox.x0 / imgWidth) * 100));
            const yPct = Math.max(0, Math.min(97, (bbox.y0 / imgHeight) * 100));
            const wPct = Math.max(2, Math.min(99 - xPct, ((bbox.x1 - bbox.x0) / imgWidth) * 100 + 0.8));
            const hPct = Math.max(1.4, Math.min(20, ((bbox.y1 - bbox.y0) / imgHeight) * 100 + 0.4));

            const hasArabic = /[\u0600-\u06FF]/.test(item.text);
            const isNumeric = /^[\d\s.,+\-%/:]+$/.test(item.text);
            const estFontPt = Math.max(
              7.5,
              Math.min(24, Math.round(((bbox.y1 - bbox.y0) / imgHeight) * 842 * 0.82))
            );

            const style = await sampleLocalStyleProfile(imageDataUrl, {
              xPct,
              yPct,
              wPct,
              hPct,
            });

            elements.push({
              id: `ocr-${idx}`,
              type: "text",
              name: `field_${idx}`,
              xPct: Number(xPct.toFixed(2)),
              yPct: Number(yPct.toFixed(2)),
              wPct: Number(wPct.toFixed(2)),
              hPct: Number(hPct.toFixed(2)),
              text: item.text,
              fontSizePt: estFontPt,
              fontFamily: hasArabic ? "arabic" : isNumeric ? "mono" : "sans",
              fontWeight: estFontPt >= 12 ? "bold" : "normal",
              color: style.inkHex || "#111827",
              align: hasArabic ? "right" : isNumeric ? "right" : "left",
              dir: hasArabic ? "rtl" : "ltr",
              bgMask: true,
              bgMaskColor: "#ffffff",
            });
            idx++;
          }
        }
      }
    }

    const glyphAtlas = await harvestGlyphAtlasFromSymbols(imageDataUrl, collectedSymbols);
    return { text, elements, glyphAtlas };
  } finally {
    await worker.terminate();
  }
}
