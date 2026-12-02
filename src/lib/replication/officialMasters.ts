import {
  buildUntouchedStampOverlay,
  inpaintDarkTextInRegion,
  loadImageElement,
  sampleLocalStyleProfile,
} from "./pixelEngine";

export interface OfficialFieldPatch {
  id: string;
  label: string;
  text: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  fontSizePt: number;
  align: "left" | "center" | "right";
  dir: "rtl" | "ltr";
  fontWeight?: "normal" | "bold";
}

/**
 * Composites edited official Arabic/French fields onto a 1:1 uploaded/sample official scan
 * (e.g. Work Certificate p.15 or Leave Decision p.1) while keeping:
 *  - Every emblem, border, watermark (e.g. circular إدارة السجون seal), and fixed decree line 100% untouched
 *  - Every red & blue stamp and handwritten signature 100% pixel-identical on top
 */
export async function renderOfficialMasterComposite(params: {
  baseImageUrl: string;
  patches: OfficialFieldPatch[];
}): Promise<string> {
  const { baseImageUrl, patches } = params;
  const img = await loadImageElement(baseImageUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return baseImageUrl;

  // Layer 1: Exact 1:1 original document pixels
  ctx.drawImage(img, 0, 0, w, h);

  // Layer 2: Stroke-only inpainting + ink-matched typography for ONLY the edited fields
  for (const p of patches) {
    const x = (p.xPct / 100) * w;
    const y = (p.yPct / 100) * h;
    const bw = (p.wPct / 100) * w;
    const bh = (p.hPct / 100) * h;

    const style = await sampleLocalStyleProfile(baseImageUrl, p);
    inpaintDarkTextInRegion(ctx, x, y, bw, bh, 180);

    const fontPx = Math.max(10, Math.round((p.fontSizePt / 842) * h));
    ctx.save();
    ctx.font = `${p.fontWeight === "bold" ? "bold " : ""}${fontPx}px ${
      p.dir === "rtl"
        ? "'Traditional Arabic', 'Amiri', 'Arial', sans-serif"
        : "'Times New Roman', Georgia, serif"
    }`;
    ctx.fillStyle = style.inkHex;
    ctx.direction = p.dir;
    ctx.textBaseline = "middle";
    ctx.filter = "blur(0.25px)";

    let drawX = x + 4;
    if (p.align === "right") {
      ctx.textAlign = "right";
      drawX = x + bw - 4;
    } else if (p.align === "center") {
      ctx.textAlign = "center";
      drawX = x + bw / 2;
    } else {
      ctx.textAlign = "left";
    }

    ctx.fillText(p.text, drawX, y + bh / 2);
    ctx.restore();
  }

  // Layer 3: Untouched colored stamps & handwritten signatures on top
  const stampOverlay = await buildUntouchedStampOverlay(baseImageUrl, {
    preserveColoredStamps: true,
  });
  if (stampOverlay) {
    const ov = await loadImageElement(stampOverlay);
    ctx.drawImage(ov, 0, 0, w, h);
  }

  return canvas.toDataURL("image/png");
}
