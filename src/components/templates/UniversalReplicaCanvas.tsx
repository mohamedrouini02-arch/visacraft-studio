"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Upload,
  Wand2,
  Plus,
  Calculator,
  Trash2,
  Save,
  Sparkles,
  Eye,
  FileText,
  Loader2,
  ArrowRight,
  Type,
  Stamp,
  Scissors,
  Check,
  FileDown,
} from "lucide-react";
import type {
  PlacedStamp,
  ReplicaElement,
  ReplicaTemplate,
  SavedStamp,
  TemplateKind,
} from "@/lib/types";
import {
  extractReplicaElementsWithLocalOcr,
  readImageFileAsDataUrl,
  renderPdfToPages,
  type RenderedPdfPage,
} from "@/lib/replication/pdfProcessor";
import {
  buildUntouchedStampOverlay,
  cropStampExactPixels,
} from "@/lib/replication/pixelEngine";
import { exportCleanVectorReplicaPdf } from "@/lib/replication/exporter";
import { evaluateReplicaFormula } from "@/lib/replication/formulaEvaluator";
import { classifyExtractedDocument } from "@/lib/analyzer/auditEngine";
import { A4SheetWrapper } from "./A4SheetWrapper";

interface Props {
  initialTemplate?: ReplicaTemplate;
  savedStamps: SavedStamp[];
  hasGeminiKey: boolean;
  onSaveTemplate: (template: ReplicaTemplate) => Promise<void>;
  onSaveStamp: (stamp: SavedStamp) => Promise<void>;
  onSwitchToStructuredKind?: (kind: TemplateKind) => void;
}

type CanvasToolMode = "select" | "capture_stamp" | "add_text" | "add_formula";

