import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import type { BankTransactionRow, ComputedBankRow } from "../calculations/banking";
import { formatSpacedNumber } from "../formatters/french";
import type { PlacedStamp } from "../types";
import { CCP_WATERMARK_PATH_P1, CCP_WATERMARK_PATH_P2 } from "./ccpWatermarkPaths";

export interface CcpDisplayLine {
  kind: "spacer" | "tx";
  dateStr: string;
  code: string;
  label: string;
  refMain: string;
  refSuffix: string;
  creditStr: string;
  debitStr: string;
  taxStr: string;
  avoirStr: string;
}

export interface CcpDocumentMetadata {
  reconstructCode: string;
  periodStart: string;
  periodEnd: string;
  issuedDate: string;
  accountNumber: string;
  accountKey: string;
  holderLine: string;
  addressLine1: string;
  addressLine2: string;
  addressLine3: string;
  showWatermark: boolean;
}

/**
 * Exact page coordinates in A4 points (595 x 842) measured from Sources/Relevé CCP Nouri.pdf
 */
export const CCP_A4 = {
  width: 595,
  height: 842,
  colonsX: [20.64, 91.03, 207.76, 301.34, 394.71, 464.75, 567.54],
  dashXStart: 19.32,
  dashCount: 119,
  dashStep: 4.635,
  dashTopY: 680.87,
  dashMidY: 634.07,
  dashBotY: 35.21,
  firstRowY: 623.3,
  rowPitch: 11.7,
  linesPerPage: 50,
  // Exact stamp box from Relevé CCP Nouri.pdf Page 1 Op 1539 transform:
  // [87.27, 0, 0, 80.12, 474.30, 716.45]
  defaultStamp: {
    xPct: (474.3 / 595) * 100, // 79.71%
    yPct: ((842 - 716.45 - 80.12) / 842) * 100, // 5.40%
    wPct: (87.27 / 595) * 100, // 14.67%
  },
} as const;

export function paginateCcpVectorLines(rows: ComputedBankRow[]): CcpDisplayLine[][] {
  const flat: CcpDisplayLine[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const prev = i > 0 ? rows[i - 1] : null;
    const next = i < rows.length - 1 ? rows[i + 1] : null;

    const prevSameDateAndNotPaieSplit =
      prev !== null &&
      prev.date === r.date &&
      !prev.designation.toUpperCase().includes("PAIE");

    if (!prevSameDateAndNotPaieSplit) {
      flat.push({
        kind: "spacer",
        dateStr: "",
        code: "",
        label: "",
        refMain: "",
        refSuffix: "",
        creditStr: "",
        debitStr: "",
        taxStr: "",
        avoirStr: "",
      });
    }

    const nextSameDateAndNotPaieSplit =
      next !== null &&
      next.date === r.date &&
      !r.designation.toUpperCase().includes("PAIE");

    const desigParts = r.designation.trim().split(/\s+/);
    const code = desigParts[0] || r.code;
    const label = desigParts.slice(1).join(" ") || "";

    const refClean = r.reference.replace(/:$/, "").trim();
    const refParts = refClean.split(/\s+/);
    const refMain = refParts[0] || "";
    const refSuffix = refParts.slice(1).join(" ") || "";

    flat.push({
      kind: "tx",
      dateStr: prevSameDateAndNotPaieSplit ? "" : r.date,
      code,
      label,
      refMain,
      refSuffix,
      creditStr: r.credit > 0 ? formatSpacedNumber(r.credit, true) : "",
      debitStr: r.debit > 0 ? formatSpacedNumber(r.debit, true) : "",
      taxStr: r.effectiveTax > 0 ? formatSpacedNumber(r.effectiveTax, true) : "",
      avoirStr: nextSameDateAndNotPaieSplit ? "" : formatSpacedNumber(r.runningBalance, true),
    });
  }

  flat.push({
    kind: "spacer",
    dateStr: "",
    code: "",
    label: "",
    refMain: "",
    refSuffix: "",
    creditStr: "",
    debitStr: "",
    taxStr: "",
    avoirStr: "",
  });

  const pages: CcpDisplayLine[][] = [];
  let cursor = 0;
  while (cursor < flat.length || pages.length === 0) {
    const slice = flat.slice(cursor, cursor + CCP_A4.linesPerPage);
    cursor += CCP_A4.linesPerPage;

    if (slice.length > 0 && slice[0].kind !== "spacer") {
      slice.unshift({
        kind: "spacer",
        dateStr: "",
        code: "",
        label: "",
        refMain: "",
        refSuffix: "",
        creditStr: "",
        debitStr: "",
        taxStr: "",
        avoirStr: "",
      });
    }
    const padded = slice.slice(0, CCP_A4.linesPerPage);
    while (padded.length < CCP_A4.linesPerPage) {
      padded.push({
        kind: "spacer",
        dateStr: "",
        code: "",
        label: "",
        refMain: "",
        refSuffix: "",
        creditStr: "",
        debitStr: "",
        taxStr: "",
        avoirStr: "",
      });
    }
    pages.push(padded);
  }

  return pages;
}

