export type CcpStampStyle = "nouri" | "radhwane" | "jijel" | "elmilia";

export interface DynamicStampOptions {
  style: CcpStampStyle;
  /** Formatted as DD-MM-YYYY or DD/MM/YYYY or "07 Jan 2024" */
  dateInput: string;
  /** Optional hour stamp shown on Radhwane circular dater, e.g. "08 H15" */
  hourText?: string;
  /** If true, returns the 100% original untouched stamp pixels with transparent paper background */
  keepOriginalDate?: boolean;
  /** Optional subtle ink density (0.6 - 1.15) */
  inkStrength?: number;
}

const MONTH_MAP: Record<string, string> = {
  jan: "01",
  janv: "01",
  janvier: "01",
  feb: "02",
  fev: "02",
  fevr: "02",
  fév: "02",
  févr: "02",
  fevrier: "02",
  février: "02",
  mar: "03",
  mars: "03",
  apr: "04",
  avr: "04",
  avril: "04",
  may: "05",
  mai: "05",
  jun: "06",
  juin: "06",
  jul: "07",
  juil: "07",
  juillet: "07",
  aug: "08",
  aou: "08",
  aoû: "08",
  aout: "08",
  août: "08",
  sep: "09",
  sept: "09",
  septembre: "09",
  oct: "10",
  octobre: "10",
  nov: "11",
  novembre: "11",
  dec: "12",
  déc: "12",
  decembre: "12",
  décembre: "12",
};

