import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import type { ClientProfile, MonthlyPayslipRecord, PlacedStamp, PrimeRecord } from "../types";
import { calculatePayslip } from "../calculations/payroll";
import { calculatePrimeDeRendement } from "../calculations/prime";
import { formatSpacedNumber } from "../formatters/french";

export async function exportPayslipsVectorPdf(params: {
  client: ClientProfile;
  records: MonthlyPayslipRecord[];
  showStamps: boolean;
  placedStamps: PlacedStamp[];
  filename?: string;
}): Promise<void> {
  const { client, records, showStamps, placedStamps, filename = "Bulletins_de_Paie.pdf" } = params;
  const pdfDoc = await PDFDocument.create();
  const serif = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const sansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const black = rgb(0.08, 0.08, 0.09);
  const borderGray = rgb(0.45, 0.47, 0.5);

  const embeddedStamps = showStamps
    ? await Promise.all(
        placedStamps.map(async (st) => {
          try {
            const res = await fetch(st.imageDataUrl);
            const bytes = new Uint8Array(await res.arrayBuffer());
            const img = await pdfDoc.embedPng(bytes);
            return { st, img };
          } catch {
            return null;
          }
        })
      )
    : [];

  const W = 595.28;
  const H = 841.89;
  const x0 = 24;
  const boxW = 540;
  const splitX = x0 + boxW * 0.445;

  for (const rec of records) {
    const page = pdfDoc.addPage([W, H]);
    const res = calculatePayslip(rec.input);

    const topY = H - 34;
    const headerH = 52;
    const metaH = 92;
    const colHeaderH = 18;
    const bodyH = Math.max(210, res.lines.length * 14.5 + 22);
    const totH = 38;
    const netH = 26;

    const totalH = headerH + metaH + colHeaderH + bodyH + totH + netH;
    const botY = topY - totalH;

    // Outer rectangle
    page.drawRectangle({
      x: x0,
      y: botY,
      width: boxW,
      height: totalH,
      borderColor: borderGray,
      borderWidth: 0.75,
    });

    // Horizontal dividers
    const yAfterHeader = topY - headerH;
    const yAfterMeta = yAfterHeader - metaH;
    const yAfterColHead = yAfterMeta - colHeaderH;
    const yAfterBody = yAfterColHead - bodyH;
    const yAfterTot = yAfterBody - totH;

    for (const yLine of [yAfterHeader, yAfterMeta, yAfterColHead, yAfterBody, yAfterTot]) {
      page.drawLine({
        start: { x: x0, y: yLine },
        end: { x: x0 + boxW, y: yLine },
        color: borderGray,
        thickness: 0.75,
      });
    }

    // Header vertical & inner horizontal
    page.drawLine({
      start: { x: splitX, y: topY },
      end: { x: splitX, y: yAfterMeta },
      color: borderGray,
      thickness: 0.75,
    });
    const ySubHead = topY - 18;
    page.drawLine({
      start: { x: splitX, y: ySubHead },
      end: { x: x0 + boxW, y: ySubHead },
      color: borderGray,
      thickness: 0.6,
    });

    // Employer Header Text
    page.drawText(client.employerNameFr.toUpperCase(), { x: x0 + 5, y: topY - 12, size: 9, font: serif, color: black });
    page.drawText("DIRECTION GENERAL DE", { x: x0 + 5, y: topY - 23, size: 8.5, font: serif, color: black });
    const deptWords = client.employerDepartmentFr.toUpperCase();
    page.drawText(deptWords.slice(0, 44), { x: x0 + 5, y: topY - 34, size: 8, font: serif, color: black });
    if (deptWords.length > 44) {
      page.drawText(deptWords.slice(44, 88).trim(), { x: x0 + 5, y: topY - 45, size: 8, font: serif, color: black });
    }

    // Title + Month/Year
    const bTitle = "Bulletin de Paie";
    const btW = sans.widthOfTextAtSize(bTitle, 9);
    page.drawText(bTitle, {
      x: splitX + (x0 + boxW - splitX - btW) / 2,
      y: topY - 12.5,
      size: 9,
      font: sans,
      color: black,
    });
    const periodLabel = `${rec.month} ${rec.year}`;
    const plW = sansBold.widthOfTextAtSize(periodLabel, 10.5);
    page.drawText(periodLabel, {
      x: splitX + (x0 + boxW - splitX - plW) / 2,
      y: ySubHead - 20,
      size: 10.5,
      font: sansBold,
      color: black,
    });

    // Employee Metadata Left
    const leftMeta = [
      `N° Employeur : ${client.employerNumber}`,
      `Matricule : ${client.matricule}`,
      `Fonction : ${client.jobTitleFr}`,
      `Affect : ${client.affectation}`,
    ];
    leftMeta.forEach((line, idx) => {
      page.drawText(line, { x: x0 + 6, y: yAfterHeader - 14 - idx * 12, size: 8.5, font: sans, color: black });
    });
    page.drawText("H/trav :", { x: x0 + 6, y: yAfterMeta + 17, size: 8.5, font: sans, color: black });
    page.drawText(`J/trav : ${rec.daysWorked}`, { x: x0 + 6, y: yAfterMeta + 5, size: 8.5, font: sans, color: black });

    // Employee Metadata Right
    page.drawText("Nom : ", { x: splitX + 7, y: yAfterHeader - 14, size: 9, font: sans, color: black });
    page.drawText(`${client.firstName} ${client.lastName}`.toUpperCase(), {
      x: splitX + 35,
      y: yAfterHeader - 14,
      size: 9.5,
      font: serifBold,
      color: black,
    });

    const rightCol2X = splitX + 148;
    const totalIndice =
      rec.input.mode === "index"
        ? rec.input.indiceBase + rec.input.indiceEchelon
        : client.indice;

    page.drawText(`Sit Familiale : M0${client.children.length}/00`, { x: splitX + 7, y: yAfterHeader - 35, size: 8.5, font: sans, color: black });
    page.drawText(`Date entrée : ${client.hireDate}`, { x: splitX + 7, y: yAfterHeader - 55, size: 8.5, font: sans, color: black });
    page.drawText(`N° SS : ${client.ssNumber}`, { x: splitX + 7, y: yAfterHeader - 68, size: 8.5, font: sans, color: black });
    page.drawText(`N° Compte : ${client.ccpAccountNumber}/${client.ccpKey}`, { x: splitX + 7, y: yAfterHeader - 81, size: 8.5, font: sans, color: black });

    page.drawText(`Categ/Sec : ${client.categorySection}`, { x: rightCol2X, y: yAfterHeader - 35, size: 8.5, font: sans, color: black });
    page.drawText(`Ech : ${client.echelon}`, { x: rightCol2X, y: yAfterHeader - 47, size: 8.5, font: sans, color: black });
    page.drawText(`INDICE  ${totalIndice}`, { x: rightCol2X, y: yAfterHeader - 59, size: 8.5, font: sans, color: black });
    page.drawText("M/p : CCP", { x: rightCol2X, y: yAfterHeader - 81, size: 8.5, font: sans, color: black });

    // Table columns
    const colWidths = [0.08, 0.365, 0.15, 0.10, 0.155, 0.15];
    const colXs: number[] = [x0];
    for (let c = 0; c < colWidths.length; c++) {
      colXs.push(colXs[c] + boxW * colWidths[c]);
    }
    for (let c = 1; c < colXs.length - 1; c++) {
      page.drawLine({
        start: { x: colXs[c], y: yAfterMeta },
        end: { x: colXs[c], y: yAfterBody },
        color: borderGray,
        thickness: 0.6,
      });
    }

    const headers = ["Code", "Libellé", "Nbr ou Base", "Taux", "Gains", "Retenues"];
    headers.forEach((h, idx) => {
      const tw = serif.widthOfTextAtSize(h, 9);
      const cw = colXs[idx + 1] - colXs[idx];
      page.drawText(h, {
        x: colXs[idx] + (cw - tw) / 2,
        y: yAfterMeta - 12.5,
        size: 9,
        font: serif,
        color: black,
      });
    });

    // Line items
    res.lines.forEach((line, idx) => {
      const ry = yAfterColHead - 14 - idx * 14.5;
      page.drawText(line.code, { x: colXs[0] + 4, y: ry, size: 8.5, font: sans, color: black });
      page.drawText(line.label, { x: colXs[1] + 5, y: ry, size: 8.5, font: sans, color: black });
      if (line.resolvedBase !== null) {
        page.drawText(formatSpacedNumber(line.resolvedBase), { x: colXs[2] + 5, y: ry, size: 8.5, font: sans, color: black });
      }
      if (line.taux !== null) {
        page.drawText(line.taux.toFixed(2), { x: colXs[3] + 5, y: ry, size: 8.5, font: sans, color: black });
      }
      if (line.gains !== null) {
        page.drawText(formatSpacedNumber(line.gains), { x: colXs[4] + 5, y: ry, size: 8.5, font: sans, color: black });
      }
      if (line.retenues !== null) {
        page.drawText(formatSpacedNumber(line.retenues, true), { x: colXs[5] + 5, y: ry, size: 8.5, font: sans, color: black });
      }
    });

    // Totals row
    const totSubY = yAfterBody - 16;
    page.drawLine({ start: { x: x0, y: totSubY }, end: { x: x0 + boxW, y: totSubY }, color: borderGray, thickness: 0.6 });
    const totCols = [
      { label: "Salaire de Poste", val: formatSpacedNumber(res.salaireDePoste), w: 0.315 },
      { label: "Salaire Imposable", val: formatSpacedNumber(res.salaireImposable), w: 0.315 },
      { label: "Gains", val: formatSpacedNumber(res.totalGains), w: 0.185 },
      { label: "Retenues", val: formatSpacedNumber(res.totalRetenues), w: 0.185 },
    ];
    let tx = x0;
    totCols.forEach((tc, i) => {
      const w = boxW * tc.w;
      if (i > 0) {
        page.drawLine({ start: { x: tx, y: yAfterBody }, end: { x: tx, y: yAfterTot }, color: borderGray, thickness: 0.6 });
      }
      const lw = sans.widthOfTextAtSize(tc.label, 8.5);
      const vw = sans.widthOfTextAtSize(tc.val, 8.5);
      page.drawText(tc.label, { x: tx + (w - lw) / 2, y: yAfterBody - 11.5, size: 8.5, font: sans, color: black });
      page.drawText(tc.val, { x: tx + (w - vw) / 2, y: totSubY - 14.5, size: 8.5, font: sans, color: black });
      tx += w;
    });

    // Net à payer
    page.drawText("Net à payer :", { x: x0 + 6, y: botY + 9, size: 9.5, font: serif, color: black });
    page.drawText(formatSpacedNumber(res.netAPayer), { x: x0 + 82, y: botY + 9, size: 10, font: sansBold, color: black });

    // Optional untouched stamps
    for (const item of embeddedStamps) {
      if (!item) continue;
      const { st, img } = item;
      const sw = (st.wPct / 100) * W;
      const sh = sw * (img.height / Math.max(1, img.width));
      const sx = (st.xPct / 100) * W;
      const sy = H - (st.yPct / 100) * H - sh;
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

export async function exportPrimeVectorPdf(params: {
  client: ClientProfile;
  prime: PrimeRecord;
  showStamps: boolean;
  placedStamps: PlacedStamp[];
  filename?: string;
}): Promise<void> {
  const { client, prime, showStamps, placedStamps, filename = "Prime_de_Rendement.pdf" } = params;
  const pdfDoc = await PDFDocument.create();
  const serif = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const black = rgb(0.08, 0.08, 0.09);
  const borderGray = rgb(0.45, 0.47, 0.5);
  const W = 595.28;
  const H = 841.89;
  const page = pdfDoc.addPage([W, H]);

  const res = calculatePrimeDeRendement({
    baseAmount: prime.baseAmount,
    tauxPrimePercent: prime.tauxPrimePercent,
    ssRatePercent: prime.ssRatePercent,
    irgRatePercent: prime.irgRatePercent,
    monthsInPeriod: prime.monthsInPeriod,
  });

  const x0 = 24;
  const boxW = 540;
  const splitX = x0 + boxW * 0.445;
  const topY = H - 34;
  const headerH = 52;
  const metaH = 82;
  const colHeaderH = 18;
  const bodyH = 110;
  const netH = 28;
  const totalH = headerH + metaH + colHeaderH + bodyH + netH;
  const botY = topY - totalH;

  page.drawRectangle({ x: x0, y: botY, width: boxW, height: totalH, borderColor: borderGray, borderWidth: 0.75 });
  const yAfterHeader = topY - headerH;
  const yAfterMeta = yAfterHeader - metaH;
  const yAfterColHead = yAfterMeta - colHeaderH;
  const yAfterBody = yAfterColHead - bodyH;

  for (const yL of [yAfterHeader, yAfterMeta, yAfterColHead, yAfterBody]) {
    page.drawLine({ start: { x: x0, y: yL }, end: { x: x0 + boxW, y: yL }, color: borderGray, thickness: 0.75 });
  }
  page.drawLine({ start: { x: splitX, y: topY }, end: { x: splitX, y: yAfterMeta }, color: borderGray, thickness: 0.75 });
  const ySubHead = topY - 22;
  page.drawLine({ start: { x: splitX, y: ySubHead }, end: { x: x0 + boxW, y: ySubHead }, color: borderGray, thickness: 0.6 });

  page.drawText(client.employerNameFr.toUpperCase(), { x: x0 + 5, y: topY - 12, size: 9, font: serif, color: black });
  page.drawText(client.employerDepartmentFr.slice(0, 46).toUpperCase(), { x: x0 + 5, y: topY - 26, size: 8, font: serif, color: black });

  const hTitle = `Prime de Rendement ${prime.year}`;
  const htW = serifBold.widthOfTextAtSize(hTitle, 10);
  page.drawText(hTitle, { x: splitX + (x0 + boxW - splitX - htW) / 2, y: topY - 14, size: 10, font: serifBold, color: black });
  const ptW = serifBold.widthOfTextAtSize(prime.title, 10);
  page.drawText(prime.title, { x: splitX + (x0 + boxW - splitX - ptW) / 2, y: ySubHead - 18, size: 10, font: serifBold, color: black });

  page.drawText(`N° Employeur : ${client.employerNumber}`, { x: x0 + 6, y: yAfterHeader - 13, size: 8.5, font: sans, color: black });
  page.drawText(`Matricule : ${client.matricule}`, { x: x0 + 6, y: yAfterHeader - 25, size: 8.5, font: sans, color: black });
  page.drawText(`Fonction : ${client.jobTitleFr}`, { x: x0 + 6, y: yAfterHeader - 37, size: 8.5, font: sans, color: black });
  page.drawText(`Affect : ${client.affectation}`, { x: x0 + 6, y: yAfterHeader - 49, size: 8.5, font: sans, color: black });
  page.drawText(`J/trav : ${prime.daysWorked}`, { x: x0 + 6, y: yAfterMeta + 6, size: 8.5, font: sans, color: black });

  page.drawText("Nom : ", { x: splitX + 7, y: yAfterHeader - 14, size: 9, font: sans, color: black });
  page.drawText(`${client.firstName} ${client.lastName}`.toUpperCase(), { x: splitX + 35, y: yAfterHeader - 14, size: 9.5, font: serifBold, color: black });
  page.drawText(`Sit Familiale : M0${client.children.length}/00`, { x: splitX + 7, y: yAfterHeader - 34, size: 8.5, font: sans, color: black });
  page.drawText(`N° Compte : ${client.ccpAccountNumber}/${client.ccpKey}`, { x: splitX + 7, y: yAfterHeader - 70, size: 8.5, font: sans, color: black });
  page.drawText(`Categ/Sec : ${client.categorySection}`, { x: splitX + 150, y: yAfterHeader - 34, size: 8.5, font: sans, color: black });
  page.drawText(`Ech : ${client.echelon}  INDICE ${client.indice}`, { x: splitX + 150, y: yAfterHeader - 50, size: 8.5, font: sans, color: black });
  page.drawText("M/p : CCP", { x: splitX + 150, y: yAfterHeader - 70, size: 8.5, font: sans, color: black });

  const rows = [
    ["333", "Prime de Rendement", formatSpacedNumber(prime.baseAmount), String(prime.tauxPrimePercent), formatSpacedNumber(res.grossBonus), ""],
    ["610", "Retenue SS", formatSpacedNumber(res.grossBonus), String(prime.ssRatePercent), "", formatSpacedNumber(res.ssDeduction)],
    ["980", "Retenue IRG", formatSpacedNumber(res.irgBase), String(prime.irgRatePercent), "", formatSpacedNumber(res.irgDeduction)],
  ];
  const colWidths = [0.08, 0.365, 0.15, 0.10, 0.155, 0.15];
  const colXs: number[] = [x0];
  for (let c = 0; c < colWidths.length; c++) colXs.push(colXs[c] + boxW * colWidths[c]);
  for (let c = 1; c < colXs.length - 1; c++) {
    page.drawLine({ start: { x: colXs[c], y: yAfterMeta }, end: { x: colXs[c], y: yAfterBody }, color: borderGray, thickness: 0.6 });
  }
  ["Code", "Libellé", "Nbr ou Base", "Taux", "Gains", "Retenues"].forEach((h, idx) => {
    const tw = serif.widthOfTextAtSize(h, 9);
    page.drawText(h, { x: colXs[idx] + (colXs[idx + 1] - colXs[idx] - tw) / 2, y: yAfterMeta - 12.5, size: 9, font: serif, color: black });
  });
  rows.forEach((r, rIdx) => {
    const ry = yAfterColHead - 18 - rIdx * 18;
    r.forEach((cell, cIdx) => {
      if (cell) page.drawText(cell, { x: colXs[cIdx] + 6, y: ry, size: 8.5, font: sans, color: black });
    });
  });

  page.drawText(`Net à Payer :   ${formatSpacedNumber(res.netAPayer)}`, { x: x0 + 95, y: botY + 10, size: 10, font: serifBold, color: black });
  page.drawText(`Net Par Mois :   ${formatSpacedNumber(res.netParMois)}`, { x: x0 + 340, y: botY + 10, size: 10, font: serifBold, color: black });

  if (showStamps) {
    for (const st of placedStamps) {
      try {
        const resImg = await fetch(st.imageDataUrl);
        const bytes = new Uint8Array(await resImg.arrayBuffer());
        const img = await pdfDoc.embedPng(bytes);
        const sw = (st.wPct / 100) * W;
        const sh = sw * (img.height / Math.max(1, img.width));
        const sx = (st.xPct / 100) * W;
        const sy = H - (st.yPct / 100) * H - sh;
        page.drawImage(img, { x: sx, y: sy, width: sw, height: sh, rotate: degrees(-st.rotationDeg), opacity: st.opacity });
      } catch {
        // ignore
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