/**
 * Generates an exact pure-vector A4 PDF matching Sources/Relevé CCP Nouri.pdf:
 * - Regular Courier (7.92pt) for text/amounts (matching g_d0_f1 IBMCourier)
 * - Courier-Bold (13pt dashes, 8.5pt colons) for grid borders & colons (matching g_d0_f2)
 * - Exact extracted Bezier SVG outline paths for ORIGINAL ALGERIE POSTE watermark
 * - Optional dynamic-date authentic PNG stamp placed at exact coordinates
 */
export async function exportCcpVectorPdf(params: {
  pages: CcpDisplayLine[][];
  meta: CcpDocumentMetadata;
  placedStamps?: PlacedStamp[];
  filename?: string;
}): Promise<void> {
  const { pages, meta, placedStamps = [], filename = "Releve_CCP_Vector.pdf" } = params;
  const pdfDoc = await PDFDocument.create();
  const courier = await pdfDoc.embedFont(StandardFonts.Courier);
  const courierBold = await pdfDoc.embedFont(StandardFonts.CourierBold);

  const black = rgb(0, 0, 0);
  const watermarkColor = rgb(0.42, 0.44, 0.48);
  const fontSize = 7.92;
  const colonSize = 8.5;

  const embeddedStamps = await Promise.all(
    placedStamps.map(async (st) => {
      try {
        const res = await fetch(st.imageDataUrl);
        const bytes = new Uint8Array(await res.arrayBuffer());
        const isJpg = st.imageDataUrl.startsWith("data:image/jpeg");
        const img = isJpg ? await pdfDoc.embedJpg(bytes) : await pdfDoc.embedPng(bytes);
        return { st, img };
      } catch {
        return null;
      }
    })
  );

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const page = pdfDoc.addPage([CCP_A4.width, CCP_A4.height]);
    const pageLines = pages[pIdx];

    // Exact extracted ORIGINAL ALGERIE POSTE Bezier watermark
    if (meta.showWatermark) {
      const wmPath = pIdx % 2 === 0 ? CCP_WATERMARK_PATH_P1 : CCP_WATERMARK_PATH_P2;
      page.drawSvgPath(wmPath, {
        x: 0,
        y: CCP_A4.height,
        color: watermarkColor,
        opacity: 0.22,
      });
    }

    // Header text (regular Courier matching g_d0_f1!)
    page.drawText("CENTRE NATIONAL", { x: 21, y: 800.02, size: fontSize, font: courier, color: black });
    page.drawText("ALGERIE POSTE", { x: 226.05, y: 800.02, size: fontSize, font: courier, color: black });
    page.drawText(`PAGE : ${pIdx + 1}`, { x: 389.8, y: 799.25, size: fontSize, font: courier, color: black });

    page.drawText("DES", { x: 21.23, y: 788.12, size: fontSize, font: courier, color: black });
    page.drawText("CHEQUES POSTAUX", { x: 21, y: 776.28, size: fontSize, font: courier, color: black });
    page.drawText("R E L E V E   D E S     O P E R A T I O N S", {
      x: 142.64,
      y: 776.27,
      size: fontSize,
      font: courier,
      color: black,
    });
    page.drawText(`LE : ${meta.issuedDate}`, { x: 362.25, y: 776.28, size: fontSize, font: courier, color: black });

    page.drawText("RECONSTRUCT", { x: 21.13, y: 752.75, size: fontSize, font: courier, color: black });
    page.drawText(`EFFECTUEES DU ${meta.periodStart}   AU   ${meta.periodEnd}`, {
      x: 184.03,
      y: 753.41,
      size: fontSize,
      font: courier,
      color: black,
    });

    page.drawText(meta.reconstructCode, { x: 20.74, y: 740.99, size: fontSize, font: courier, color: black });
    page.drawText(
      `SUR LE COMPTE COURANT POSTAL  NO :${meta.accountNumber}  CLE : ${meta.accountKey}`,
      { x: 194.16, y: 740.99, size: fontSize, font: courier, color: black }
    );

    page.drawText(`OUVERT A : ${meta.holderLine}`, { x: 184.03, y: 729.44, size: fontSize, font: courier, color: black });
    page.drawText(meta.addressLine1, { x: 236.19, y: 717.95, size: fontSize, font: courier, color: black });
    page.drawText(meta.addressLine2, { x: 236.19, y: 706.12, size: fontSize, font: courier, color: black });
    page.drawText(meta.addressLine3, { x: 236.19, y: 694.52, size: fontSize, font: courier, color: black });

    const drawDashes = (y: number) => {
      // Crisp 3.4 x 0.6pt vector dash bars matching Sources/Relevé CCP Vector Template.svg Layer_5
      for (let d = 0; d < CCP_A4.dashCount; d++) {
        page.drawRectangle({
          x: CCP_A4.dashXStart + d * CCP_A4.dashStep,
          y: y + 2.8,
          width: 3.4,
          height: 0.6,
          color: black,
        });
      }
    };

    const drawColons = (y: number) => {
      for (const cx of CCP_A4.colonsX) {
        page.drawText(":", { x: cx, y, size: colonSize, font: courierBold, color: black });
      }
    };

    drawDashes(CCP_A4.dashTopY);

    drawColons(670.2);
    page.drawText("DATE", { x: 53.68, y: 671.42, size: fontSize, font: courier, color: black });
    page.drawText("DESIGNATION", { x: 118.73, y: 671.11, size: fontSize, font: courier, color: black });
    page.drawText("CREDIT", { x: 240.3, y: 671.11, size: fontSize, font: courier, color: black });
    page.drawText("DEBIT", { x: 338.74, y: 671.11, size: fontSize, font: courier, color: black });
    page.drawText("TAXES", { x: 417.98, y: 671.11, size: fontSize, font: courier, color: black });
    page.drawText("AVOIR", { x: 506.74, y: 671.11, size: fontSize, font: courier, color: black });

    drawColons(658.5);
    page.drawText("DES", { x: 53.69, y: 659.21, size: fontSize, font: courier, color: black });
    page.drawText("DU", { x: 506.74, y: 659.52, size: fontSize, font: courier, color: black });

    drawColons(646.8);
    page.drawText("OPERATIONS", { x: 34.69, y: 647.67, size: fontSize, font: courier, color: black });
    page.drawText("COMPTE", { x: 501.94, y: 647.36, size: fontSize, font: courier, color: black });

    drawDashes(CCP_A4.dashMidY);

    pageLines.forEach((line, idx) => {
      const y = CCP_A4.firstRowY - idx * CCP_A4.rowPitch;
      drawColons(y);
      if (line.kind === "spacer") return;

      const ty = y - 0.38;
      if (line.dateStr) {
        page.drawText(line.dateStr, { x: 30.3, y: ty, size: fontSize, font: courier, color: black });
      }
      if (line.code) {
        page.drawText(line.code, { x: 99.74, y: ty, size: fontSize, font: courier, color: black });
      }
      if (line.label) {
        page.drawText(line.label, { x: 118.9, y: ty, size: fontSize, font: courier, color: black });
      }
      if (line.refMain) {
        page.drawText(line.refMain, { x: 155.86, y: ty, size: fontSize, font: courier, color: black });
      }
      if (line.refSuffix) {
        page.drawText(line.refSuffix, { x: 198.97, y: ty, size: fontSize, font: courier, color: black });
      }
      if (line.creditStr) {
        const w = courier.widthOfTextAtSize(line.creditStr, fontSize);
        page.drawText(line.creditStr, { x: 296.6 - w, y: ty, size: fontSize, font: courier, color: black });
      }
      if (line.debitStr) {
        const w = courier.widthOfTextAtSize(line.debitStr, fontSize);
        page.drawText(line.debitStr, { x: 390.9 - w, y: ty, size: fontSize, font: courier, color: black });
      }
      if (line.taxStr) {
        const w = courier.widthOfTextAtSize(line.taxStr, fontSize);
        page.drawText(line.taxStr, { x: 460.8 - w, y: ty, size: fontSize, font: courier, color: black });
      }
      if (line.avoirStr) {
        const w = courier.widthOfTextAtSize(line.avoirStr, fontSize);
        page.drawText(line.avoirStr, { x: 563.4 - w, y: ty, size: fontSize, font: courier, color: black });
      }
    });

    drawDashes(CCP_A4.dashBotY);

    if (pIdx === 0) {
      for (const item of embeddedStamps) {
        if (!item) continue;
        const { st, img } = item;
        const sw = (st.wPct / 100) * CCP_A4.width;
        const sh = sw * (img.height / Math.max(1, img.width));
        const sx = (st.xPct / 100) * CCP_A4.width;
        const sy = CCP_A4.height - (st.yPct / 100) * CCP_A4.height - sh;
        page.drawImage(img, {
          x: sx,
          y: sy,
          width: sw,
          height: sh,
          rotate: degrees(-st.rotationDeg),
          opacity: st.opacity,
        });
      }
    }
  }

  const bytes = await pdfDoc.save();
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Exact dataset from Sources/Relevé CCP Nouri.pdf (Pages 1-2)
 */
