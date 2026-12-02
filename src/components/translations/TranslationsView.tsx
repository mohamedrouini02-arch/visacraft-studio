"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  FileDown,
  Loader2,
  Plus,
  Save,
  Scissors,
  Sparkles,
  Stamp,
  Trash2,
  Upload,
} from "lucide-react";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import type {
  ClientProfile,
  PlacedStamp,
  SavedStamp,
  TranslationDocument,
} from "@/lib/types";
import { cropStampExactPixels } from "@/lib/replication/pixelEngine";
import { readImageFileAsDataUrl, renderPdfToPages } from "@/lib/replication/pdfProcessor";
import { formatIsoToFrenchDate, daysBetweenDates } from "@/lib/formatters/french";
import { A4SheetWrapper } from "../templates/A4SheetWrapper";
import { MobileWorkspaceSwitch } from "../templates/MobileWorkspaceSwitch";

interface Props {
  client: ClientProfile;
  stamps: SavedStamp[];
  translations: TranslationDocument[];
  hasGeminiKey: boolean;
  onSaveStamp: (stamp: SavedStamp) => Promise<void>;
  onDeleteStamp: (id: string) => Promise<void>;
  onSaveTranslation: (doc: TranslationDocument) => Promise<void>;
}

const INPUT_CLS =
  "w-full px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md focus:outline-none focus:border-zinc-500 transition";