export function UniversalReplicaCanvas({
  initialTemplate,
  savedStamps,
  hasGeminiKey,
  onSaveTemplate,
  onSaveStamp,
  onSwitchToStructuredKind,
}: Props) {
  const [title, setTitle] = useState(initialTemplate?.title || "Clean Editable Template");
  const [pages, setPages] = useState<RenderedPdfPage[]>([]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [refImage, setRefImage] = useState<string>(initialTemplate?.backgroundImageDataUrl ?? "");
  const [refSize, setRefSize] = useState<{ w: number; h: number }>({ w: 1240, h: 1754 });
  // Pure white new document by default (0% trace); user can raise trace opacity only while aligning!
  const [traceOpacity, setTraceOpacity] = useState<number>(0);
  const [extractedStampLayer, setExtractedStampLayer] = useState<string>(
    initialTemplate?.stampOverlayDataUrl ?? ""
  );
  const [showExtractedStamps, setShowExtractedStamps] = useState<boolean>(true);
  const [placedStamps, setPlacedStamps] = useState<PlacedStamp[]>(
    initialTemplate?.placedStamps ?? []
  );
  const [elements, setElements] = useState<ReplicaElement[]>(initialTemplate?.elements ?? []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [toolMode, setToolMode] = useState<CanvasToolMode>("select");
  const [ocrLang, setOcrLang] = useState<string>("fra+eng");
  const [granularity, setGranularity] = useState<"line" | "word">("line");
  const [busyMsg, setBusyMsg] = useState<string>("");
  const [savedNotice, setSavedNotice] = useState<string>("");
  const [detectedStructuredKind, setDetectedStructuredKind] = useState<{
    kind: TemplateKind;
    label: string;
  } | null>(null);

  const [drawBox, setDrawBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{
    kind: "element" | "stamp";
    id: string;
    startX: number;
    startY: number;
    origXPct: number;
    origYPct: number;
  } | null>(null);

  const selectedEl = useMemo(
    () => elements.find((e) => e.id === selectedId) ?? null,
    [elements, selectedId]
  );

  const detectStructuredMatch = (text: string) => {
    const cls = classifyExtractedDocument("uploaded", 1, text);
    const t = cls.detectedType.toLowerCase();
    if (t.includes("bulletin")) return { kind: "bulletin_paie" as TemplateKind, label: cls.detectedType };
    if (t.includes("prime")) return { kind: "prime_rendement" as TemplateKind, label: cls.detectedType };
    if (t.includes("ccp")) return { kind: "releve_ccp" as TemplateKind, label: cls.detectedType };
    if (t.includes("solde")) return { kind: "attestation_solde" as TemplateKind, label: cls.detectedType };
    if (t.includes("naissance")) return { kind: "acte_naissance" as TemplateKind, label: cls.detectedType };
    if (t.includes("mariage")) return { kind: "acte_mariage" as TemplateKind, label: cls.detectedType };
    if (t.includes("familiale")) return { kind: "fiche_familiale" as TemplateKind, label: cls.detectedType };
    if (t.includes("travail")) return { kind: "attestation_travail" as TemplateKind, label: cls.detectedType };
    if (t.includes("congé")) return { kind: "titre_conge" as TemplateKind, label: cls.detectedType };
    return null;
  };

  const applyPageToCleanCanvas = async (p: RenderedPdfPage, docTitle: string) => {
    setRefImage(p.dataUrl);
    setRefSize({ w: p.width, h: p.height });
    setTitle(docTitle);
    setSelectedId(null);

    // Automatically isolate colored stamps cleanly onto white paper
    try {
      const stampsOnly = await buildUntouchedStampOverlay(p.dataUrl, {
        preserveColoredStamps: true,
      });
      setExtractedStampLayer(stampsOnly);
    } catch {
      setExtractedStampLayer("");
    }

    if (p.vectorElements && p.vectorElements.length >= 6) {
      // Digital PDF! Populate clean crisp editable elements immediately!
      setElements(p.vectorElements);
      setTraceOpacity(0);
    } else {
      setElements([]);
      setTraceOpacity(0.18); // Show faint trace so user sees page until clicking OCR
    }

    setDetectedStructuredKind(p.nativeText ? detectStructuredMatch(p.nativeText) : null);
  };

  const handleFileUpload = async (file: File) => {
    setBusyMsg("Extracting clean editable layout...");
    try {
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        const rendered = await renderPdfToPages(file, {
          maxPages: 30,
          scale: 2.0,
          onProgress: (p, tot) => setBusyMsg(`Processing PDF page ${p} of ${tot}...`),
        });
        setPages(rendered);
        if (rendered.length > 0) {
          setActivePageIndex(0);
          await applyPageToCleanCanvas(rendered[0], `${file.name.replace(/\.pdf$/i, "")} (Clean Template)`);
        }
      } else {
        const img = await readImageFileAsDataUrl(file);
        const pageObj: RenderedPdfPage = {
          pageNumber: 1,
          width: img.width,
          height: img.height,
          dataUrl: img.dataUrl,
          nativeText: "",
          vectorElements: [],
        };
        setPages([pageObj]);
        setActivePageIndex(0);
        await applyPageToCleanCanvas(pageObj, `${file.name} (Clean Template)`);
      }
    } finally {
      setBusyMsg("");
    }
  };

  const loadSamplePdf = async (which: "nouri" | "radhwane", pageOneBased = 1) => {
    setBusyMsg(`Loading ${which === "nouri" ? "Relevé CCP Nouri.pdf" : "Radhwane Damous.PDF"}...`);
    try {
      const url = which === "nouri" ? "/api/sample-pdf?file=nouri" : "/api/sample-pdf";
      const res = await fetch(url);
      if (!res.ok) throw new Error("Sample PDF unavailable");
      const blob = await res.blob();
      const rendered = await renderPdfToPages(blob, {
        maxPages: which === "nouri" ? 2 : 27,
        scale: 2.0,
        onProgress: (p, tot) => setBusyMsg(`Extracting page ${p}/${tot}...`),
      });
      setPages(rendered);
      const idx = Math.min(rendered.length - 1, Math.max(0, pageOneBased - 1));
      setActivePageIndex(idx);
      await applyPageToCleanCanvas(
        rendered[idx],
        which === "nouri" ? `Relevé CCP Nouri (p.${idx + 1})` : `Radhwane Damous (p.${idx + 1})`
      );
    } finally {
      setBusyMsg("");
    }
  };

  const selectPage = async (idx: number) => {
    const p = pages[idx];
    if (!p) return;
    setActivePageIndex(idx);
    await applyPageToCleanCanvas(p, `Clean Template (Page ${p.pageNumber})`);
  };

  const runCleanOcrExtract = async () => {
    if (!refImage) return;
    setBusyMsg(`Converting document into crisp editable text blocks (${ocrLang})...`);
    try {
      const { text, elements: extracted } = await extractReplicaElementsWithLocalOcr(
        refImage,
        refSize.w,
        refSize.h,
        ocrLang,
        granularity
      );
      setElements(extracted);
      setTraceOpacity(0); // Switch straight to pure clean white document!
      if (extracted.length > 0) setSelectedId(extracted[0].id);
      setDetectedStructuredKind(detectStructuredMatch(text));
    } catch (err) {
      alert(`OCR error: ${err instanceof Error ? err.message : "Failed"}`);
    } finally {
      setBusyMsg("");
    }
  };

  const runGeminiCleanClone = async () => {
    if (!refImage) return;
    setBusyMsg("AI Vision building clean vector document blocks...");
    try {
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "replicate",
          imageBase64: refImage,
          mimeType: "image/png",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gemini failed");
      const parsed = data.result;
      if (Array.isArray(parsed.elements)) {
        setElements(
          parsed.elements.map((el: ReplicaElement) => ({
            ...el,
            bgMask: true,
            bgMaskColor: "#ffffff",
            color: "#000000",
          }))
        );
        setTraceOpacity(0);
      }
      if (parsed.title) setTitle(parsed.title);
    } catch (err) {
      alert(err instanceof Error ? err.message : "AI error");
    } finally {
      setBusyMsg("");
    }
  };

  const addElementAt = (type: "text" | "formula", xPct = 12, yPct = 15) => {
    const idx = elements.length + 1;
    const newEl: ReplicaElement = {
      id: `el-${Date.now()}`,
      type,
      name: type === "formula" ? `calc_${idx}` : `field_${idx}`,
      xPct: Number(xPct.toFixed(2)),
      yPct: Number(yPct.toFixed(2)),
      wPct: 26,
      hPct: 3,
      text: type === "formula" ? "0.00" : "Type text here...",
      formula: type === "formula" ? "=SUM(field_1, field_2)" : undefined,
      fontSizePt: 10,
      fontFamily: type === "formula" ? "mono" : "sans",
      fontWeight: type === "formula" ? "bold" : "normal",
      color: "#000000",
      align: type === "formula" ? "right" : "left",
      dir: "ltr",
      bgMask: true,
      bgMaskColor: "#ffffff",
    };
    setElements((prev) => [...prev, newEl]);
    setSelectedId(newEl.id);
    setToolMode("select");
  };

  const updateEl = (id: string, patch: Partial<ReplicaElement>) => {
    setElements((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    setElements((prev) => prev.filter((e) => e.id !== selectedId));
    setSelectedId(null);
  };

  const getPctFromClient = (clientX: number, clientY: number) => {
    if (!canvasRef.current) return { xPct: 0, yPct: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      xPct: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
      yPct: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    if (toolMode === "capture_stamp") {
      if (traceOpacity === 0 && refImage) setTraceOpacity(0.4);
      const pt = getPctFromClient(e.clientX, e.clientY);
      setDrawBox({ x0: pt.xPct, y0: pt.yPct, x1: pt.xPct, y1: pt.yPct });
      return;
    }
    if (toolMode === "add_text" || toolMode === "add_formula") {
      const pt = getPctFromClient(e.clientX, e.clientY);
      addElementAt(toolMode === "add_formula" ? "formula" : "text", pt.xPct, pt.yPct);
      return;
    }
    setSelectedId(null);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (drawBox) {
      const pt = getPctFromClient(e.clientX, e.clientY);
      setDrawBox((prev) => (prev ? { ...prev, x1: pt.xPct, y1: pt.yPct } : null));
      return;
    }
    if (!dragState.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const dxPct = ((e.clientX - dragState.current.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - dragState.current.startY) / rect.height) * 100;
    const nextX = Math.max(0, Math.min(96, Number((dragState.current.origXPct + dxPct).toFixed(2))));
    const nextY = Math.max(0, Math.min(97, Number((dragState.current.origYPct + dyPct).toFixed(2))));
    const targetId = dragState.current.id;

    if (dragState.current.kind === "element") {
      setElements((prev) =>
        prev.map((item) => (item.id === targetId ? { ...item, xPct: nextX, yPct: nextY } : item))
      );
    } else {
      setPlacedStamps((prev) =>
        prev.map((s) => (s.id === targetId ? { ...s, xPct: nextX, yPct: nextY } : s))
      );
    }
  };

  const handleCanvasPointerUp = async () => {
    dragState.current = null;
    if (!drawBox) return;
    const xPct = Math.min(drawBox.x0, drawBox.x1);
    const yPct = Math.min(drawBox.y0, drawBox.y1);
    const wPct = Math.abs(drawBox.x1 - drawBox.x0);
    const hPct = Math.abs(drawBox.y1 - drawBox.y0);
    setDrawBox(null);

    if (wPct < 1.5 || hPct < 1.5 || !refImage) return;

    const name = window.prompt("Name this exact stamp/logo (e.g. 'Algérie Poste Stamp' or 'Translator Stamp'):");
    if (name && name.trim()) {
      const cropped = await cropStampExactPixels(
        refImage,
        { xPct, yPct, wPct, hPct },
        { transparentPaperBg: true }
      );
      const stampObj: SavedStamp = {
        id: `stamp-${Date.now()}`,
        name: name.trim(),
        category: "official",
        imageDataUrl: cropped.dataUrl,
        aspectRatio: cropped.aspectRatio,
        defaultWidthPct: Math.min(28, Math.max(10, Math.round(wPct))),
        createdAt: new Date().toISOString(),
      };
      await onSaveStamp(stampObj);
      setPlacedStamps((prev) => [
        ...prev,
        {
          id: `pl-${Date.now()}`,
          stampId: stampObj.id,
          name: stampObj.name,
          imageDataUrl: stampObj.imageDataUrl,
          xPct,
          yPct,
          wPct,
          rotationDeg: 0,
          opacity: 1,
        },
      ]);
      setTraceOpacity(0);
      setSavedNotice(`Saved untouched stamp "${name.trim()}"!`);
      setTimeout(() => setSavedNotice(""), 3000);
    }
    setToolMode("select");
  };

  const placeSavedStamp = (stamp: SavedStamp) => {
    setPlacedStamps((prev) => [
      ...prev,
      {
        id: `placed-${Date.now()}`,
        stampId: stamp.id,
        name: stamp.name,
        imageDataUrl: stamp.imageDataUrl,
        xPct: 68,
        yPct: 72,
        wPct: stamp.defaultWidthPct || 16,
        rotationDeg: 0,
        opacity: 1,
      },
    ]);
  };

  const handleSave = async () => {
    await onSaveTemplate({
      id: initialTemplate?.id ?? `tpl-replica-${Date.now()}`,
      title,
      category: "custom_replica",
      kind: "replica_canvas",
      updatedAt: new Date().toISOString(),
      backgroundImageDataUrl: refImage,
      stampOverlayDataUrl: extractedStampLayer,
      backgroundOpacity: traceOpacity,
      placedStamps,
      elements,
    });
    setSavedNotice("Clean template saved!");
    setTimeout(() => setSavedNotice(""), 3000);
  };

  return (
    <div className="space-y-4">
      {/* Top Upload & Build Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer shadow-sm">
            <Upload className="w-4 h-4" />
            <span>Upload Document (PDF / Image)</span>
            <input
              type="file"
              accept=".pdf,image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFileUpload(f);
              }}
            />
          </label>

          <button
            onClick={() => loadSamplePdf("nouri", 1)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold"
          >
            <FileText className="w-4 h-4" />
            <span>Load Ref: Relevé CCP Nouri</span>
          </button>

          <button
            onClick={() => loadSamplePdf("radhwane", 15)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium"
          >
            <FileText className="w-4 h-4 text-slate-600" />
            <span>Sample: Work Cert / Leave</span>
          </button>

          {refImage && (
            <>
              <select
                value={ocrLang}
                onChange={(e) => setOcrLang(e.target.value)}
                className="px-2 py-2 text-xs border border-slate-200 rounded-xl bg-white"
              >
                <option value="fra+eng">OCR: FR + EN</option>
                <option value="ara">OCR: Arabic</option>
                <option value="ara+fra+eng">OCR: AR + FR + EN</option>
              </select>

              <select
                value={granularity}
                onChange={(e) => setGranularity(e.target.value as "line" | "word")}
                className="px-2 py-2 text-xs border border-slate-200 rounded-xl bg-white"
              >
                <option value="line">Clean Lines</option>
                <option value="word">Word Blocks</option>
              </select>

              <button
                onClick={runCleanOcrExtract}
                disabled={!!busyMsg}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-medium disabled:opacity-50"
              >
                <Wand2 className="w-4 h-4" />
                <span>Extract Clean Template (OCR)</span>
              </button>

              {hasGeminiKey && (
                <button
                  onClick={runGeminiCleanClone}
                  disabled={!!busyMsg}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs sm:text-sm font-medium disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>AI Clean Clone</span>
                </button>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {savedNotice && (
            <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> {savedNotice}
            </span>
          )}
          <button
            onClick={() =>
              exportCleanVectorReplicaPdf({
                elements,
                placedStamps,
                filename: `${title.replace(/[^\w\-]+/g, "_")}.pdf`,
              })
            }
            disabled={elements.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40"
          >
            <FileDown className="w-3.5 h-3.5" /> Export Clean PDF
          </button>
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold"
          >
            <Save className="w-4 h-4" />
            <span>Save</span>
          </button>
        </div>
      </div>

      {/* Tool Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-slate-500 px-1.5">Tools:</span>
          {[
            { id: "select", label: "Click & Edit Inline", icon: Type },
            { id: "add_text", label: "Add Text Field", icon: Plus },
            { id: "add_formula", label: "Add Formula Field", icon: Calculator },
            { id: "capture_stamp", label: "Crop Stamp from Ref", icon: Scissors },
          ].map((t) => {
            const Icon = t.icon;
            const active = toolMode === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setToolMode(t.id as CanvasToolMode);
                  if (t.id === "capture_stamp" && traceOpacity === 0 && refImage) setTraceOpacity(0.45);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  active
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-xs">
          {extractedStampLayer && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={showExtractedStamps}
                onChange={(e) => setShowExtractedStamps(e.target.checked)}
              />
              <span>Keep Extracted Colored Stamps on White Paper</span>
            </label>
          )}
          <span className="text-slate-500">
            Blocks: <strong>{elements.length}</strong> (100% visible crisp black text on pure white paper)
          </span>
        </div>
      </div>

      {busyMsg && (
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-sm flex items-center gap-2 print:hidden">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{busyMsg}</span>
        </div>
      )}

      {detectedStructuredKind && onSwitchToStructuredKind && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="text-xs sm:text-sm text-emerald-950">
            <strong>Matched Auto-Calculating Template:</strong> {detectedStructuredKind.label}. Open the dedicated auto-calculating template for automatic formulas &amp; running balances!
          </div>
          <button
            onClick={() => onSwitchToStructuredKind(detectedStructuredKind.kind)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
          >
            <span>Open Dedicated Clean Template</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {pages.length > 1 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center gap-2 overflow-x-auto print:hidden">
          <span className="text-xs font-semibold text-slate-500 px-2 shrink-0">
            Pages ({pages.length}):
          </span>
          {pages.map((p, idx) => (
            <button
              key={p.pageNumber}
              onClick={() => selectPage(idx)}
              className={`shrink-0 rounded-lg border p-1 transition ${
                idx === activePageIndex
                  ? "border-blue-600 ring-2 ring-blue-200 bg-blue-50"
                  : "border-slate-200 hover:border-slate-400"
              }`}
            >
              <img src={p.dataUrl} alt={`Page ${p.pageNumber}`} className="h-14 w-10 object-cover rounded" />
              <div className="text-[10px] font-medium text-center mt-0.5 text-slate-700">p.{p.pageNumber}</div>
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Inspector */}
        <div className="xl:col-span-4 space-y-4 print:hidden">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
            <div>
              <label className="text-[11px] font-medium text-slate-500">Template Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg font-medium"
              />
            </div>

            {refImage && (
              <div className="space-y-1.5 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" /> Reference Alignment Trace
                  </span>
                  <span className="font-mono text-slate-500">{Math.round(traceOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.05}
                  value={traceOpacity}
                  onChange={(e) => setTraceOpacity(Number(e.target.value))}
                  className="w-full"
                />
                <p className="text-[10px] text-slate-500">
                  Keep at <strong>0%</strong> for a brand-new pure white document. Slide up temporarily only to check alignment or crop a stamp.
                </p>
              </div>
            )}

            {savedStamps.length > 0 && (
              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Stamp className="w-3.5 h-3.5 text-blue-600" /> Stamp Vault (Click to Place)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {savedStamps.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => placeSavedStamp(s)}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 text-xs"
                    >
                      <img src={s.imageDataUrl} alt={s.name} className="w-5 h-5 object-contain" />
                      <span>{s.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedEl ? (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">Selected Field ({selectedEl.type})</span>
                  <button
                    onClick={deleteSelected}
                    className="text-rose-600 hover:text-rose-700 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>

                <div>
                  <label className="text-[10px] text-slate-500">Field Name (for formulas)</label>
                  <input
                    value={selectedEl.name}
                    onChange={(e) => updateEl(selectedEl.id, { name: e.target.value.replace(/\s+/g, "_") })}
                    className="w-full px-2 py-1 bg-white border border-slate-200 rounded font-mono"
                  />
                </div>

                {selectedEl.type === "formula" ? (
                  <div>
                    <label className="text-[10px] text-blue-700 font-semibold">
                      Formula (e.g. =SUM(field_1, field_2))
                    </label>
                    <input
                      value={selectedEl.formula ?? "="}
                      onChange={(e) => updateEl(selectedEl.id, { formula: e.target.value })}
                      className="w-full px-2 py-1 bg-white border border-blue-300 rounded font-mono"
                    />
                    <div className="mt-1 text-[11px] text-emerald-700">
                      Result: <strong>{evaluateReplicaFormula(selectedEl.formula ?? "", elements)}</strong>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="text-[10px] text-slate-500">Text (or type directly on the white page)</label>
                    <textarea
                      rows={2}
                      value={selectedEl.text}
                      onChange={(e) => updateEl(selectedEl.id, { text: e.target.value })}
                      dir={selectedEl.dir}
                      className="w-full px-2 py-1 bg-white border border-slate-200 rounded"
                    />
                  </div>
                )}

                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <label className="text-[10px] text-slate-500">Size (pt)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={selectedEl.fontSizePt}
                      onChange={(e) => updateEl(selectedEl.id, { fontSizePt: Number(e.target.value) || 10 })}
                      className="w-full px-1.5 py-1 bg-white border border-slate-200 rounded"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Font</label>
                    <select
                      value={selectedEl.fontFamily}
                      onChange={(e) => updateEl(selectedEl.id, { fontFamily: e.target.value as ReplicaElement["fontFamily"] })}
                      className="w-full px-1 py-1 bg-white border border-slate-200 rounded"
                    >
                      <option value="mono">Courier Mono</option>
                      <option value="sans">Sans</option>
                      <option value="serif">Serif</option>
                      <option value="arabic">Arabic</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Align</label>
                    <select
                      value={selectedEl.align}
                      onChange={(e) => updateEl(selectedEl.id, { align: e.target.value as ReplicaElement["align"] })}
                      className="w-full px-1 py-1 bg-white border border-slate-200 rounded"
                    >
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  <div>
                    <label className="text-[10px] text-slate-500">X %</label>
                    <input type="number" step="0.25" value={selectedEl.xPct} onChange={(e) => updateEl(selectedEl.id, { xPct: Number(e.target.value) || 0 })} className="w-full px-1 py-1 bg-white border border-slate-200 rounded" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">Y %</label>
                    <input type="number" step="0.25" value={selectedEl.yPct} onChange={(e) => updateEl(selectedEl.id, { yPct: Number(e.target.value) || 0 })} className="w-full px-1 py-1 bg-white border border-slate-200 rounded" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">W %</label>
                    <input type="number" step="0.5" value={selectedEl.wPct} onChange={(e) => updateEl(selectedEl.id, { wPct: Number(e.target.value) || 3 })} className="w-full px-1 py-1 bg-white border border-slate-200 rounded" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500">H %</label>
                    <input type="number" step="0.25" value={selectedEl.hPct} onChange={(e) => updateEl(selectedEl.id, { hPct: Number(e.target.value) || 1.5 })} className="w-full px-1 py-1 bg-white border border-slate-200 rounded" />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedEl.fontWeight === "bold"}
                      onChange={(e) => updateEl(selectedEl.id, { fontWeight: e.target.checked ? "bold" : "normal" })}
                    />
                    <span>Bold</span>
                  </label>
                  <select
                    value={selectedEl.dir}
                    onChange={(e) => updateEl(selectedEl.id, { dir: e.target.value as "ltr" | "rtl" })}
                    className="px-1.5 py-0.5 bg-white border border-slate-200 rounded"
                  >
                    <option value="ltr">LTR</option>
                    <option value="rtl">RTL</option>
                  </select>
                  <input
                    type="color"
                    value={selectedEl.color}
                    onChange={(e) => updateEl(selectedEl.id, { color: e.target.value })}
                    title="Text Color"
                    className="w-6 h-6 rounded border border-slate-300"
                  />
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-50 text-xs text-slate-500 text-center">
                Click any text on the clean white A4 sheet to edit it inline, drag to reposition, or add formula fields.
              </div>
            )}
          </div>
        </div>

        {/* Right: Pure White Clean Editable A4 Document */}
        <div className="xl:col-span-8 overflow-x-auto pb-8">
          <A4SheetWrapper className="relative overflow-hidden bg-white">
            <div
              ref={canvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              className={`relative w-full h-[297mm] bg-white ${
                toolMode === "capture_stamp"
                  ? "cursor-crosshair"
                  : toolMode === "add_text" || toolMode === "add_formula"
                  ? "cursor-cell"
                  : "cursor-default"
              }`}
            >
              {/* Faint Alignment Ghost Trace (0% by default so document is 100% pure clean white!) */}
              {refImage && traceOpacity > 0 && (
                <img
                  src={refImage}
                  alt="Reference trace"
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none print:hidden"
                  style={{ opacity: traceOpacity }}
                />
              )}

              {elements.length === 0 && !refImage && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 p-10 text-center print:hidden">
                  <Plus className="w-12 h-12 mb-3 text-slate-300" />
                  <div className="font-semibold text-slate-600 text-lg">Clean Vector Template Builder</div>
                  <p className="text-sm max-w-md mt-1">
                    Upload any PDF or image above (or click <strong>Load Ref: Relevé CCP Nouri</strong>) to create a brand-new, crisp white editable template with visible fields and untouched stamps.
                  </p>
                </div>
              )}

              {/* Crisp Visible Editable Blocks on Clean White Paper */}
              {elements.map((el) => {
                const isSelected = el.id === selectedId;
                const displayText =
                  el.type === "formula"
                    ? evaluateReplicaFormula(el.formula ?? "", elements)
                    : el.text;

                const fontFamilyCss =
                  el.fontFamily === "serif"
                    ? "Georgia, 'Times New Roman', serif"
                    : el.fontFamily === "mono"
                    ? "'Courier New', Courier, monospace"
                    : el.fontFamily === "arabic"
                    ? "'Amiri', 'Traditional Arabic', 'Tahoma', sans-serif"
                    : "Arial, system-ui, sans-serif";

                return (
                  <div
                    key={el.id}
                    onPointerDown={(e) => {
                      if (toolMode !== "select") return;
                      e.stopPropagation();
                      setSelectedId(el.id);
                      dragState.current = {
                        kind: "element",
                        id: el.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origXPct: el.xPct,
                        origYPct: el.yPct,
                      };
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (toolMode === "select") setSelectedId(el.id);
                    }}
                    dir={el.dir}
                    style={{
                      left: `${el.xPct}%`,
                      top: `${el.yPct}%`,
                      minWidth: `${el.wPct}%`,
                      minHeight: `${el.hPct}%`,
                      fontSize: `${el.fontSizePt}pt`,
                      fontFamily: fontFamilyCss,
                      fontWeight: el.fontWeight,
                      color: el.color || "#000000",
                      textAlign: el.align,
                    }}
                    className={`absolute leading-none whitespace-nowrap z-10 ${
                      toolMode === "select" ? "cursor-move" : "pointer-events-none"
                    } ${
                      isSelected
                        ? "ring-2 ring-blue-600 bg-blue-50/80 z-20 print:ring-0 print:bg-transparent"
                        : "hover:ring-1 hover:ring-blue-400/70 print:ring-0"
                    }`}
                  >
                    {isSelected && el.type !== "formula" ? (
                      <input
                        value={el.text}
                        onChange={(e) => updateEl(el.id, { text: e.target.value })}
                        onPointerDown={(e) => e.stopPropagation()}
                        dir={el.dir}
                        style={{
                          fontSize: `${el.fontSizePt}pt`,
                          fontFamily: fontFamilyCss,
                          fontWeight: el.fontWeight,
                          color: el.color || "#000000",
                          textAlign: el.align,
                          width: `${Math.max(4, el.text.length + 1)}ch`,
                        }}
                        className="bg-transparent outline-none p-0 m-0 border-none"
                        autoFocus
                      />
                    ) : (
                      displayText
                    )}
                  </div>
                );
              })}

              {/* Extracted Untouched Colored Stamps on Clean White Paper */}
              {showExtractedStamps && extractedStampLayer && (
                <img
                  src={extractedStampLayer}
                  alt="Untouched stamps"
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none z-20"
                />
              )}

              {/* Placed Vault Stamps */}
              {placedStamps.map((s) => (
                <div
                  key={s.id}
                  onPointerDown={(e) => {
                    if (toolMode !== "select") return;
                    e.stopPropagation();
                    dragState.current = {
                      kind: "stamp",
                      id: s.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origXPct: s.xPct,
                      origYPct: s.yPct,
                    };
                  }}
                  style={{
                    left: `${s.xPct}%`,
                    top: `${s.yPct}%`,
                    width: `${s.wPct}%`,
                    transform: `rotate(${s.rotationDeg}deg)`,
                  }}
                  className="absolute z-30 cursor-move group hover:ring-1 hover:ring-blue-500 print:hover:ring-0"
                >
                  <img src={s.imageDataUrl} alt={s.name} className="w-full h-auto pointer-events-none" />
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setPlacedStamps((p) => p.filter((x) => x.id !== s.id));
                    }}
                    className="hidden group-hover:flex absolute -top-2 -right-2 w-5 h-5 rounded-full bg-rose-600 text-white items-center justify-center text-[10px] print:hidden"
                  >
                    ×
                  </button>
                </div>
              ))}

              {drawBox && (
                <div
                  style={{
                    left: `${Math.min(drawBox.x0, drawBox.x1)}%`,
                    top: `${Math.min(drawBox.y0, drawBox.y1)}%`,
                    width: `${Math.abs(drawBox.x1 - drawBox.x0)}%`,
                    height: `${Math.abs(drawBox.y1 - drawBox.y0)}%`,
                  }}
                  className="absolute border-2 border-blue-600 bg-blue-500/15 pointer-events-none z-40"
                />
              )}
            </div>
          </A4SheetWrapper>
        </div>
      </div>
    </div>
  );
}