export function parseDateToStampParts(raw: string): {
  day: string;
  month: string;
  year: string;
  ddMm: string;
} {
  const clean = raw.trim();

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(clean);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const month = dmy[2].padStart(2, "0");
    return { day, month, year: dmy[3], ddMm: `${day}-${month}` };
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const ymd = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/.exec(clean);
  if (ymd) {
    const day = ymd[3].padStart(2, "0");
    const month = ymd[2].padStart(2, "0");
    return { day, month, year: ymd[1], ddMm: `${day}-${month}` };
  }

  // "07 Jan 2024" / "28 Oct 2026"
  const textMatch = /^(\d{1,2})\s+([A-Za-zÀ-ÿ.]+)\s+(\d{4})$/.exec(clean);
  if (textMatch) {
    const day = textMatch[1].padStart(2, "0");
    const mKey = textMatch[2].toLowerCase().replace(/\./g, "");
    const month = MONTH_MAP[mKey] ?? "01";
    return { day, month, year: textMatch[3], ddMm: `${day}-${month}` };
  }

  const now = new Date();
  const day = String(now.getDate()).padStart(2, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const year = String(now.getFullYear());
  return { day, month, year, ddMm: `${day}-${month}` };
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load stamp image: ${src}`));
    img.src = src;
  });
}

/** Deterministic PRNG for realistic rubber-ink porosity without flickering on re-render */
function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Renders an authentic Algérie Poste postal stamp using the real extracted pixel base
 * from Relevé CCP Nouri.pdf (/stamps/nouri-stamp.jpg) or Radhwane Damous.PDF (/stamps/radhwane-stamp.png),
 * replacing ONLY the inner central rubber-dater wheels with the chosen export date & matching ink texture.
 */
export async function renderAuthenticCcpStamp(opts: DynamicStampOptions): Promise<string> {
  const srcMap: Record<CcpStampStyle, string> = {
    nouri: "/stamps/nouri-stamp.jpg",
    radhwane: "/stamps/radhwane-stamp.png",
    jijel: "/stamps/jijel-stamp.png",
    elmilia: "/stamps/elmilia-stamp.png",
  };
  const srcUrl = srcMap[opts.style];
  const baseImg = await loadImg(srcUrl);
  const w = baseImg.naturalWidth;
  const h = baseImg.naturalHeight;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return srcUrl;

  ctx.drawImage(baseImg, 0, 0, w, h);

  // Sample average stamp ink color from strong chromatic ink pixels (supports blue AND red stamps)
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let inkCount = 0;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const a = d[i + 3];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    if (a > 80 && chroma > 38 && lum < 210) {
      sumR += r;
      sumG += g;
      sumB += b;
      inkCount++;
    }

    // Strip white paper background to clean transparent alpha
    if (lum > 230 && chroma < 24) {
      d[i + 3] = 0;
    } else if (lum > 195 && chroma < 28) {
      d[i + 3] = Math.round(((230 - lum) / 35) * 200);
    }
  }
  ctx.putImageData(imgData, 0, 0);

  if (opts.keepOriginalDate) {
    return canvas.toDataURL("image/png");
  }

  const fallbackInk =
    opts.style === "elmilia" ? [196, 62, 52] : [45, 95, 220];
  const inkR = inkCount > 0 ? Math.round(sumR / inkCount) : fallbackInk[0];
  const inkG = inkCount > 0 ? Math.round(sumG / inkCount) : fallbackInk[1];
  const inkB = inkCount > 0 ? Math.round(sumB / inkCount) : fallbackInk[2];

  const { ddMm, year } = parseDateToStampParts(opts.dateInput);

  // Offscreen canvas for the new date wheels so we can apply realistic rubber-ink grain & bleed
  const dateCanvas = document.createElement("canvas");
  dateCanvas.width = w;
  dateCanvas.height = h;
  const dCtx = dateCanvas.getContext("2d");
  if (!dCtx) return canvas.toDataURL("image/png");

  const inkCss = `rgb(${inkR}, ${inkG}, ${inkB})`;

  if (opts.style === "nouri") {
    // 1. Clear ONLY the central date wheel area (leaving H / HA, 18, and outer ring 100% untouched)
    ctx.clearRect(w * 0.305, h * 0.438, w * 0.375, h * 0.275);

    // 2. Draw narrow condensed mechanical dater digits matching Nouri's exact proportions
    dCtx.save();
    dCtx.fillStyle = inkCss;
    dCtx.strokeStyle = inkCss;
    dCtx.textAlign = "center";
    dCtx.textBaseline = "middle";
    dCtx.filter = "blur(0.45px)";

    // Top row: DD-MM (condensed horizontally)
    dCtx.save();
    dCtx.translate(w * 0.49, h * 0.508);
    dCtx.scale(0.68, 1.05);
    dCtx.font = `600 ${Math.round(h * 0.145)}px 'Arial Narrow', 'Roboto Condensed', Arial, sans-serif`;
    dCtx.fillText(ddMm, 0, 0);
    dCtx.restore();

    // Bottom row: YYYY
    dCtx.save();
    dCtx.translate(w * 0.49, h * 0.642);
    dCtx.scale(0.68, 1.05);
    dCtx.font = `600 ${Math.round(h * 0.142)}px 'Arial Narrow', 'Roboto Condensed', Arial, sans-serif`;
    dCtx.fillText(year, 0, 0);
    dCtx.restore();
    dCtx.restore();
  } else if (opts.style === "elmilia") {
    // EL MILIA circular red stamp: horizontal central dater DD-MM / YYYY
    ctx.clearRect(w * 0.305, h * 0.37, w * 0.39, h * 0.295);

    dCtx.save();
    dCtx.fillStyle = inkCss;
    dCtx.textAlign = "center";
    dCtx.textBaseline = "middle";
    dCtx.filter = "blur(0.45px)";

    dCtx.save();
    dCtx.translate(w * 0.495, h * 0.445);
    dCtx.scale(0.7, 1.05);
    dCtx.font = `600 ${Math.round(h * 0.14)}px 'Arial Narrow', 'Roboto Condensed', Arial, sans-serif`;
    dCtx.fillText(ddMm, 0, 0);
    dCtx.restore();

    dCtx.save();
    dCtx.translate(w * 0.495, h * 0.585);
    dCtx.scale(0.7, 1.05);
    dCtx.font = `600 ${Math.round(h * 0.135)}px 'Arial Narrow', 'Roboto Condensed', Arial, sans-serif`;
    dCtx.fillText(year, 0, 0);
    dCtx.restore();
    dCtx.restore();
  } else if (opts.style === "jijel") {
    // JIJEL circular blue stamp: inner dater block rotated +24.8 degrees
    const cx = w * 0.505;
    const cy = h * 0.505;
    const angleRad = (24.8 * Math.PI) / 180;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);
    if (opts.hourText) {
      ctx.clearRect(-w * 0.19, -h * 0.225, w * 0.38, h * 0.115);
    }
    ctx.clearRect(-w * 0.185, -h * 0.09, w * 0.37, h * 0.245);
    ctx.restore();

    dCtx.save();
    dCtx.translate(cx, cy);
    dCtx.rotate(angleRad);
    dCtx.fillStyle = inkCss;
    dCtx.textAlign = "center";
    dCtx.textBaseline = "middle";
    dCtx.filter = "blur(0.45px)";

    if (opts.hourText) {
      dCtx.save();
      dCtx.translate(0, -h * 0.155);
      dCtx.scale(0.7, 1.04);
      dCtx.font = `600 ${Math.round(h * 0.12)}px 'Arial Narrow', 'Roboto Condensed', Arial, sans-serif`;
      dCtx.fillText(opts.hourText, 0, 0);
      dCtx.restore();
    }

    dCtx.save();
    dCtx.translate(-w * 0.01, -h * 0.015);
    dCtx.scale(0.68, 1.04);
    dCtx.font = `600 ${Math.round(h * 0.122)}px 'Arial Narrow', 'Roboto Condensed', Arial, sans-serif`;
    dCtx.fillText(ddMm, 0, 0);
    dCtx.restore();

    dCtx.save();
    dCtx.translate(-w * 0.015, h * 0.118);
    dCtx.scale(0.7, 1.03);
    dCtx.font = `600 ${Math.round(h * 0.115)}px 'Arial Narrow', 'Roboto Condensed', Arial, sans-serif`;
    dCtx.fillText(year, 0, 0);
    dCtx.restore();

    dCtx.restore();
  } else {
    // Radhwane circular stamp: central dater slot rotated +42 degrees around (0.515*w, 0.485*h)
    const cx = w * 0.515;
    const cy = h * 0.485;
    const angleRad = (42.5 * Math.PI) / 180;

    // Clear ONLY the inner date lines inside the tilted box (preserving H box & surrounding stipple)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);
    // Clear DD-MM + YYYY area, and hour area if custom hourText supplied
    if (opts.hourText) {
      ctx.clearRect(-w * 0.03, -h * 0.115, w * 0.19, h * 0.085);
    }
    ctx.clearRect(-w * 0.165, -h * 0.032, w * 0.345, h * 0.185);
    ctx.restore();

    // Draw tilted rubber-dater digits matching Radhwane's exact wheel layout
    dCtx.save();
    dCtx.translate(cx, cy);
    dCtx.rotate(angleRad);
    dCtx.fillStyle = inkCss;
    dCtx.textAlign = "center";
    dCtx.textBaseline = "middle";
    dCtx.filter = "blur(0.55px)";

    if (opts.hourText) {
      dCtx.save();
      dCtx.translate(w * 0.068, -h * 0.07);
      dCtx.scale(0.75, 1.0);
      dCtx.font = `700 ${Math.round(h * 0.072)}px 'Arial Narrow', Arial, sans-serif`;
      dCtx.fillText(opts.hourText, 0, 0);
      dCtx.restore();
    }

    // DD-MM line
    dCtx.save();
    dCtx.translate(w * 0.005, h * 0.025);
    dCtx.scale(0.74, 1.04);
    dCtx.font = `600 ${Math.round(h * 0.11)}px 'Arial Narrow', Arial, sans-serif`;
    dCtx.fillText(ddMm, 0, 0);
    dCtx.restore();

    // YYYY line
    dCtx.save();
    dCtx.translate(-w * 0.01, h * 0.112);
    dCtx.scale(0.74, 1.02);
    dCtx.font = `600 ${Math.round(h * 0.095)}px 'Arial Narrow', Arial, sans-serif`;
    dCtx.fillText(year, 0, 0);
    dCtx.restore();

    dCtx.restore();
  }

  // Apply authentic rubber-ink porosity & micro-stipple texture so new digits match real stamp grain
  const datePixels = dCtx.getImageData(0, 0, w, h);
  const dp = datePixels.data;
  const strength = opts.inkStrength ?? 0.92;

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const idx = (py * w + px) * 4;
      const a = dp[idx + 3];
      if (a === 0) continue;

      // Coarse + fine deterministic ink texture matching rubber stamp pad voids
      const coarse = hash2d(Math.floor(px / 2), Math.floor(py / 2));
      const fine = hash2d(px, py);
      const textureMod =
        coarse < 0.16 ? 0.35 : fine < 0.2 ? 0.62 : 0.78 + fine * 0.22;

      // Subtle color variation matching stamp blue pad
      dp[idx] = Math.max(0, Math.min(255, Math.round(inkR + (fine - 0.5) * 28)));
      dp[idx + 1] = Math.max(0, Math.min(255, Math.round(inkG + (fine - 0.5) * 32)));
      dp[idx + 2] = Math.max(0, Math.min(255, Math.round(inkB + (coarse - 0.5) * 18)));
      dp[idx + 3] = Math.min(255, Math.round(a * textureMod * strength));
    }
  }
  dCtx.putImageData(datePixels, 0, 0);

  // Composite textured date wheels onto the untouched authentic stamp outer ring
  ctx.drawImage(dateCanvas, 0, 0);
  return canvas.toDataURL("image/png");
}
