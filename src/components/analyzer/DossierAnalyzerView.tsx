"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSearch,
  FileWarning,
  Loader2,
  ShieldAlert,
  Sparkles,
  Upload,
  XCircle,
} from "lucide-react";
import type {
  ClientProfile,
  DossierAuditResult,
  TemplateKind,
  UploadedDossierDoc,
  VisaDestination,
  VisaPurpose,
} from "@/lib/types";
import {
  classifyExtractedDocument,
  DESTINATION_CONFIG,
  runDossierAudit,
} from "@/lib/analyzer/auditEngine";
import { RADHWANE_SAMPLE_DOSSIER_DOCS } from "@/lib/seed/radhwane";
import { readImageFileAsDataUrl, renderPdfToPages } from "@/lib/replication/pdfProcessor";
import { daysBetweenDates } from "@/lib/formatters/french";

interface Props {
  clients: ClientProfile[];
  activeClient: ClientProfile;
  hasGeminiKey: boolean;
  onSelectClient: (id: string) => void;
  onOpenTemplateKind: (kind: TemplateKind) => void;
  onSaveAudit: (audit: DossierAuditResult) => Promise<void>;
}

export function DossierAnalyzerView({
  clients,
  activeClient,
  hasGeminiKey,
  onSelectClient,
  onOpenTemplateKind,
  onSaveAudit,
}: Props) {
  const [destination, setDestination] = useState<VisaDestination>("schengen_france");
  const [purpose, setPurpose] = useState<VisaPurpose>("tourism");
  const [travelStart, setTravelStart] = useState("2026-12-15");
  const [travelEnd, setTravelEnd] = useState("2026-12-28");
  const [uploadedDocs, setUploadedDocs] = useState<UploadedDossierDoc[]>([]);
  const [audit, setAudit] = useState<DossierAuditResult | null>(null);
  const [busyMsg, setBusyMsg] = useState("");
  const [aiNotes, setAiNotes] = useState<{
    executiveSummary?: string;
    extraTips?: string[];
  } | null>(null);

  const tripDays = daysBetweenDates(travelStart, travelEnd) || 14;

  const executeAudit = async (docs: UploadedDossierDoc[]) => {
    const result = runDossierAudit({
      docs,
      client: activeClient,
      destination,
      purpose,
      travelStartDate: travelStart,
      travelEndDate: travelEnd,
      tripDays,
      referenceDateIso: "2026-11-29T00:00:00Z",
    });
    setAudit(result);
    await onSaveAudit(result);
  };

  const handleFilesUpload = async (fileList: FileList) => {
    setBusyMsg("Extracting & classifying uploaded dossier documents...");
    setAiNotes(null);
    const collected: UploadedDossierDoc[] = [...uploadedDocs];

    try {
      for (const file of Array.from(fileList)) {
        if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
          const pages = await renderPdfToPages(file, {
            maxPages: 30,
            scale: 1.25,
            onProgress: (p, tot) => setBusyMsg(`Scanning ${file.name} — page ${p}/${tot}...`),
          });
          for (const p of pages) {
            let txt = p.nativeText;
            if (txt.length < 30) {
              // Quick OCR for scanned pages
              try {
                const { createWorker } = await import("tesseract.js");
                const w = await createWorker("fra+eng");
                const res = await w.recognize(p.dataUrl);
                txt = res.data.text || "";
                await w.terminate();
              } catch {
                txt = `${file.name} page ${p.pageNumber}`;
              }
            }
            collected.push(classifyExtractedDocument(file.name, p.pageNumber, txt, p.dataUrl));
          }
        } else {
          const img = await readImageFileAsDataUrl(file);
          let txt = file.name;
          try {
            const { createWorker } = await import("tesseract.js");
            const w = await createWorker("fra+eng");
            const res = await w.recognize(img.dataUrl);
            txt = res.data.text || file.name;
            await w.terminate();
          } catch {
            // fallback to filename
          }
          collected.push(classifyExtractedDocument(file.name, 1, txt, img.dataUrl));
        }
      }
      setUploadedDocs(collected);
      await executeAudit(collected);
    } finally {
      setBusyMsg("");
    }
  };

  const loadRadhwaneSampleDossier = async () => {
    setBusyMsg("Analyzing 27-page Radhwane Damous.PDF dossier...");
    setAiNotes(null);
    try {
      setUploadedDocs(RADHWANE_SAMPLE_DOSSIER_DOCS);
      await executeAudit(RADHWANE_SAMPLE_DOSSIER_DOCS);
    } finally {
      setBusyMsg("");
    }
  };

  const runAiEnhancement = async () => {
    if (!audit) return;
    setBusyMsg("Running Gemini Consular Strategy Review...");
    try {
      const promptContext = JSON.stringify({
        destination: DESTINATION_CONFIG[destination].label,
        purpose,
        tripDays,
        score: audit.overallScore,
        issues: audit.issues.map((i) => i.title),
        docs: audit.documents.map((d) => ({ type: d.detectedType, lang: d.language, dates: d.extractedDates, amounts: d.extractedAmounts })),
      });
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "audit", promptContext }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gemini audit failed");
      setAiNotes(data.result);
    } catch (err) {
      alert(err instanceof Error ? err.message : "AI audit error");
    } finally {
      setBusyMsg("");
    }
  };

  const scoreColor =
    !audit
      ? "text-slate-700"
      : audit.overallScore >= 80
      ? "text-emerald-600"
      : audit.overallScore >= 60
      ? "text-amber-600"
      : "text-rose-600";

  return (
    <div className="space-y-6">
      {/* Configuration & Upload Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <FileSearch className="w-5 h-5 text-blue-600" />
              Visa Dossier Audit &amp; Success Planner
            </h2>
            <p className="text-sm text-slate-500">
              Upload all client documents at once. The engine detects missing items, expired leave dates, translation gaps, name typos, and bank anomalies — then builds a prioritized success plan.
            </p>
          </div>
          <button
            onClick={loadRadhwaneSampleDossier}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-sm"
          >
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>Analyze Sample: Radhwane Damous (27p PDF)</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <div>
            <label className="text-[11px] font-semibold text-slate-500 uppercase">Client Profile</label>
            <select
              value={activeClient.id}
              onChange={(e) => onSelectClient(e.target.value)}
              className="w-full mt-1 px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.lastName} {c.firstName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-500 uppercase">Destination</label>
            <select
              value={destination}
              onChange={(e) => setDestination(e.target.value as VisaDestination)}
              className="w-full mt-1 px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              {Object.entries(DESTINATION_CONFIG).map(([key, val]) => (
                <option key={key} value={key}>
                  {val.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-500 uppercase">Visa Type</label>
            <select
              value={purpose}
              onChange={(e) => setPurpose(e.target.value as VisaPurpose)}
              className="w-full mt-1 px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              <option value="tourism">Tourism</option>
              <option value="family_visit">Family Visit</option>
              <option value="business">Business</option>
              <option value="study">Study</option>
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-500 uppercase">Planned Departure</label>
            <input
              type="date"
              value={travelStart}
              onChange={(e) => setTravelStart(e.target.value)}
              className="w-full mt-1 px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-500 uppercase">Planned Return ({tripDays}d)</label>
            <input
              type="date"
              value={travelEnd}
              onChange={(e) => setTravelEnd(e.target.value)}
              className="w-full mt-1 px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
        </div>

        {/* Dropzone */}
        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-blue-500 bg-slate-50/70 hover:bg-blue-50/40 rounded-2xl p-6 cursor-pointer transition">
          <Upload className="w-8 h-8 text-blue-600 mb-2" />
          <div className="text-sm font-semibold text-slate-800">
            Click to upload client PDFs or scanned documents (multiple files supported)
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Supports multi-page PDF dossiers, payslips, CCP/bank statements, civil acts, passport scans
          </div>
          <input
            type="file"
            multiple
            accept=".pdf,image/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                handleFilesUpload(e.target.files);
              }
            }}
          />
        </label>

        {busyMsg && (
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-sm flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{busyMsg}</span>
          </div>
        )}
      </div>

      {/* Audit Dashboard Results */}
      {audit && (
        <div className="space-y-6">
          {/* Top Score + Pillars */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Approval Readiness Score
                </div>
                <div className={`text-5xl font-black mt-2 tabular-nums ${scoreColor}`}>
                  {audit.overallScore}%
                </div>
                <div className="text-sm font-semibold text-slate-800 mt-1">
                  {audit.verdictLabel}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>{audit.documents.length} document group(s) scanned</span>
                {hasGeminiKey && (
                  <button
                    onClick={runAiEnhancement}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 text-white font-semibold hover:bg-violet-700"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> AI Second Opinion
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm grid grid-cols-2 sm:grid-cols-4 gap-4 items-center">
              {(
                [
                  { label: "Identity & Civil", val: audit.pillarScores.identity },
                  { label: "Employment & Ties", val: audit.pillarScores.employment },
                  { label: "Financial Strength", val: audit.pillarScores.financial },
                  { label: "Travel Logistics", val: audit.pillarScores.travel },
                ] as const
              ).map((p) => (
                <div key={p.label} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <div className="text-xs font-medium text-slate-600">{p.label}</div>
                  <div className="text-2xl font-bold text-slate-900 tabular-nums">{p.val}%</div>
                  <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        p.val >= 80 ? "bg-emerald-500" : p.val >= 60 ? "bg-amber-500" : "bg-rose-500"
                      }`}
                      style={{ width: `${p.val}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {aiNotes && (
            <div className="bg-violet-50 border border-violet-200 rounded-2xl p-5 space-y-2">
              <div className="font-bold text-violet-950 flex items-center gap-2 text-sm">
                <Sparkles className="w-4 h-4 text-violet-600" /> Gemini Consular Review
              </div>
              {aiNotes.executiveSummary && <p className="text-sm text-violet-900">{aiNotes.executiveSummary}</p>}
              {aiNotes.extraTips && aiNotes.extraTips.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-violet-900 space-y-1">
                  {aiNotes.extraTips.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Issues + Action Plan Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Issues Detected */}
            <div className="lg:col-span-7 space-y-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-rose-600" />
                What You Need to Change or Make ({audit.issues.length} Findings)
              </h3>
              {audit.issues.map((issue) => {
                const styles =
                  issue.severity === "critical"
                    ? "border-rose-200 bg-rose-50/70"
                    : issue.severity === "warning"
                    ? "border-amber-200 bg-amber-50/70"
                    : "border-blue-200 bg-blue-50/60";
                const badge =
                  issue.severity === "critical"
                    ? "bg-rose-600 text-white"
                    : issue.severity === "warning"
                    ? "bg-amber-600 text-white"
                    : "bg-blue-600 text-white";

                return (
                  <div key={issue.id} className={`rounded-2xl border p-4 space-y-2 ${styles}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${badge}`}>
                          {issue.severity}
                        </span>
                        <h4 className="font-bold text-slate-900 text-sm">{issue.title}</h4>
                      </div>
                      <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                        {issue.pillar}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{issue.description}</p>
                    <div className="text-xs font-medium text-slate-900 bg-white/80 rounded-lg p-2.5 border border-slate-200/60">
                      <strong>Action:</strong> {issue.recommendation}
                    </div>
                    {issue.fixTemplateKind && (
                      <div className="pt-1">
                        <button
                          onClick={() => onOpenTemplateKind(issue.fixTemplateKind!)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                        >
                          <span>{issue.fixButtonLabel || "Fix in Template Studio"}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Right: 4-Phase Success Plan & Embassy Checklist */}
            <div className="lg:col-span-5 space-y-5">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  Step-by-Step Success Plan
                </h3>
                <div className="space-y-3">
                  {audit.actionPlan.map((step, idx) => (
                    <div key={idx} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-blue-700">{step.phaseTitle}</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                          +{step.estimatedImpactPoints}% chance
                        </span>
                      </div>
                      <div className="font-semibold text-sm text-slate-900">{step.title}</div>
                      <p className="text-xs text-slate-600 leading-relaxed">{step.details}</p>
                      {step.fixTemplateKind && (
                        <button
                          onClick={() => onOpenTemplateKind(step.fixTemplateKind!)}
                          className="text-xs font-semibold text-blue-600 hover:underline inline-flex items-center gap-1 pt-0.5"
                        >
                          Open Template <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  Embassy Dossier Checklist
                </h3>
                <div className="space-y-2">
                  {audit.checklist.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-2 p-2.5 rounded-xl border border-slate-100 bg-slate-50/50 text-xs"
                    >
                      <div className="flex items-start gap-2">
                        {item.status === "ready" ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : item.status === "missing" ? (
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        ) : (
                          <FileWarning className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <div className="font-semibold text-slate-900">{item.label}</div>
                          <div className="text-slate-500">{item.notes}</div>
                        </div>
                      </div>
                      {item.fixTemplateKind && item.status !== "ready" && (
                        <button
                          onClick={() => onOpenTemplateKind(item.fixTemplateKind!)}
                          className="shrink-0 px-2 py-1 rounded bg-blue-50 text-blue-700 font-semibold hover:bg-blue-100"
                        >
                          Create
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Detected Documents Table */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              Scanned &amp; Classified Documents ({audit.documents.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3">File / Page</th>
                    <th className="py-2 pr-3">Detected Document Type</th>
                    <th className="py-2 pr-3">Language</th>
                    <th className="py-2 pr-3">Extracted Dates</th>
                    <th className="py-2">Key Amounts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {audit.documents.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2 pr-3 font-mono text-slate-600">
                        {d.fileName} (p.{d.pageNumber})
                      </td>
                      <td className="py-2 pr-3 font-semibold text-slate-900">{d.detectedType}</td>
                      <td className="py-2 pr-3 uppercase">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            d.language === "ar"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {d.language}
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-mono text-slate-600">
                        {d.extractedDates.slice(0, 3).join(", ") || "—"}
                      </td>
                      <td className="py-2 font-mono text-slate-700">
                        {d.extractedAmounts.slice(0, 3).join(", ") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