export const NOURI_CCP_PRESET: {
  openingBalance: number;
  meta: CcpDocumentMetadata;
  transactions: BankTransactionRow[];
} = {
  openingBalance: 154820.77,
  meta: {
    reconstructCode: "0701202434630759",
    periodStart: "01/07/2024",
    periodEnd: "07/01/2024",
    issuedDate: "07 Jan 2024",
    accountNumber: "22689995",
    accountKey: "68",
    holderLine: "M.TABOUCHE NOUREDDINE",
    addressLine1: "CITE DJENANE ZITOUNE",
    addressLine2: "SETTARA",
    addressLine3: "18026 BORDJ ALI",
    showWatermark: true,
  },
  transactions: [
    { id: "n-1", date: "04/07/2023", code: "263", designation: "263 PAIE", reference: "00003026 98", credit: 81920.18, debit: 0, manualTax: 0, autoTax: true },
    { id: "n-2", date: "05/07/2023", code: "205", designation: "205 TAXE", reference: "99999999 22", credit: 0, debit: 200, manualTax: 0, autoTax: true },
    { id: "n-3", date: "06/07/2023", code: "223", designation: "223 DAB", reference: "00003106 78", credit: 0, debit: 2500, manualTax: 0, autoTax: true },
    { id: "n-4", date: "06/07/2023", code: "223", designation: "223 DAB", reference: "00003106 78", credit: 0, debit: 1500, manualTax: 0, autoTax: true },
    { id: "n-5", date: "08/07/2023", code: "223", designation: "223 DAB", reference: "00003106 78", credit: 0, debit: 15000, manualTax: 30, autoTax: true },
    { id: "n-6", date: "23/07/2023", code: "005", designation: "005 TAXE", reference: "00003102 67", credit: 0, debit: 10, manualTax: 0, autoTax: true },
    { id: "n-7", date: "23/07/2023", code: "223", designation: "223 DAB", reference: "00003107 78", credit: 0, debit: 12000, manualTax: 30, autoTax: true },
    { id: "n-8", date: "29/07/2023", code: "223", designation: "223 DAB", reference: "00003107 78", credit: 0, debit: 2000, manualTax: 0, autoTax: true },
    { id: "n-9", date: "03/08/2023", code: "263", designation: "263 PAIE", reference: "00003026 98", credit: 81471.24, debit: 0, manualTax: 0, autoTax: true },
    { id: "n-10", date: "05/08/2023", code: "205", designation: "205 TAXE", reference: "00000005 67", credit: 0, debit: 15, manualTax: 0, autoTax: true },
    { id: "n-11", date: "06/08/2023", code: "005", designation: "005 TAXE", reference: "00003013 54", credit: 0, debit: 10, manualTax: 0, autoTax: true },
    { id: "n-12", date: "06/08/2023", code: "223", designation: "223 DAB", reference: "00003107 78", credit: 0, debit: 15000, manualTax: 30, autoTax: true },
    { id: "n-13", date: "07/08/2023", code: "223", designation: "223 DAB", reference: "00003108 54", credit: 0, debit: 2500, manualTax: 0, autoTax: true },
    { id: "n-14", date: "07/08/2023", code: "223", designation: "223 DAB", reference: "00003108 54", credit: 0, debit: 1500, manualTax: 0, autoTax: true },
    { id: "n-15", date: "26/08/2023", code: "223", designation: "223 DAB", reference: "00003108 54", credit: 0, debit: 14000, manualTax: 30, autoTax: true },
    { id: "n-16", date: "28/08/2023", code: "205", designation: "205 TAXE", reference: "99999999 25", credit: 0, debit: 350, manualTax: 0, autoTax: true },
    { id: "n-17", date: "04/09/2023", code: "263", designation: "263 PAIE", reference: "00003026 98", credit: 80576.36, debit: 0, manualTax: 0, autoTax: true },
    { id: "n-18", date: "05/09/2023", code: "005", designation: "005 TAXE", reference: "00003102 82", credit: 0, debit: 10, manualTax: 0, autoTax: true },
    { id: "n-19", date: "05/09/2023", code: "223", designation: "223 DAB", reference: "00003800 82", credit: 0, debit: 17000, manualTax: 30, autoTax: true },
    { id: "n-20", date: "08/09/2023", code: "223", designation: "223 DAB", reference: "00003800 82", credit: 0, debit: 1500, manualTax: 0, autoTax: true },
    { id: "n-21", date: "08/09/2023", code: "223", designation: "223 DAB", reference: "00003800 82", credit: 0, debit: 2500, manualTax: 0, autoTax: true },
    { id: "n-22", date: "21/09/2023", code: "005", designation: "005 TAXE", reference: "00003812 67", credit: 0, debit: 10, manualTax: 0, autoTax: true },
    { id: "n-23", date: "21/09/2023", code: "223", designation: "223 DAB", reference: "00003108 23", credit: 0, debit: 12000, manualTax: 30, autoTax: true },
    { id: "n-24", date: "04/10/2023", code: "263", designation: "263 PAIE", reference: "00003026 98", credit: 81920.18, debit: 0, manualTax: 0, autoTax: true },
    { id: "n-25", date: "06/10/2023", code: "005", designation: "005 TAXE", reference: "00003800 67", credit: 0, debit: 10, manualTax: 0, autoTax: true },
    { id: "n-26", date: "06/10/2023", code: "223", designation: "223 DAB", reference: "00003108 23", credit: 0, debit: 11000, manualTax: 30, autoTax: true },
    { id: "n-27", date: "08/10/2023", code: "223", designation: "223 DAB", reference: "00003108 23", credit: 0, debit: 2500, manualTax: 0, autoTax: true },
    { id: "n-28", date: "08/10/2023", code: "223", designation: "223 DAB", reference: "00003108 23", credit: 0, debit: 1500, manualTax: 0, autoTax: true },
    { id: "n-29", date: "20/10/2023", code: "223", designation: "223 DAB", reference: "00003107 54", credit: 0, debit: 15000, manualTax: 30, autoTax: true },
    { id: "n-30", date: "05/11/2023", code: "263", designation: "263 PAIE", reference: "00003026 98", credit: 81471.24, debit: 0, manualTax: 0, autoTax: true },
    { id: "n-31", date: "05/11/2023", code: "005", designation: "005 TAXE", reference: "00003100 35", credit: 0, debit: 10, manualTax: 0, autoTax: true },
    { id: "n-32", date: "05/11/2023", code: "223", designation: "223 DAB", reference: "00003107 54", credit: 0, debit: 14000, manualTax: 30, autoTax: true },
    { id: "n-33", date: "08/11/2023", code: "223", designation: "223 DAB", reference: "00003107 54", credit: 0, debit: 1500, manualTax: 0, autoTax: true },
    { id: "n-34", date: "08/11/2023", code: "223", designation: "223 DAB", reference: "00003102 35", credit: 0, debit: 2500, manualTax: 0, autoTax: true },
    { id: "n-35", date: "14/11/2023", code: "223", designation: "223 DAB", reference: "00003102 35", credit: 0, debit: 9000, manualTax: 30, autoTax: true },
    { id: "n-36", date: "24/11/2023", code: "005", designation: "005 TAXE", reference: "00003106 98", credit: 0, debit: 10, manualTax: 0, autoTax: true },
    { id: "n-37", date: "24/11/2023", code: "223", designation: "223 DAB", reference: "00003102 35", credit: 0, debit: 13000, manualTax: 30, autoTax: true },
    { id: "n-38", date: "04/12/2023", code: "263", designation: "263 PAIE", reference: "00003026 98", credit: 82366.12, debit: 0, manualTax: 0, autoTax: true },
    { id: "n-39", date: "08/12/2023", code: "223", designation: "223 DAB", reference: "00003130 74", credit: 0, debit: 2500, manualTax: 0, autoTax: true },
    { id: "n-40", date: "08/12/2023", code: "223", designation: "223 DAB", reference: "00003130 74", credit: 0, debit: 1500, manualTax: 0, autoTax: true },
    { id: "n-41", date: "10/12/2023", code: "005", designation: "005 TAXE", reference: "00003812 39", credit: 0, debit: 10, manualTax: 0, autoTax: true },
    { id: "n-42", date: "10/12/2023", code: "223", designation: "223 DAB", reference: "00003130 74", credit: 0, debit: 14000, manualTax: 30, autoTax: true },
    { id: "n-43", date: "21/12/2023", code: "005", designation: "005 TAXE", reference: "00003067 39", credit: 0, debit: 10, manualTax: 0, autoTax: true },
    { id: "n-44", date: "21/12/2023", code: "223", designation: "223 DAB", reference: "00003084 39", credit: 0, debit: 12000, manualTax: 30, autoTax: true },
  ],
};