export function TranslationsView({
  client,
  stamps,
  translations,
  hasGeminiKey,
  onSaveStamp,
  onDeleteStamp,
  onSaveTranslation,
}: Props) {
  const [sourceImageUrl, setSourceImageUrl] = useState<string>("");
  const [sourceFileName, setSourceFileName] = useState<string>("");
  const [sourceText, setSourceText] = useState<string>("");
  const [targetLang, setTargetLang] = useState<"fr" | "en">("fr");

  const [docId, setDocId] = useState<string>(`tr-${Date.now()}`);
  const [title, setTitle] = useState("Traduction Officielle — Attestation de Travail");
  const [headerCountry, setHeaderCountry] = useState(
    "RÉPUBLIQUE ALGÉRIENNE DÉMOCRATIQUE ET POPULAIRE"
  );
  const [headerMinistry, setHeaderMinistry] = useState(client.employerNameFr);
  const [headerSubtitle, setHeaderSubtitle] = useState(client.employerDepartmentFr);
  const [referenceLine, setReferenceLine] = useState("N° : 2026/20");
  const [documentTitle, setDocumentTitle] = useState("ATTESTATION DE TRAVAIL");
  const [bodyParagraphs, setBodyParagraphs] = useState<string[]>([
    `Je soussigné, Directeur de l'établissement (${client.affectation}), atteste par la présente que :`,
    `Monsieur : ${client.lastName} ${client.firstName}`,
    `Né le : ${formatIsoToFrenchDate(client.birthDate)} à ${client.birthPlace} (${client.birthWilaya})`,
    `Grade et lieu de travail : ${client.jobTitleFr} au sein des services de la ${client.employerDepartmentFr}.`,
    `Date d'entrée en fonction : du ${formatIsoToFrenchDate(client.hireDate)} à ce jour.`,
    `La présente attestation est délivrée à l'intéressé sur sa demande, pour servir et valoir ce que de droit.`,
  ]);
  const [footerPlaceDate, setFooterPlaceDate] = useState(
    `Fait à ${client.birthPlace}, le 27/10/2026`
  );
  const [translatorCertLine, setTranslatorCertLine] = useState(
    "Traduction certifiée conforme à l'original rédigé en langue arabe — Vu ne varietur."
  );
  const [placedStamps, setPlacedStamps] = useState<PlacedStamp[]>([]);
  const [showStamps, setShowStamps] = useState<boolean>(true);
  const [selectedStampId, setSelectedStampId] = useState<string | null>(null);
  const [activeSet, setActiveSet] = useState<"yassad" | "latreche" | "arab_de" | "clear">(
    "yassad"
  );

  // Stamp Cropper
  const [stampCaptureSheetUrl, setStampCaptureSheetUrl] = useState<string>("");
  const [stampCropBox, setStampCropBox] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  const [newStampName, setNewStampName] = useState("Cachet Traducteur Assermenté");
  const [busyMsg, setBusyMsg] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [mobilePane, setMobilePane] = useState<"edit" | "preview">("edit");

  const cropContainerRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const stampDragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const selectedPlacedStamp = placedStamps.find((s) => s.id === selectedStampId) ?? null;

  const findStampUrl = (builtinId: string, fallbackPath: string) =>
    stamps.find((s) => s.id === builtinId)?.imageDataUrl ?? fallbackPath;

  const applyTranslatorStampSet = (setKey: "yassad" | "latreche" | "arab_de" | "clear") => {
    setActiveSet(setKey);
    if (setKey === "clear") {
      setPlacedStamps([]);
      setSelectedStampId(null);
      return;
    }
    const now = Date.now();
    if (setKey === "yassad") {
      setPlacedStamps([
        {
          id: `pl-y-droit-${now}`,
          stampId: "builtin-tr-droit-blue",
          name: "Droit de Timbre Trésor (Bleu)",
          imageDataUrl: findStampUrl(
            "builtin-tr-droit-blue",
            "/stamps/translator/droit-timbre-blue.png"
          ),
          xPct: 68,
          yPct: 3.5,
          wPct: 24,
          rotationDeg: 0,
          opacity: 1,
        },
        {
          id: `pl-y-round-${now}`,
          stampId: "builtin-tr-yassad-round",
          name: "YASSAD Rabeh — Sceau Rond",
          imageDataUrl: findStampUrl(
            "builtin-tr-yassad-round",
            "/stamps/translator/yassad-round.png"
          ),
          xPct: 40,
          yPct: 73.5,
          wPct: 19,
          rotationDeg: 0,
          opacity: 1,
        },
        {
          id: `pl-y-name-${now}`,
          stampId: "builtin-tr-yassad-name",
          name: "YASSAD Rabeh — Cachet Traducteur",
          imageDataUrl: findStampUrl(
            "builtin-tr-yassad-name",
            "/stamps/translator/yassad-name.png"
          ),
          xPct: 57,
          yPct: 76.5,
          wPct: 34,
          rotationDeg: 0,
          opacity: 1,
        },
      ]);
    } else if (setKey === "latreche") {
      setPlacedStamps([
        {
          id: `pl-l-droit-${now}`,
          stampId: "builtin-tr-droit-blue",
          name: "Droit de Timbre Trésor (Bleu)",
          imageDataUrl: findStampUrl(
            "builtin-tr-droit-blue",
            "/stamps/translator/droit-timbre-blue.png"
          ),
          xPct: 68,
          yPct: 3.5,
          wPct: 23,
          rotationDeg: 0,
          opacity: 1,
        },
        {
          id: `pl-l-etran-${now}`,
          stampId: "builtin-tr-etranger",
          name: "Valable à l'Étranger",
          imageDataUrl: findStampUrl(
            "builtin-tr-etranger",
            "/stamps/translator/valable-etranger.png"
          ),
          xPct: 7,
          yPct: 15,
          wPct: 19,
          rotationDeg: -6,
          opacity: 0.95,
        },
        {
          id: `pl-l-conf-${now}`,
          stampId: "builtin-tr-conforme",
          name: "Traduction Conforme",
          imageDataUrl: findStampUrl(
            "builtin-tr-conforme",
            "/stamps/translator/traduction-conforme.png"
          ),
          xPct: 6,
          yPct: 74,
          wPct: 20,
          rotationDeg: -4,
          opacity: 0.95,
        },
        {
          id: `pl-l-main-${now}`,
          stampId: "builtin-tr-latreche",
          name: "Maître LATRECHE",
          imageDataUrl: findStampUrl(
            "builtin-tr-latreche",
            "/stamps/translator/latreche-translator.png"
          ),
          xPct: 48,
          yPct: 73,
          wPct: 42,
          rotationDeg: 0,
          opacity: 0.96,
        },
      ]);
    } else {
      setPlacedStamps([
        {
          id: `pl-a-droit-${now}`,
          stampId: "builtin-tr-droit-red",
          name: "Droit de Timbre Payé sur État",
          imageDataUrl: findStampUrl(
            "builtin-tr-droit-red",
            "/stamps/translator/droit-timbre-red.png"
          ),
          xPct: 69,
          yPct: 3,
          wPct: 19,
          rotationDeg: 0,
          opacity: 0.95,
        },
        {
          id: `pl-a-main-${now}`,
          stampId: "builtin-tr-arab-de",
          name: "Me ARAB Youcef (DE/FR/AR)",
          imageDataUrl: findStampUrl(
            "builtin-tr-arab-de",
            "/stamps/translator/arab-youcef-de.png"
          ),
          xPct: 48,
          yPct: 71,
          wPct: 42,
          rotationDeg: 0,
          opacity: 0.96,
        },
      ]);
    }
    setShowStamps(true);
  };

  useEffect(() => {
    if (placedStamps.length === 0 && stamps.some((s) => s.id.startsWith("builtin-tr-yassad"))) {
      applyTranslatorStampSet("yassad");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamps.length]);

  const handleUploadSourceDoc = async (file: File) => {
    setBusyMsg("Loading source document...");
    try {
      setSourceFileName(file.name);
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        const pages = await renderPdfToPages(file, { maxPages: 1, scale: 1.8 });
        if (pages[0]) {
          setSourceImageUrl(pages[0].dataUrl);
          setSourceText(pages[0].nativeText);
        }
      } else {
        const img = await readImageFileAsDataUrl(file);
        setSourceImageUrl(img.dataUrl);
      }
    } finally {
      setBusyMsg("");
    }
  };

  const handleUploadStampSource = async (file: File) => {
    setBusyMsg("Loading stamp source...");
    try {
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        const pages = await renderPdfToPages(file, { maxPages: 1, scale: 2.2 });
        if (pages[0]) setStampCaptureSheetUrl(pages[0].dataUrl);
      } else {
        const img = await readImageFileAsDataUrl(file);
        setStampCaptureSheetUrl(img.dataUrl);
      }
    } finally {
      setBusyMsg("");
    }
  };

  const applyPresetTranslation = (
    preset: "work_fr" | "work_en" | "leave_fr" | "leave_en" | "birth_en" | "family_en"
  ) => {
    const leaveDays = daysBetweenDates("2026-12-15", "2026-12-29");
    if (preset === "work_fr") {
      setTargetLang("fr");
      setTitle("Traduction FR — Attestation de Travail");
      setHeaderCountry("RÉPUBLIQUE ALGÉRIENNE DÉMOCRATIQUE ET POPULAIRE");
      setHeaderMinistry(client.employerNameFr);
      setHeaderSubtitle(client.employerDepartmentFr);
      setReferenceLine("N° : 2026/20");
      setDocumentTitle("ATTESTATION DE TRAVAIL");
      setBodyParagraphs([
        `Je soussigné, Directeur de l'établissement (${client.affectation}), atteste par la présente que :`,
        `Monsieur : ${client.lastName} ${client.firstName}`,
        `Né le : ${formatIsoToFrenchDate(client.birthDate)} à ${client.birthPlace} (${client.birthWilaya})`,
        `Grade et lieu d'affectation : ${client.jobTitleFr}, ${client.employerDepartmentFr}.`,
        `Date de recrutement : du ${formatIsoToFrenchDate(client.hireDate)} jusqu'à ce jour.`,
        `La présente attestation est délivrée à l'intéressé sur sa demande pour servir et valoir ce que de droit.`,
      ]);
      setFooterPlaceDate(`Fait à ${client.birthPlace}, le ${formatIsoToFrenchDate("2026-10-27")}`);
      setTranslatorCertLine("Traduction certifiée conforme à l'original rédigé en langue arabe.");
    } else if (preset === "work_en") {
      setTargetLang("en");
      setTitle("Certified EN Translation — Work Certificate");
      setHeaderCountry("PEOPLE'S DEMOCRATIC REPUBLIC OF ALGERIA");
      setHeaderMinistry("MINISTRY OF JUSTICE");
      setHeaderSubtitle("GENERAL DIRECTORATE OF PRISON ADMINISTRATION AND REINTEGRATION");
      setReferenceLine("Ref No: 2026/20");
      setDocumentTitle("CERTIFICATE OF EMPLOYMENT");
      setBodyParagraphs([
        `The undersigned Director of the Institution (${client.affectation}) hereby certifies that:`,
        `Mr.: ${client.lastName} ${client.firstName}`,
        `Date and Place of Birth: ${formatIsoToFrenchDate(client.birthDate)} in ${client.birthPlace} (${client.birthWilaya})`,
        `Rank & Workplace: ${client.jobTitleFr}, ${client.employerDepartmentFr}.`,
        `Date of Entry into Service: From ${formatIsoToFrenchDate(client.hireDate)} to the present date.`,
        `This certificate is issued upon the employee's request for all legal purposes.`,
      ]);
      setFooterPlaceDate(`Issued in ${client.birthPlace}, on ${formatIsoToFrenchDate("2026-10-27")}`);
      setTranslatorCertLine("Certified true and accurate translation from the original Arabic document.");
    } else if (preset === "leave_fr") {
      setTargetLang("fr");
      setTitle("Traduction FR — Titre de Congé Annuel");
      setHeaderCountry("RÉPUBLIQUE ALGÉRIENNE DÉMOCRATIQUE ET POPULAIRE");
      setHeaderMinistry(client.employerNameFr);
      setHeaderSubtitle(client.employerDepartmentFr);
      setReferenceLine("Décision N° : 2026/184");
      setDocumentTitle("DÉCISION DE CONGÉ ANNUEL");
      setBodyParagraphs([
        "Vu l'ordonnance n° 06-03 du 15 juillet 2006 portant statut général de la fonction publique ;",
        "Vu la demande de congé annuel présentée par l'intéressé ;",
        `Article 1er : Un congé annuel d'une durée de (${leaveDays}) jours est accordé à Monsieur ${client.lastName} ${client.firstName}, ${client.jobTitleFr} (Matricule : ${client.matricule}), à compter du 15/12/2026 jusqu'au 29/12/2026 inclus.`,
        "Pour en jouir à l'intérieur et à l'extérieur du territoire national.",
      ]);
      setFooterPlaceDate(`Fait à ${client.birthPlace}, le ${formatIsoToFrenchDate("2026-11-29")}`);
      setTranslatorCertLine("Traduction certifiée conforme à l'original rédigé en langue arabe.");
    } else if (preset === "birth_en") {
      setTargetLang("en");
      setTitle("Certified EN Translation — Birth Certificate (E.C.7)");
      setHeaderCountry("PEOPLE'S DEMOCRATIC REPUBLIC OF ALGERIA");
      setHeaderMinistry("MINISTRY OF THE INTERIOR, LOCAL AUTHORITIES AND REGIONAL PLANNING");
      setHeaderSubtitle(
        `PROVINCE OF ${client.wilaya.toUpperCase()} — MUNICIPALITY OF ${client.commune.toUpperCase()}`
      );
      setReferenceLine(`Ref: E.C.7 — Act No: ${client.passportNumber.slice(-3) || "271"}`);
      setDocumentTitle("BIRTH CERTIFICATE");
      setBodyParagraphs([
        `On ${formatIsoToFrenchDate(client.birthDate)} at ${client.birthTime || "08:00"}, was born in ${client.birthPlace} (Province of ${client.birthWilaya}):`,
        `Last Name & First Name: ${client.lastName} ${client.firstName} (Sex: ${client.sex === "M" ? "Male" : "Female"})`,
        `Son / Daughter of: ${client.fatherName}`,
        `And of: ${client.motherName}`,
        `Certified true and accurate extract from the Civil Status Registers of the Municipality of ${client.commune}.`,
      ]);
      setFooterPlaceDate(`Issued in ${client.commune}, on ${formatIsoToFrenchDate("2026-10-28")}`);
      setTranslatorCertLine(
        "Certified true and accurate translation from the original document — Master YASSAD Rabeh, Sworn Translator."
      );
    } else if (preset === "family_en") {
      setTargetLang("en");
      setTitle("Certified EN Translation — Family Civil Status Certificate (E.C.3)");
      setHeaderCountry("PEOPLE'S DEMOCRATIC REPUBLIC OF ALGERIA");
      setHeaderMinistry("MINISTRY OF THE INTERIOR, LOCAL AUTHORITIES AND REGIONAL PLANNING");
      setHeaderSubtitle(
        `PROVINCE OF ${client.wilaya.toUpperCase()} — MUNICIPALITY OF ${client.commune.toUpperCase()}`
      );
      setReferenceLine("Ref: E.C.3");
      setDocumentTitle("FAMILY CIVIL STATUS CERTIFICATE");
      const childLines = (client.children || []).map(
        (c, i) =>
          `Child ${i + 1}: ${c.firstName} ${c.lastName} (${c.sex}), born on ${formatIsoToFrenchDate(c.birthDate)} in ${c.birthPlace} (${c.birthWilaya}) — ${c.statusNote}`
      );
      setBodyParagraphs([
        `Head of Household: ${client.lastName} ${client.firstName}, born on ${formatIsoToFrenchDate(client.birthDate)} in ${client.birthPlace} (${client.birthWilaya}), son of ${client.fatherName} and ${client.motherName}.`,
        client.maritalStatus === "married"
          ? `Spouse: ${client.spouseLastName} ${client.spouseFirstName}, born on ${formatIsoToFrenchDate(client.spouseBirthDate)} in ${client.spouseBirthPlace}, daughter of ${client.spouseFatherName} and ${client.spouseMotherName}. Married on ${formatIsoToFrenchDate(client.marriageDate)} in ${client.marriagePlace} (Act No: ${client.marriageActNumber}).`
          : `Marital Status: ${client.maritalStatus}.`,
        ...(childLines.length > 0 ? childLines : ["No children registered."]),
        `The undersigned confirms that the information transcribed above matches the original Civil Status Registry.`,
      ]);
      setFooterPlaceDate(`Done in ${client.commune}, on ${formatIsoToFrenchDate("2026-10-28")}`);
      setTranslatorCertLine(
        "Certified true and accurate translation from the original document — Vu ne varietur."
      );
    } else {
      setTargetLang("en");
      setTitle("Certified EN Translation — Annual Leave Decision");
      setHeaderCountry("PEOPLE'S DEMOCRATIC REPUBLIC OF ALGERIA");
      setHeaderMinistry("MINISTRY OF JUSTICE");
      setHeaderSubtitle("GENERAL DIRECTORATE OF PRISON ADMINISTRATION AND REINTEGRATION");
      setReferenceLine("Decision No: 2026/184");
      setDocumentTitle("ANNUAL LEAVE AUTHORIZATION");
      setBodyParagraphs([
        "Pursuant to Ordinance No. 06-03 of July 15, 2006 governing Civil Service regulations;",
        `Article 1: Annual paid leave for a duration of (${leaveDays}) days is granted to Mr. ${client.lastName} ${client.firstName}, ${client.jobTitleFr} (ID: ${client.matricule}), from 15/12/2026 to 29/12/2026 inclusive.`,
        "Authorized for travel inside and outside the national territory.",
      ]);
      setFooterPlaceDate(`Issued in ${client.birthPlace}, on ${formatIsoToFrenchDate("2026-11-29")}`);
      setTranslatorCertLine("Certified true and accurate translation from the original Arabic document.");
    }
  };

  const runGeminiTranslate = async () => {
    if (!sourceImageUrl && !sourceText) {
      alert("Upload a source document image/PDF first.");
      return;
    }
    setBusyMsg(`Translating into ${targetLang === "fr" ? "French" : "English"}...`);
    try {
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "translate",
          imageBase64: sourceImageUrl || undefined,
          mimeType: "image/png",
          targetLang: targetLang === "fr" ? "French" : "English",
          promptContext: sourceText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Translation failed");
      const r = data.result;
      if (r.headerCountry) setHeaderCountry(r.headerCountry);
      if (r.headerMinistry) setHeaderMinistry(r.headerMinistry);
      if (r.headerSubtitle) setHeaderSubtitle(r.headerSubtitle);
      if (r.referenceLine) setReferenceLine(r.referenceLine);
      if (r.documentTitle) setDocumentTitle(r.documentTitle);
      if (Array.isArray(r.bodyParagraphs)) setBodyParagraphs(r.bodyParagraphs);
      if (r.footerPlaceDate) setFooterPlaceDate(r.footerPlaceDate);
      if (r.translatorCertificationLine) setTranslatorCertLine(r.translatorCertificationLine);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Translation error");
    } finally {
      setBusyMsg("");
    }
  };

  const captureTranslatorStamp = async () => {
    if (!stampCaptureSheetUrl || !stampCropBox) return;
    const xPct = Math.min(stampCropBox.x0, stampCropBox.x1);
    const yPct = Math.min(stampCropBox.y0, stampCropBox.y1);
    const wPct = Math.abs(stampCropBox.x1 - stampCropBox.x0);
    const hPct = Math.abs(stampCropBox.y1 - stampCropBox.y0);
    if (wPct < 2 || hPct < 2) return;

    const cropped = await cropStampExactPixels(
      stampCaptureSheetUrl,
      { xPct, yPct, wPct, hPct },
      { transparentPaperBg: true, paperThreshold: 224 }
    );

    const stampObj: SavedStamp = {
      id: `stamp-tr-${Date.now()}`,
      name: newStampName.trim() || "Translator Stamp",
      category: "translator",
      imageDataUrl: cropped.dataUrl,
      aspectRatio: cropped.aspectRatio,
      defaultWidthPct: 22,
      createdAt: new Date().toISOString(),
    };
    await onSaveStamp(stampObj);
    setStampCaptureSheetUrl("");
    setStampCropBox(null);
    setSavedMsg(`Saved stamp`);
    setTimeout(() => setSavedMsg(""), 3000);
  };

  const insertStampOntoSheet = (stamp: SavedStamp) => {
    const placed: PlacedStamp = {
      id: `pl-${Date.now()}`,
      stampId: stamp.id,
      name: stamp.name,
      imageDataUrl: stamp.imageDataUrl,
      xPct: 14 + ((placedStamps.length * 18) % 55),
      yPct: 73,
      wPct: stamp.defaultWidthPct || 20,
      rotationDeg: 0,
      opacity: 1,
    };
    setPlacedStamps((prev) => [...prev, placed]);
    setSelectedStampId(placed.id);
    setShowStamps(true);
  };

  const handleSaveTranslationDoc = async () => {
    await onSaveTranslation({
      id: docId,
      title,
      sourceLang: "ar",
      targetLang,
      sourceFileName,
      sourceImageDataUrl: sourceImageUrl,
      sourceExtractedText: sourceText,
      headerCountry,
      headerMinistry,
      headerSubtitle,
      referenceLine,
      documentTitle,
      bodyParagraphs,
      footerPlaceDate,
      translatorCertificationLine: translatorCertLine,
      placedStamps,
      updatedAt: new Date().toISOString(),
    });
    setSavedMsg("Translation saved");
    setTimeout(() => setSavedMsg(""), 2500);
  };

  const handleExportTranslationPdf = async () => {
    const pdfDoc = await PDFDocument.create();
    const serif = await pdfDoc.embedFont(StandardFonts.TimesRoman);
    const serifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
    const serifItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);

    const W = 595.28;
    const H = 841.89;
    const page = pdfDoc.addPage([W, H]);
    const black = rgb(0.08, 0.08, 0.09);

    const drawCentered = (txt: string, y: number, size: number, font = serif) => {
      if (!txt.trim()) return;
      const clean = txt.replace(/[^\x00-\xFF]/g, "");
      const w = font.widthOfTextAtSize(clean, size);
      page.drawText(clean, { x: Math.max(40, (W - w) / 2), y, size, font, color: black });
    };

    drawCentered(headerCountry.toUpperCase(), H - 56, 11, serifBold);
    drawCentered(headerMinistry.toUpperCase(), H - 72, 10.5, serifBold);
    drawCentered(headerSubtitle.toUpperCase(), H - 87, 9.5, serif);

    page.drawText(referenceLine.replace(/[^\x00-\xFF]/g, ""), {
      x: 48,
      y: H - 122,
      size: 10,
      font: serifBold,
      color: black,
    });

    drawCentered(documentTitle.toUpperCase(), H - 156, 15, serifBold);
    const titleW = serifBold.widthOfTextAtSize(
      documentTitle.toUpperCase().replace(/[^\x00-\xFF]/g, ""),
      15
    );
    page.drawLine({
      start: { x: (W - titleW) / 2, y: H - 160 },
      end: { x: (W + titleW) / 2, y: H - 160 },
      thickness: 1.2,
      color: black,
    });

    let curY = H - 200;
    const maxW = W - 96;
    for (const para of bodyParagraphs) {
      const words = para.replace(/[^\x00-\xFF]/g, "").split(/\s+/);
      let line = "";
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (serif.widthOfTextAtSize(test, 11) > maxW) {
          page.drawText(line, { x: 48, y: curY, size: 11, font: serif, color: black });
          curY -= 17;
          line = word;
        } else {
          line = test;
        }
      }
      if (line) {
        page.drawText(line, { x: 48, y: curY, size: 11, font: serif, color: black });
        curY -= 24;
      }
    }

    const fClean = footerPlaceDate.replace(/[^\x00-\xFF]/g, "");
    const fW = serifBold.widthOfTextAtSize(fClean, 11);
    page.drawText(fClean, {
      x: W - 48 - fW,
      y: curY - 14,
      size: 11,
      font: serifBold,
      color: black,
    });

    page.drawLine({
      start: { x: 48, y: 74 },
      end: { x: W - 48, y: 74 },
      thickness: 0.5,
      color: rgb(0.75, 0.77, 0.8),
    });
    page.drawText(translatorCertLine.replace(/[^\x00-\xFF]/g, ""), {
      x: 48,
      y: 58,
      size: 9,
      font: serifItalic,
      color: rgb(0.35, 0.37, 0.4),
    });

    if (showStamps) {
      for (const st of placedStamps) {
        try {
          const res = await fetch(st.imageDataUrl);
          const bytes = new Uint8Array(await res.arrayBuffer());
          const isJpg =
            st.imageDataUrl.startsWith("data:image/jpeg") ||
            st.imageDataUrl.toLowerCase().endsWith(".jpg") ||
            st.imageDataUrl.toLowerCase().endsWith(".jpeg");
          const img = isJpg ? await pdfDoc.embedJpg(bytes) : await pdfDoc.embedPng(bytes);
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
    a.download = `${title.replace(/[^\w\-]+/g, "_")}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  return (
    <div className="space-y-4">
      {/* Unified Action & Stamps Strip */}
      <div className="bg-white rounded-lg border border-stone-200 overflow-hidden print:hidden">
        <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-sm font-semibold text-zinc-900">
              Certified Translation Desk
            </h1>
            {savedMsg && (
              <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> {savedMsg}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-stone-200 bg-white hover:bg-stone-50 text-xs font-medium text-zinc-700 cursor-pointer">
              <Scissors className="w-3.5 h-3.5 text-zinc-500" />
              <span>Crop Stamp</span>
              <input
                type="file"
                accept=".pdf,image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadStampSource(f);
                }}
              />
            </label>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs font-medium text-zinc-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showStamps}
                onChange={(e) => setShowStamps(e.target.checked)}
                className="accent-zinc-900"
              />
              <span>Display Stamps</span>
            </label>

            <button
              onClick={handleSaveTranslationDoc}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-stone-200 bg-white hover:bg-stone-50 text-zinc-900 text-xs font-medium"
            >
              <Save className="w-3.5 h-3.5" /> Save
            </button>

            <button
              onClick={handleExportTranslationPdf}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium"
            >
              <FileDown className="w-3.5 h-3.5" /> Export PDF
            </button>
          </div>
        </div>

        {/* Official Stamp Sets + Vault Tray */}
        <div className="px-4 py-2.5 border-t border-stone-100 bg-stone-50/50 space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[11px] font-medium text-zinc-500 mr-1 flex items-center gap-1">
              <Stamp className="w-3.5 h-3.5" /> Stamp Sets:
            </span>
            {[
              { id: "yassad" as const, label: "Master YASSAD Rabeh (Full Set)" },
              { id: "latreche" as const, label: "Maître LATRECHE + Conforme" },
              { id: "arab_de" as const, label: "Me ARAB Youcef (DE)" },
              { id: "clear" as const, label: "Clear" },
            ].map((setOpt) => (
              <button
                key={setOpt.id}
                onClick={() => applyTranslatorStampSet(setOpt.id)}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition ${
                  activeSet === setOpt.id
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-stone-200 bg-white hover:bg-stone-50 text-zinc-700"
                }`}
              >
                {setOpt.label}
              </button>
            ))}
          </div>

          {stampCaptureSheetUrl && (
            <div className="p-3 rounded-md bg-white border border-stone-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-zinc-700">
                  Drag tightly around the stamp to save with transparent background:
                </span>
                <div className="flex items-center gap-2">
                  <input
                    value={newStampName}
                    onChange={(e) => setNewStampName(e.target.value)}
                    placeholder="Stamp Name"
                    className="px-2 py-1 text-xs border border-stone-200 rounded-md"
                  />
                  <button
                    onClick={captureTranslatorStamp}
                    disabled={!stampCropBox}
                    className="px-2.5 py-1 rounded-md bg-zinc-900 text-white text-xs font-medium disabled:opacity-50"
                  >
                    Save Crop
                  </button>
                  <button
                    onClick={() => {
                      setStampCaptureSheetUrl("");
                      setStampCropBox(null);
                    }}
                    className="px-2.5 py-1 rounded-md border border-stone-200 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
              <div
                ref={cropContainerRef}
                onPointerDown={(e) => {
                  if (!cropContainerRef.current) return;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  const r = cropContainerRef.current.getBoundingClientRect();
                  const x = ((e.clientX - r.left) / r.width) * 100;
                  const y = ((e.clientY - r.top) / r.height) * 100;
                  setStampCropBox({ x0: x, y0: y, x1: x, y1: y });
                }}
                onPointerMove={(e) => {
                  if (!stampCropBox || e.buttons !== 1 || !cropContainerRef.current) return;
                  const r = cropContainerRef.current.getBoundingClientRect();
                  const x = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
                  const y = Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100));
                  setStampCropBox((prev) => (prev ? { ...prev, x1: x, y1: y } : null));
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                }}
                className="relative max-w-lg mx-auto border border-stone-300 rounded overflow-hidden cursor-crosshair select-none touch-none bg-white"
              >
                <img src={stampCaptureSheetUrl} alt="Stamp source" className="w-full h-auto pointer-events-none" />
                {stampCropBox && (
                  <div
                    style={{
                      left: `${Math.min(stampCropBox.x0, stampCropBox.x1)}%`,
                      top: `${Math.min(stampCropBox.y0, stampCropBox.y1)}%`,
                      width: `${Math.abs(stampCropBox.x1 - stampCropBox.x0)}%`,
                      height: `${Math.abs(stampCropBox.y1 - stampCropBox.y0)}%`,
                    }}
                    className="absolute border-2 border-zinc-900 bg-zinc-900/15 pointer-events-none"
                  />
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {stamps.map((s) => (
              <div
                key={s.id}
                className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-md border border-stone-200 bg-white text-[11px]"
              >
                <img
                  src={s.imageDataUrl}
                  alt={s.name}
                  className="w-5 h-5 object-contain rounded border border-stone-100 bg-stone-50"
                />
                <button
                  onClick={() => insertStampOntoSheet(s)}
                  className="font-medium text-zinc-800 hover:text-zinc-950"
                  title="Place stamp on sheet"
                >
                  + {s.name}
                </button>
                <button
                  onClick={() => onDeleteStamp(s.id)}
                  className="text-zinc-300 hover:text-rose-600 ml-0.5"
                  title="Delete stamp"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile Edit / A4 Preview Toggle */}
      <MobileWorkspaceSwitch
        pane={mobilePane}
        onChange={setMobilePane}
        editLabel="Edit Translation"
        previewLabel="A4 Sheet"
        summaryText={showStamps ? `${placedStamps.length} stamps` : "No stamps"}
      />

      {/* Main Split Editor + A4 Sheet */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div
          className={`${
            mobilePane === "edit" ? "block" : "hidden xl:block"
          } xl:col-span-5 space-y-4 print:hidden`}
        >
          <div className="bg-white rounded-lg border border-stone-200 p-4 space-y-3.5 text-xs">
            {translations.length > 0 && (
              <div>
                <label className="text-[11px] font-medium text-zinc-500">Saved Translations</label>
                <select
                  onChange={(e) => {
                    const found = translations.find((t) => t.id === e.target.value);
                    if (found) {
                      setDocId(found.id);
                      setTitle(found.title);
                      setHeaderCountry(found.headerCountry);
                      setHeaderMinistry(found.headerMinistry);
                      setHeaderSubtitle(found.headerSubtitle);
                      setReferenceLine(found.referenceLine);
                      setDocumentTitle(found.documentTitle);
                      setBodyParagraphs(found.bodyParagraphs);
                      setFooterPlaceDate(found.footerPlaceDate);
                      setTranslatorCertLine(found.translatorCertificationLine);
                      setPlacedStamps(found.placedStamps);
                      if (found.sourceImageDataUrl) setSourceImageUrl(found.sourceImageDataUrl);
                    }
                  }}
                  className={`${INPUT_CLS} mt-1`}
                  defaultValue=""
                >
                  <option value="" disabled>
                    Load saved translation...
                  </option>
                  {translations.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-zinc-500">Templates</div>
              <div className="flex flex-wrap gap-1">
                {[
                  { id: "work_fr" as const, label: "Work → FR" },
                  { id: "work_en" as const, label: "Work → EN" },
                  { id: "leave_fr" as const, label: "Leave → FR" },
                  { id: "leave_en" as const, label: "Leave → EN" },
                  { id: "birth_en" as const, label: "Birth E.C.7 → EN" },
                  { id: "family_en" as const, label: "Family E.C.3 → EN" },
                ].map((p) => (
                  <button
                    key={p.id}
                    onClick={() => applyPresetTranslation(p.id)}
                    className="px-2 py-1 text-[11px] rounded border border-stone-200 bg-white hover:bg-stone-50 font-medium text-zinc-700"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 hover:bg-stone-100 text-xs font-medium text-zinc-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-zinc-500" />
                <span>Reference Scan (Separate)</span>
                <input
                  type="file"
                  accept=".pdf,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadSourceDoc(f);
                  }}
                />
              </label>

              {hasGeminiKey && (
                <button
                  onClick={runGeminiTranslate}
                  disabled={!!busyMsg}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Auto-Translate
                </button>
              )}
            </div>

            {busyMsg && (
              <div className="p-2 rounded bg-stone-100 text-zinc-700 text-xs flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> {busyMsg}
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-stone-100">
              <input
                value={headerCountry}
                onChange={(e) => setHeaderCountry(e.target.value)}
                className={`${INPUT_CLS} font-semibold`}
                placeholder="Country Header"
              />
              <input
                value={headerMinistry}
                onChange={(e) => setHeaderMinistry(e.target.value)}
                className={INPUT_CLS}
                placeholder="Ministry / Institution"
              />
              <input
                value={headerSubtitle}
                onChange={(e) => setHeaderSubtitle(e.target.value)}
                className={INPUT_CLS}
                placeholder="Department"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={referenceLine}
                  onChange={(e) => setReferenceLine(e.target.value)}
                  className={INPUT_CLS}
                  placeholder="Reference N°"
                />
                <input
                  value={documentTitle}
                  onChange={(e) => setDocumentTitle(e.target.value)}
                  className={`${INPUT_CLS} font-semibold`}
                  placeholder="Document Title"
                />
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between items-center">
                  <span className="text-[11px] font-medium text-zinc-500">Body Paragraphs</span>
                  <button
                    onClick={() => setBodyParagraphs((p) => [...p, "New translated line..."])}
                    className="text-zinc-700 hover:text-zinc-950 font-medium inline-flex items-center gap-0.5 text-[11px]"
                  >
                    <Plus className="w-3 h-3" /> Add Line
                  </button>
                </div>
                {bodyParagraphs.map((para, idx) => (
                  <div key={idx} className="flex gap-1">
                    <textarea
                      rows={2}
                      value={para}
                      onChange={(e) =>
                        setBodyParagraphs((prev) =>
                          prev.map((x, i) => (i === idx ? e.target.value : x))
                        )
                      }
                      className={`${INPUT_CLS} leading-relaxed`}
                    />
                    <button
                      onClick={() =>
                        setBodyParagraphs((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-zinc-400 hover:text-rose-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <input
                value={footerPlaceDate}
                onChange={(e) => setFooterPlaceDate(e.target.value)}
                className={INPUT_CLS}
                placeholder="Place and Date"
              />
              <input
                value={translatorCertLine}
                onChange={(e) => setTranslatorCertLine(e.target.value)}
                className={INPUT_CLS}
                placeholder="Translator Certification Mention"
              />
            </div>

            {selectedPlacedStamp && (
              <div className="p-2.5 rounded-md bg-stone-50 border border-stone-200 space-y-2 text-xs">
                <div className="flex justify-between font-medium text-zinc-800">
                  <span>Selected: {selectedPlacedStamp.name}</span>
                  <button
                    onClick={() => {
                      setPlacedStamps((p) => p.filter((x) => x.id !== selectedPlacedStamp.id));
                      setSelectedStampId(null);
                    }}
                    className="text-rose-600"
                  >
                    Remove
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[10px] text-zinc-600">
                  <label>
                    Width {selectedPlacedStamp.wPct}%
                    <input
                      type="range"
                      min={8}
                      max={45}
                      value={selectedPlacedStamp.wPct}
                      onChange={(e) =>
                        setPlacedStamps((p) =>
                          p.map((x) =>
                            x.id === selectedPlacedStamp.id
                              ? { ...x, wPct: Number(e.target.value) }
                              : x
                          )
                        )
                      }
                      className="w-full accent-zinc-900"
                    />
                  </label>
                  <label>
                    Rotate {selectedPlacedStamp.rotationDeg}°
                    <input
                      type="range"
                      min={-25}
                      max={25}
                      value={selectedPlacedStamp.rotationDeg}
                      onChange={(e) =>
                        setPlacedStamps((p) =>
                          p.map((x) =>
                            x.id === selectedPlacedStamp.id
                              ? { ...x, rotationDeg: Number(e.target.value) }
                              : x
                          )
                        )
                      }
                      className="w-full accent-zinc-900"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {sourceImageUrl && (
            <div className="bg-white rounded-lg border border-stone-200 p-3">
              <div className="text-[11px] font-medium text-zinc-500 mb-2">
                Source Reference (Separate)
              </div>
              <img
                src={sourceImageUrl}
                alt="Source reference"
                className="w-full h-auto rounded border border-stone-200"
              />
            </div>
          )}
        </div>

        {/* Right: Standalone Certified Translation A4 Sheet */}
        <div
          className={`${
            mobilePane === "preview" ? "block" : "hidden xl:block"
          } xl:col-span-7 pb-8 print:block print:pb-0`}
        >
          <A4SheetWrapper className="p-[16mm] font-serif bg-white border border-stone-200/80 shadow-sm relative flex flex-col justify-between">
            <div
              ref={sheetRef}
              onPointerMove={(e) => {
                if (!stampDragRef.current || !sheetRef.current) return;
                const rect = sheetRef.current.getBoundingClientRect();
                const dx = ((e.clientX - stampDragRef.current.startX) / rect.width) * 100;
                const dy = ((e.clientY - stampDragRef.current.startY) / rect.height) * 100;
                const id = stampDragRef.current.id;
                const nx = Math.max(
                  0,
                  Math.min(88, Number((stampDragRef.current.origX + dx).toFixed(2)))
                );
                const ny = Math.max(
                  0,
                  Math.min(90, Number((stampDragRef.current.origY + dy).toFixed(2)))
                );
                setPlacedStamps((prev) =>
                  prev.map((s) => (s.id === id ? { ...s, xPct: nx, yPct: ny } : s))
                );
              }}
              onPointerUp={() => {
                stampDragRef.current = null;
              }}
              onPointerCancel={() => {
                stampDragRef.current = null;
              }}
              className="relative flex-1 flex flex-col justify-between min-h-[264mm]"
            >
              <div className="space-y-6">
                <div className="text-center space-y-1 uppercase">
                  <div className="text-[13px] font-bold tracking-wide">{headerCountry}</div>
                  <div className="text-[12.5px] font-bold">{headerMinistry}</div>
                  <div className="text-[11.5px]">{headerSubtitle}</div>
                </div>

                <div className="text-[12px] font-semibold">{referenceLine}</div>

                <div className="text-center py-3">
                  <span className="text-[19px] font-bold tracking-wider border-b-2 border-neutral-900 pb-1 uppercase">
                    {documentTitle}
                  </span>
                </div>

                <div className="text-[13.5px] leading-[1.9] space-y-3 text-justify">
                  {bodyParagraphs.map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </div>

                <div className="text-right pt-4 text-[13px] font-semibold">
                  {footerPlaceDate}
                </div>
              </div>

              <div className="border-t border-neutral-300 pt-3 mt-16 text-[10.5px] text-neutral-700 italic">
                {translatorCertLine}
              </div>

              {showStamps &&
                placedStamps.map((s) => (
                  <div
                    key={s.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedStampId(s.id);
                      stampDragRef.current = {
                        id: s.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: s.xPct,
                        origY: s.yPct,
                      };
                    }}
                    style={{
                      left: `${s.xPct}%`,
                      top: `${s.yPct}%`,
                      width: `${s.wPct}%`,
                      transform: `rotate(${s.rotationDeg}deg)`,
                    }}
                    className={`absolute cursor-move select-none touch-none z-20 ${
                      s.id === selectedStampId
                        ? "ring-1 ring-zinc-900 rounded print:ring-0"
                        : "hover:ring-1 hover:ring-zinc-400 rounded"
                    }`}
                  >
                    <img
                      src={s.imageDataUrl}
                      alt={s.name}
                      className="w-full h-auto pointer-events-none"
                    />
                  </div>
                ))}
            </div>
          </A4SheetWrapper>
        </div>
      </div>
    </div>
  );
}
