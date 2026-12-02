"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Dices,
  FileDown,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  Stamp,
  Trash2,
} from "lucide-react";
import { calculateBankStatement, type BankTransactionRow } from "@/lib/calculations/banking";
import {
  formatCcpIssuedDate,
  generateSixMonthCcpStatement,
  type CcpRandomizerStyle,
  type CcpSpendProfile,
} from "@/lib/calculations/ccpRandomizer";
import { calculatePayslip } from "@/lib/calculations/payroll";
import {
  ensureClientMonthlyPayslips,
  syncPayslipsAndPrimesToCcp,
} from "@/lib/calculations/syncClientLedger";
import { formatSpacedNumber } from "@/lib/formatters/french";
import {
  renderAuthenticCcpStamp,
  type CcpStampStyle,
} from "@/lib/templates/ccpStampEngine";
import {
  CCP_A4,
  NOURI_CCP_PRESET,
  exportCcpVectorPdf,
  paginateCcpVectorLines,
  type CcpDocumentMetadata,
} from "@/lib/templates/ccpVectorTemplate";
import {
  CCP_WATERMARK_PATH_P1,
  CCP_WATERMARK_PATH_P2,
} from "@/lib/templates/ccpWatermarkPaths";
import type { ClientProfile, PlacedStamp, SavedStamp } from "@/lib/types";
import { A4SheetWrapper } from "./A4SheetWrapper";
import { MobileWorkspaceSwitch } from "./MobileWorkspaceSwitch";

interface Props {
  client: ClientProfile;
  savedStamps: SavedStamp[];
  onSaveClient: (updated: ClientProfile) => Promise<void>;
  onJumpToPayslips?: () => void;
}

const SVG_TEXT_STYLE: React.CSSProperties = {
  fontFamily: "'Courier New', Courier, monospace",
  whiteSpace: "pre",
};

const DASH_INDICES = Array.from({ length: CCP_A4.dashCount }, (_, i) => i);

const INPUT_CLS =
  "w-full px-2 py-1 text-xs bg-white border border-stone-200 rounded-md focus:outline-none focus:border-zinc-500 transition";

function buildMetaFromClient(client: ClientProfile): CcpDocumentMetadata {
  return {
    reconstructCode: client.ccpReconstructCode || "0701202434630759",
    periodStart: client.ccpPeriodStart || "01/04/2026",
    periodEnd: client.ccpPeriodEnd || "28/10/2026",
    issuedDate: client.ccpIssuedDate || "28 Oct 2026",
    accountNumber: client.ccpAccountNumber,
    accountKey: client.ccpKey,
    holderLine: `M.${client.lastName} ${client.firstName}`.toUpperCase(),
    addressLine1: (client.address || "").toUpperCase(),
    addressLine2: (client.commune || "").toUpperCase(),
    addressLine3: (client.postalCityLine || `18026 ${client.commune || client.address}`).toUpperCase(),
    showWatermark: true,
  };
}

function getTodayFrDate(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}/${d.getFullYear()}`;
}

export function ReleveCcpTemplate({
  client,
  savedStamps,
  onSaveClient,
  onJumpToPayslips,
}: Props) {
  const [openingBalance, setOpeningBalance] = useState<number>(client.ccpOpeningBalance);
  const [rows, setRows] = useState<BankTransactionRow[]>(client.ccpTransactions);
  const [meta, setMeta] = useState<CcpDocumentMetadata>(() => buildMetaFromClient(client));
  const [statusNotice, setStatusNotice] = useState<string>("");

  // 6-Month Statement Generator
  const [randStyle, setRandStyle] = useState<CcpRandomizerStyle>("agency_example_v2");
  const [randProfile, setRandProfile] = useState<CcpSpendProfile>("balanced");
  const [randEnsureSixMonths, setRandEnsureSixMonths] = useState<boolean>(true);
  const [randOpeningInput, setRandOpeningInput] = useState<string>(
    String(client.ccpOpeningBalance || 150000)
  );

  // Authentic Dynamic Algérie Poste Stamp
  const [showStamps, setShowStamps] = useState<boolean>(true);
  const [stampEnabled, setStampEnabled] = useState<boolean>(true);
  const [stampStyle, setStampStyle] = useState<CcpStampStyle>("nouri");
  const [stampDateMode, setStampDateMode] = useState<
    "issued" | "today" | "custom" | "original"
  >("issued");
  const [stampCustomDate, setStampCustomDate] = useState<string>(() => getTodayFrDate());
  const [stampHourText, setStampHourText] = useState<string>("08 H15");
  const [stampInkStrength, setStampInkStrength] = useState<number>(0.96);
  const [stampPos, setStampPos] = useState<{
    xPct: number;
    yPct: number;
    wPct: number;
    rotationDeg: number;
    opacity: number;
  }>({
    xPct: Number(CCP_A4.defaultStamp.xPct.toFixed(2)),
    yPct: Number(CCP_A4.defaultStamp.yPct.toFixed(2)),
    wPct: Number(CCP_A4.defaultStamp.wPct.toFixed(2)),
    rotationDeg: 0,
    opacity: 0.96,
  });
  const [dynamicStampUrl, setDynamicStampUrl] = useState<string>("");
  const [stampRendering, setStampRendering] = useState<boolean>(false);

  const [vaultPlacedStamps, setVaultPlacedStamps] = useState<PlacedStamp[]>([]);
  const [selectedStampKey, setSelectedStampKey] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"edit" | "preview">("edit");

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    target: "dynamic" | string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    setOpeningBalance(client.ccpOpeningBalance);
    setRows(client.ccpTransactions);
    setMeta(buildMetaFromClient(client));
    setRandOpeningInput(String(client.ccpOpeningBalance));
  }, [client]);

  const effectiveStampDate =
    stampDateMode === "today"
      ? getTodayFrDate()
      : stampDateMode === "custom"
      ? stampCustomDate
      : meta.issuedDate;

  useEffect(() => {
    if (!stampEnabled) return;
    let cancelled = false;
    setStampRendering(true);

    renderAuthenticCcpStamp({
      style: stampStyle,
      dateInput: effectiveStampDate,
      hourText: stampHourText,
      keepOriginalDate: stampDateMode === "original",
      inkStrength: stampInkStrength,
    })
      .then((url) => {
        if (!cancelled) {
          setDynamicStampUrl(url);
          setStampRendering(false);
        }
      })
      .catch(() => {
        if (!cancelled) setStampRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [stampEnabled, stampStyle, stampDateMode, effectiveStampDate, stampHourText, stampInkStrength]);

  const summary = useMemo(
    () => calculateBankStatement(openingBalance, rows),
    [openingBalance, rows]
  );

  const pages = useMemo(() => paginateCcpVectorLines(summary.rows), [summary.rows]);

  const latestPayslipNet = useMemo(() => {
    const list = ensureClientMonthlyPayslips(client);
    const last = list[list.length - 1];
    return calculatePayslip(last ? last.input : client.payslipInput).netAPayer;
  }, [client]);

  const flashStatus = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(""), 2800);
  };

  const saveAllToClient = async (
    nextRows = rows,
    nextOpen = openingBalance,
    nextMeta = meta,
    msg = "Saved"
  ) => {
    await onSaveClient({
      ...client,
      ccpOpeningBalance: nextOpen,
      ccpTransactions: nextRows,
      ccpAccountNumber: nextMeta.accountNumber,
      ccpKey: nextMeta.accountKey,
      ccpReconstructCode: nextMeta.reconstructCode,
      ccpPeriodStart: nextMeta.periodStart,
      ccpPeriodEnd: nextMeta.periodEnd,
      ccpIssuedDate: nextMeta.issuedDate,
      updatedAt: new Date().toISOString(),
    });
    flashStatus(msg);
  };

  const handleSyncFromPayslips = async () => {
    const synced = syncPayslipsAndPrimesToCcp({
      ...client,
      ccpOpeningBalance: openingBalance,
      ccpTransactions: rows,
    });
    setRows(synced.ccpTransactions);
    await onSaveClient(synced);
    flashStatus("Payslips synced");
  };

  const handleGenerateSixMonthStatement = async () => {
    const parsedOpen = Number(randOpeningInput);
    const nextClient = generateSixMonthCcpStatement(
      {
        ...client,
        ccpAccountNumber: meta.accountNumber,
        ccpKey: meta.accountKey,
        ccpReconstructCode: meta.reconstructCode,
      },
      {
        style: randStyle,
        profile: randProfile,
        openingBalance:
          Number.isFinite(parsedOpen) && parsedOpen >= 0 ? parsedOpen : openingBalance,
        ensureSixPayslips: randEnsureSixMonths,
        seed: (Date.now() ^ Math.floor(Math.random() * 100000)) & 0x7fffffff,
      }
    );

    setOpeningBalance(nextClient.ccpOpeningBalance);
    setRows(nextClient.ccpTransactions);
    setMeta((prev) => ({
      ...prev,
      periodStart: nextClient.ccpPeriodStart || prev.periodStart,
      periodEnd: nextClient.ccpPeriodEnd || prev.periodEnd,
      issuedDate: nextClient.ccpIssuedDate || prev.issuedDate,
    }));

    await onSaveClient(nextClient);
    flashStatus("6-month statement generated");
  };

  const handleLoadNouriReference = async () => {
    setOpeningBalance(NOURI_CCP_PRESET.openingBalance);
    setRows(NOURI_CCP_PRESET.transactions.map((r) => ({ ...r })));
    setMeta({ ...NOURI_CCP_PRESET.meta });
    flashStatus("Nouri reference loaded");
  };

  const updateRow = (id: string, patch: Partial<BankTransactionRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const addRow = (preset?: Partial<BankTransactionRow>) => {
    setRows((prev) => [
      ...prev,
      {
        id: `ccp-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        date: meta.periodEnd,
        code: preset?.code ?? "223",
        designation: preset?.designation ?? "223 DAB",
        reference: preset?.reference ?? "00003806 93",
        credit: preset?.credit ?? 0,
        debit: preset?.debit ?? 0,
        manualTax: preset?.manualTax ?? 0,
        autoTax: preset?.autoTax ?? true,
      },
    ]);
  };

  const removeRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const placeVaultStamp = (s: SavedStamp) => {
    const newPl: PlacedStamp = {
      id: `ccp-st-${Date.now()}`,
      stampId: s.id,
      name: s.name,
      imageDataUrl: s.imageDataUrl,
      xPct: 62,
      yPct: 5,
      wPct: 14,
      rotationDeg: 0,
      opacity: 1,
    };
    setVaultPlacedStamps((prev) => [...prev, newPl]);
    setSelectedStampKey(newPl.id);
    setShowStamps(true);
  };

  const exportStampsList: PlacedStamp[] = useMemo(() => {
    if (!showStamps) return [];
    const list: PlacedStamp[] = [];
    if (stampEnabled && dynamicStampUrl) {
      const stampLabels: Record<CcpStampStyle, string> = {
        nouri: "BORDJ-EL-BARI (Nouri)",
        radhwane: "BORDJ-ALI (Radhwane)",
        jijel: "JIJEL (Ex 2/3)",
        elmilia: "EL MILIA (Red)",
      };
      list.push({
        id: "ccp-dynamic-stamp",
        stampId: `dynamic-${stampStyle}`,
        name: stampLabels[stampStyle],
        imageDataUrl: dynamicStampUrl,
        xPct: stampPos.xPct,
        yPct: stampPos.yPct,
        wPct: stampPos.wPct,
        rotationDeg: stampPos.rotationDeg,
        opacity: stampPos.opacity,
      });
    }
    return [...list, ...vaultPlacedStamps];
  }, [showStamps, stampEnabled, dynamicStampUrl, stampStyle, stampPos, vaultPlacedStamps]);

  const selectedVaultStamp =
    vaultPlacedStamps.find((s) => s.id === selectedStampKey) ?? null;

  return (
    <div className="space-y-4">
      {/* Clean Action Bar */}
      <div className="bg-white rounded-lg border border-stone-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-sm font-semibold text-zinc-900">
              Relevé CCP — {client.lastName} {client.firstName}
            </h1>
            <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
              CCP {meta.accountNumber} / Clé {meta.accountKey} · {pages.length} page
              {pages.length > 1 ? "s" : ""}
            </p>
          </div>
          {statusNotice && (
            <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1 ml-2">
              <Check className="w-3.5 h-3.5" /> {statusNotice}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSyncFromPayslips}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-stone-200 bg-white hover:bg-stone-50 text-zinc-700 text-xs font-medium transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Sync Payslips
          </button>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs font-medium text-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={showStamps}
              onChange={(e) => setShowStamps(e.target.checked)}
              className="accent-zinc-900"
            />
            <span>Stamps</span>
          </label>

          <button
            onClick={() => saveAllToClient()}
            className="px-3 py-1.5 rounded-md border border-stone-200 bg-white hover:bg-stone-50 text-zinc-900 text-xs font-medium transition"
          >
            Save
          </button>

          <button
            onClick={() =>
              exportCcpVectorPdf({
                pages,
                meta,
                placedStamps: exportStampsList,
                filename: `Releve_CCP_${client.lastName}_${meta.accountNumber}.pdf`,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition"
          >
            <FileDown className="w-3.5 h-3.5" /> Export PDF ({pages.length}p)
          </button>
        </div>
      </div>

      {/* KPI Counters Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 bg-white rounded-lg border border-stone-200 divide-y sm:divide-y-0 sm:divide-x divide-stone-200 print:hidden">
        <div className="px-4 py-2.5">
          <div className="text-[11px] font-medium text-zinc-500">
            Credits ({summary.salaryCreditCount} paie)
          </div>
          <div className="text-sm font-semibold font-mono tabular-nums text-emerald-700 mt-0.5">
            +{formatSpacedNumber(summary.totalCredits, true)} DA
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[11px] font-medium text-zinc-500">Total Debits</div>
          <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 mt-0.5">
            -{formatSpacedNumber(summary.totalDebits, true)} DA
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[11px] font-medium text-zinc-500">Postal Auto-Taxes</div>
          <div className="text-sm font-semibold font-mono tabular-nums text-zinc-600 mt-0.5">
            -{formatSpacedNumber(summary.totalTaxes, true)} DA
          </div>
        </div>
        <div className="px-4 py-2.5 bg-stone-50/60">
          <div className="text-[11px] font-medium text-zinc-500">
            Closing Balance ({summary.rows.length} tx)
          </div>
          <div className="text-sm font-bold font-mono tabular-nums text-zinc-950 mt-0.5">
            {formatSpacedNumber(summary.closingBalance, true)} DA
          </div>
        </div>
      </div>

      {/* Mobile Edit / A4 Preview Toggle */}
      <MobileWorkspaceSwitch
        pane={mobilePane}
        onChange={setMobilePane}
        editLabel="Edit Statement"
        previewLabel={`A4 Preview (${pages.length}p)`}
        summaryText={`${formatSpacedNumber(summary.closingBalance, true)} DA`}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Workbench Column */}
        <div
          className={`${
            mobilePane === "edit" ? "block" : "hidden xl:block"
          } xl:col-span-5 space-y-4 print:hidden`}
        >
          {/* 1. 6-Month Generator */}
          <div className="bg-white rounded-lg border border-stone-200 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-stone-200 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
                <Dices className="w-3.5 h-3.5 text-zinc-500" />
                <span>6-Month Statement Generator</span>
              </div>
              <button
                onClick={handleLoadNouriReference}
                className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 underline underline-offset-2"
              >
                Load Nouri Ref
              </button>
            </div>

            <div className="p-3.5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-medium text-zinc-500 block mb-1">
                    Spending Pattern
                  </label>
                  <select
                    value={randStyle}
                    onChange={(e) => setRandStyle(e.target.value as CcpRandomizerStyle)}
                    className={INPUT_CLS}
                  >
                    <option value="agency_example_v2">Standard DAB + CASH + CPVUE</option>
                    <option value="nouri_dab">DAB Only + Paired 2500/1500</option>
                    <option value="elmilia_savings">El Milia Minimal Savings</option>
                    <option value="radhwane_mixed">Mixed Counter + Interbank</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-500 block mb-1">
                    Savings Target
                  </label>
                  <select
                    value={randProfile}
                    onChange={(e) => setRandProfile(e.target.value as CcpSpendProfile)}
                    className={INPUT_CLS}
                  >
                    <option value="grow_savings">Grow Savings (64–76% spend)</option>
                    <option value="balanced">Balanced (76–86% spend)</option>
                    <option value="active_cash">Active Cash (87–95% spend)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:items-end">
                <div>
                  <label className="text-[11px] font-medium text-zinc-500 block mb-1">
                    Opening Balance
                  </label>
                  <input
                    type="number"
                    step="100"
                    value={randOpeningInput}
                    onChange={(e) => setRandOpeningInput(e.target.value)}
                    className={`${INPUT_CLS} font-mono tabular-nums`}
                  />
                </div>
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-600 pb-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={randEnsureSixMonths}
                    onChange={(e) => setRandEnsureSixMonths(e.target.checked)}
                    className="accent-zinc-900"
                  />
                  <span>Auto-fill 6 Monthly Payslips</span>
                </label>
              </div>

              <button
                onClick={handleGenerateSixMonthStatement}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white font-medium text-xs transition"
              >
                <Dices className="w-3.5 h-3.5" /> Generate 6-Month Statement
              </button>
            </div>
          </div>

          {/* 2. Postal Stamp Studio */}
          <div className="bg-white rounded-lg border border-stone-200 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-stone-200 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
                <Stamp className="w-3.5 h-3.5 text-zinc-500" />
                <span>Postal Stamp</span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stampEnabled}
                  onChange={(e) => setStampEnabled(e.target.checked)}
                  className="accent-zinc-900"
                />
                <span>Enabled</span>
              </label>
            </div>

            {stampEnabled && (
              <div className="p-3.5 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: "nouri" as const, title: "BORDJ-EL-BARI", sub: "Blue horizontal · Nouri" },
                    { id: "jijel" as const, title: "JIJEL 18", sub: "Blue circular · Ex 2/3" },
                    { id: "radhwane" as const, title: "BORDJ-ALI 18", sub: "Blue circular · 42°" },
                    { id: "elmilia" as const, title: "EL MILIA 18", sub: "Red circular · Horizontal" },
                  ].map((item) => {
                    const active = stampStyle === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setStampStyle(item.id);
                          setStampPos((p) => ({
                            ...p,
                            wPct:
                              item.id === "nouri"
                                ? Number(CCP_A4.defaultStamp.wPct.toFixed(2))
                                : 15.0,
                          }));
                        }}
                        className={`px-2.5 py-1.5 rounded-md border text-left transition ${
                          active
                            ? "border-zinc-900 bg-zinc-900 text-white"
                            : "border-stone-200 bg-white hover:bg-stone-50 text-zinc-800"
                        }`}
                      >
                        <div className="text-[11px] font-semibold">{item.title}</div>
                        <div
                          className={`text-[10px] ${
                            active ? "text-zinc-300" : "text-zinc-500"
                          }`}
                        >
                          {item.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                  <div className="sm:col-span-4 flex items-center justify-center rounded-md border border-stone-200 bg-stone-50 p-2 h-22">
                    {dynamicStampUrl ? (
                      <img
                        src={dynamicStampUrl}
                        alt="Postal stamp preview"
                        className="max-h-18 w-auto object-contain"
                      />
                    ) : (
                      <span className="text-[10px] text-zinc-400">
                        {stampRendering ? "Rendering..." : "No preview"}
                      </span>
                    )}
                  </div>

                  <div className="sm:col-span-8 space-y-2">
                    <div>
                      <label className="text-[11px] font-medium text-zinc-500 block mb-0.5">
                        Stamp Date
                      </label>
                      <select
                        value={stampDateMode}
                        onChange={(e) =>
                          setStampDateMode(
                            e.target.value as "issued" | "today" | "custom" | "original"
                          )
                        }
                        className={INPUT_CLS}
                      >
                        <option value="issued">
                          Sync to Issued Date ({meta.issuedDate})
                        </option>
                        <option value="today">Today ({getTodayFrDate()})</option>
                        <option value="custom">Custom Date</option>
                        <option value="original">Original Untouched Scan</option>
                      </select>
                    </div>

                    {stampDateMode === "custom" && (
                      <input
                        value={stampCustomDate}
                        onChange={(e) => setStampCustomDate(e.target.value)}
                        placeholder="DD/MM/YYYY or 28 Oct 2026"
                        className={`${INPUT_CLS} font-mono`}
                      />
                    )}

                    {(stampStyle === "radhwane" || stampStyle === "jijel") &&
                      stampDateMode !== "original" && (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-zinc-500 shrink-0">Hour</span>
                          <input
                            value={stampHourText}
                            onChange={(e) => setStampHourText(e.target.value)}
                            placeholder="08 H15"
                            className={`${INPUT_CLS} font-mono`}
                          />
                        </div>
                      )}
                  </div>
                </div>

                <div className="pt-2 border-t border-stone-100 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-zinc-500">
                    <span>Drag stamp on Page 1 or adjust</span>
                    <button
                      onClick={() =>
                        setStampPos({
                          xPct: Number(CCP_A4.defaultStamp.xPct.toFixed(2)),
                          yPct: Number(CCP_A4.defaultStamp.yPct.toFixed(2)),
                          wPct:
                            stampStyle === "nouri"
                              ? Number(CCP_A4.defaultStamp.wPct.toFixed(2))
                              : 15.0,
                          rotationDeg: 0,
                          opacity: 0.96,
                        })
                      }
                      className="inline-flex items-center gap-1 text-zinc-700 hover:text-zinc-950 font-medium"
                    >
                      <RotateCcw className="w-3 h-3" /> Snap to box
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[10px] text-zinc-600 tabular-nums">
                    <label>
                      Size {stampPos.wPct.toFixed(1)}%
                      <input
                        type="range"
                        min={10}
                        max={26}
                        step={0.2}
                        value={stampPos.wPct}
                        onChange={(e) =>
                          setStampPos((p) => ({ ...p, wPct: Number(e.target.value) }))
                        }
                        className="w-full accent-zinc-900"
                      />
                    </label>
                    <label>
                      Tilt {stampPos.rotationDeg}°
                      <input
                        type="range"
                        min={-25}
                        max={25}
                        step={0.5}
                        value={stampPos.rotationDeg}
                        onChange={(e) =>
                          setStampPos((p) => ({
                            ...p,
                            rotationDeg: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-zinc-900"
                      />
                    </label>
                    <label>
                      Ink {Math.round(stampInkStrength * 100)}%
                      <input
                        type="range"
                        min={0.65}
                        max={1.15}
                        step={0.03}
                        value={stampInkStrength}
                        onChange={(e) => setStampInkStrength(Number(e.target.value))}
                        className="w-full accent-zinc-900"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {savedStamps.length > 0 && (
              <div className="px-3.5 py-2.5 border-t border-stone-100 bg-stone-50/50 space-y-1.5">
                <div className="text-[10px] font-medium text-zinc-400 uppercase tracking-wider">
                  Additional Vault Stamps
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {savedStamps.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => placeVaultStamp(s)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-stone-200 bg-white hover:bg-stone-50 text-[11px] text-zinc-700"
                    >
                      <img src={s.imageDataUrl} alt={s.name} className="w-3.5 h-3.5 object-contain" />
                      <span>+ {s.name}</span>
                    </button>
                  ))}
                </div>
                {selectedVaultStamp && (
                  <div className="flex items-center justify-between text-[11px] text-zinc-700 pt-1">
                    <span>Selected: {selectedVaultStamp.name}</span>
                    <button
                      onClick={() => {
                        setVaultPlacedStamps((p) => p.filter((x) => x.id !== selectedVaultStamp.id));
                        setSelectedStampKey(null);
                      }}
                      className="text-rose-600 font-medium"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3. Account & Transactions Ledger */}
          <div className="bg-white rounded-lg border border-stone-200 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-stone-200 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-900">
                Header &amp; Transactions Ledger
              </span>
              {onJumpToPayslips && (
                <button
                  onClick={onJumpToPayslips}
                  className="text-[11px] font-medium text-zinc-600 hover:text-zinc-950"
                >
                  Open Payslips →
                </button>
              )}
            </div>

            <div className="p-3.5 space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] text-zinc-500">Opening Balance</label>
                  <input
                    type="number"
                    step="0.01"
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(Number(e.target.value) || 0)}
                    className={`${INPUT_CLS} font-mono tabular-nums mt-0.5`}
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-500">Account N°</label>
                  <input
                    value={meta.accountNumber}
                    onChange={(e) => setMeta({ ...meta, accountNumber: e.target.value })}
                    className={`${INPUT_CLS} font-mono mt-0.5`}
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-500">Clé</label>
                  <input
                    value={meta.accountKey}
                    onChange={(e) => setMeta({ ...meta, accountKey: e.target.value })}
                    className={`${INPUT_CLS} font-mono mt-0.5`}
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-500">From</label>
                  <input
                    value={meta.periodStart}
                    onChange={(e) => setMeta({ ...meta, periodStart: e.target.value })}
                    className={`${INPUT_CLS} font-mono mt-0.5`}
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-500">To</label>
                  <input
                    value={meta.periodEnd}
                    onChange={(e) => setMeta({ ...meta, periodEnd: e.target.value })}
                    className={`${INPUT_CLS} font-mono mt-0.5`}
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-500">Issued (LE :)</label>
                  <input
                    value={meta.issuedDate}
                    onChange={(e) => setMeta({ ...meta, issuedDate: e.target.value })}
                    onBlur={() => {
                      if (/^\d{2}\/\d{2}\/\d{4}$/.test(meta.issuedDate.trim())) {
                        setMeta((m) => ({
                          ...m,
                          issuedDate: formatCcpIssuedDate(m.issuedDate),
                        }));
                      }
                    }}
                    className={`${INPUT_CLS} mt-0.5`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={meta.holderLine}
                  onChange={(e) => setMeta({ ...meta, holderLine: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Holder"
                />
                <input
                  value={meta.reconstructCode}
                  onChange={(e) => setMeta({ ...meta, reconstructCode: e.target.value })}
                  className={`${INPUT_CLS} font-mono`}
                  placeholder="Reconstruct Code"
                />
                <input
                  value={meta.addressLine1}
                  onChange={(e) => setMeta({ ...meta, addressLine1: e.target.value })}
                  className={INPUT_CLS}
                  placeholder="Address"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    value={meta.addressLine2}
                    onChange={(e) => setMeta({ ...meta, addressLine2: e.target.value })}
                    className={INPUT_CLS}
                    placeholder="Commune"
                  />
                  <input
                    value={meta.addressLine3}
                    onChange={(e) => setMeta({ ...meta, addressLine3: e.target.value })}
                    className={INPUT_CLS}
                    placeholder="City"
                  />
                </div>
              </div>

              {summary.unusualSpikes.length > 0 && (
                <div className="px-2.5 py-2 rounded-md bg-stone-50 border border-stone-200 text-[11px] text-zinc-700 flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>
                    Large credit spike: <strong>{formatSpacedNumber(summary.unusualSpikes[0].credit, true)} DA</strong> on {summary.unusualSpikes[0].date}
                  </span>
                </div>
              )}

              {/* Quick Row Buttons */}
              <div className="flex flex-wrap gap-1 pt-1">
                <button
                  onClick={() =>
                    addRow({
                      code: "263",
                      designation: "263 PAIE",
                      reference: client.ccpReferenceSalary || "00003026 98",
                      credit: latestPayslipNet,
                      debit: 0,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-zinc-900 text-white rounded hover:bg-zinc-800"
                >
                  <Plus className="w-3 h-3" /> Salary ({formatSpacedNumber(latestPayslipNet, true)})
                </button>
                {[
                  { label: "DAB", code: "223", desig: "223 DAB", ref: "00003806 93", debit: 15000 },
                  { label: "CASH", code: "223", desig: "223 CASH", ref: "00003107 89", debit: 10000 },
                  { label: "CPVUE", code: "027", desig: "027 CPVUE", ref: "00003104 89", debit: 20000 },
                  { label: "SPVIR", code: "200", desig: "200 SPVIR", ref: "00123310 33", debit: 16000 },
                  { label: "205 TAXE", code: "205", desig: "205 TAXE", ref: "00000005 67", debit: 10 },
                ].map((q) => (
                  <button
                    key={q.label}
                    onClick={() =>
                      addRow({
                        code: q.code,
                        designation: q.desig,
                        reference: q.ref,
                        debit: q.debit,
                      })
                    }
                    className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-medium border border-stone-200 bg-white hover:bg-stone-50 text-zinc-700 rounded"
                  >
                    + {q.label}
                  </button>
                ))}
              </div>

              {/* Clean Flat Transaction Rows */}
              <div className="max-h-[360px] overflow-y-auto border border-stone-200 rounded-md divide-y divide-stone-100">
                {summary.rows.map((r) => (
                  <div
                    key={r.id}
                    className={`p-2 space-y-1.5 ${
                      r.sourceLinkedId ? "bg-stone-50/70" : "bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                      <input
                        value={r.date}
                        onChange={(e) => updateRow(r.id, { date: e.target.value })}
                        className="w-24 sm:w-20 px-1.5 py-0.5 border border-stone-200 rounded font-mono text-[11px] bg-white focus:outline-none focus:border-zinc-500"
                      />
                      <input
                        value={r.designation}
                        onChange={(e) =>
                          updateRow(r.id, {
                            designation: e.target.value,
                            code: e.target.value.trim().split(/\s+/)[0] || r.code,
                          })
                        }
                        className="w-28 sm:w-22 px-1.5 py-0.5 border border-stone-200 rounded font-mono text-[11px] bg-white focus:outline-none focus:border-zinc-500"
                      />
                      <input
                        value={r.reference}
                        onChange={(e) => updateRow(r.id, { reference: e.target.value })}
                        className="flex-1 min-w-[110px] px-1.5 py-0.5 border border-stone-200 rounded font-mono text-[11px] bg-white focus:outline-none focus:border-zinc-500"
                      />
                      {r.sourceLinkedId && (
                        <span title="Synced from Client Payslip / Prime" className="text-zinc-500">
                          <Link2 className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <button
                        onClick={() => removeRow(r.id)}
                        className="p-1 text-zinc-400 hover:text-rose-600 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-center text-[11px]">
                      <div>
                        <span className="text-[10px] text-zinc-400 block">Credit</span>
                        <input
                          type="number"
                          step="0.01"
                          value={r.credit}
                          onChange={(e) =>
                            updateRow(r.id, { credit: Number(e.target.value) || 0 })
                          }
                          className="w-full px-1.5 py-0.5 border border-stone-200 rounded font-mono tabular-nums bg-white"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-400 block">Debit</span>
                        <input
                          type="number"
                          step="0.01"
                          value={r.debit}
                          onChange={(e) =>
                            updateRow(r.id, { debit: Number(e.target.value) || 0 })
                          }
                          className="w-full px-1.5 py-0.5 border border-stone-200 rounded font-mono tabular-nums bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-zinc-400 flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={r.autoTax}
                            onChange={(e) =>
                              updateRow(r.id, { autoTax: e.target.checked })
                            }
                            className="accent-zinc-900"
                          />
                          AutoTax
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          disabled={r.autoTax}
                          value={r.autoTax ? r.effectiveTax : r.manualTax}
                          onChange={(e) =>
                            updateRow(r.id, { manualTax: Number(e.target.value) || 0 })
                          }
                          className="w-full px-1.5 py-0.5 border border-stone-200 rounded font-mono tabular-nums bg-white disabled:bg-stone-100 disabled:text-zinc-500"
                        />
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-zinc-400 block">Avoir</span>
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            r.runningBalance < 0 ? "text-rose-600" : "text-zinc-800"
                          }`}
                        >
                          {formatSpacedNumber(r.runningBalance, true)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-1.5 cursor-pointer text-zinc-600 text-[11px] pt-1">
                <input
                  type="checkbox"
                  checked={meta.showWatermark}
                  onChange={(e) => setMeta({ ...meta, showWatermark: e.target.checked })}
                  className="accent-zinc-900"
                />
                <span>Display ORIGINAL ALGERIE POSTE Security Watermark</span>
              </label>
            </div>
          </div>
        </div>

        {/* Right: 1:1 Vector SVG A4 Preview */}
        <div
          className={`${
            mobilePane === "preview" ? "block" : "hidden xl:block"
          } xl:col-span-7 space-y-6 pb-8 print:block print:space-y-0 print:pb-0`}
        >
          {pages.map((pageLines, pageIdx) => (
            <A4SheetWrapper
              key={pageIdx}
              className="relative overflow-hidden bg-white text-black border border-stone-200/80 shadow-sm"
            >
              <div
                ref={pageIdx === 0 ? sheetRef : undefined}
                onPointerMove={(e) => {
                  if (pageIdx !== 0 || !dragRef.current || !sheetRef.current) return;
                  const r = sheetRef.current.getBoundingClientRect();
                  const nx = Math.max(
                    0,
                    Math.min(
                      86,
                      Number(
                        (
                          dragRef.current.origX +
                          ((e.clientX - dragRef.current.startX) / r.width) * 100
                        ).toFixed(2)
                      )
                    )
                  );
                  const ny = Math.max(
                    0,
                    Math.min(
                      88,
                      Number(
                        (
                          dragRef.current.origY +
                          ((e.clientY - dragRef.current.startY) / r.height) * 100
                        ).toFixed(2)
                      )
                    )
                  );
                  if (dragRef.current.target === "dynamic") {
                    setStampPos((p) => ({ ...p, xPct: nx, yPct: ny }));
                  } else {
                    const id = dragRef.current.target;
                    setVaultPlacedStamps((p) =>
                      p.map((x) => (x.id === id ? { ...x, xPct: nx, yPct: ny } : x))
                    );
                  }
                }}
                onPointerUp={() => {
                  dragRef.current = null;
                }}
                onPointerCancel={() => {
                  dragRef.current = null;
                }}
                className="relative w-full h-[297mm]"
              >
                <svg
                  viewBox={`0 0 ${CCP_A4.width} ${CCP_A4.height}`}
                  className="w-full h-full block select-none"
                  style={SVG_TEXT_STYLE}
                >
                  <defs>
                    <pattern
                      id={`ccp-wm-dots-${pageIdx}`}
                      width="1.8"
                      height="1.8"
                      patternUnits="userSpaceOnUse"
                    >
                      <rect x="0" y="0" width="0.58" height="0.58" fill="#64748b" fillOpacity={0.34} />
                      <rect x="0.9" y="0.9" width="0.58" height="0.58" fill="#64748b" fillOpacity={0.34} />
                    </pattern>
                  </defs>

                  {meta.showWatermark && (
                    <path
                      d={pageIdx % 2 === 0 ? CCP_WATERMARK_PATH_P1 : CCP_WATERMARK_PATH_P2}
                      fill={`url(#ccp-wm-dots-${pageIdx})`}
                    />
                  )}

                  <g fill="#000000" fontSize={7.92} fontWeight={400}>
                    <text x={21} y={CCP_A4.height - 800.02}>CENTRE NATIONAL</text>
                    <text x={226.05} y={CCP_A4.height - 800.02}>ALGERIE POSTE</text>
                    <text x={389.8} y={CCP_A4.height - 799.25}>{`PAGE : ${pageIdx + 1}`}</text>

                    <text x={21.23} y={CCP_A4.height - 788.12}>DES</text>
                    <text x={21} y={CCP_A4.height - 776.28}>CHEQUES POSTAUX</text>
                    <text x={142.64} y={CCP_A4.height - 776.27}>
                      {"R E L E V E   D E S     O P E R A T I O N S"}
                    </text>
                    <text x={362.25} y={CCP_A4.height - 776.28}>{`LE : ${meta.issuedDate}`}</text>

                    <text x={21.13} y={CCP_A4.height - 752.75}>RECONSTRUCT</text>
                    <text x={184.03} y={CCP_A4.height - 753.41}>
                      {`EFFECTUEES DU ${meta.periodStart}   AU   ${meta.periodEnd}`}
                    </text>

                    <text x={20.74} y={CCP_A4.height - 740.99}>{meta.reconstructCode}</text>
                    <text x={194.16} y={CCP_A4.height - 740.99}>
                      {`SUR LE COMPTE COURANT POSTAL  NO :${meta.accountNumber}  CLE : ${meta.accountKey}`}
                    </text>

                    <text x={184.03} y={CCP_A4.height - 729.44}>{`OUVERT A : ${meta.holderLine}`}</text>
                    <text x={236.19} y={CCP_A4.height - 717.95}>{meta.addressLine1}</text>
                    <text x={236.19} y={CCP_A4.height - 706.12}>{meta.addressLine2}</text>
                    <text x={236.19} y={CCP_A4.height - 694.52}>{meta.addressLine3}</text>
                  </g>

                  {/* Top 119 Crisp Vector Dashes */}
                  <g fill="#000000">
                    {DASH_INDICES.map((d) => (
                      <rect
                        key={`dt-${d}`}
                        x={CCP_A4.dashXStart + d * CCP_A4.dashStep}
                        y={CCP_A4.height - (CCP_A4.dashTopY + 3.4)}
                        width={3.4}
                        height={0.6}
                      />
                    ))}
                  </g>

                  <g fill="#000000" fontSize={8.5} fontWeight={700}>
                    {[670.2, 658.5, 646.8].map((yVal) =>
                      CCP_A4.colonsX.map((cx, ci) => (
                        <text key={`hc-${yVal}-${ci}`} x={cx} y={CCP_A4.height - yVal}>
                          :
                        </text>
                      ))
                    )}
                  </g>

                  <g fill="#000000" fontSize={7.92} fontWeight={400}>
                    <text x={53.68} y={CCP_A4.height - 671.42}>DATE</text>
                    <text x={118.73} y={CCP_A4.height - 671.11}>DESIGNATION</text>
                    <text x={240.3} y={CCP_A4.height - 671.11}>CREDIT</text>
                    <text x={338.74} y={CCP_A4.height - 671.11}>DEBIT</text>
                    <text x={417.98} y={CCP_A4.height - 671.11}>TAXES</text>
                    <text x={506.74} y={CCP_A4.height - 671.11}>AVOIR</text>

                    <text x={53.69} y={CCP_A4.height - 659.21}>DES</text>
                    <text x={506.74} y={CCP_A4.height - 659.52}>DU</text>

                    <text x={34.69} y={CCP_A4.height - 647.67}>OPERATIONS</text>
                    <text x={501.94} y={CCP_A4.height - 647.36}>COMPTE</text>
                  </g>

                  {/* Mid 119 Crisp Vector Dashes */}
                  <g fill="#000000">
                    {DASH_INDICES.map((d) => (
                      <rect
                        key={`dm-${d}`}
                        x={CCP_A4.dashXStart + d * CCP_A4.dashStep}
                        y={CCP_A4.height - (CCP_A4.dashMidY + 3.4)}
                        width={3.4}
                        height={0.6}
                      />
                    ))}
                  </g>

                  {pageLines.map((line, idx) => {
                    const y = CCP_A4.firstRowY - idx * CCP_A4.rowPitch;
                    const colonSvgY = CCP_A4.height - y;
                    const textSvgY = CCP_A4.height - (y - 0.38);

                    return (
                      <g key={`row-${idx}`}>
                        <g fill="#000000" fontSize={8.5} fontWeight={700}>
                          {CCP_A4.colonsX.map((cx, ci) => (
                            <text key={`rc-${idx}-${ci}`} x={cx} y={colonSvgY}>
                              :
                            </text>
                          ))}
                        </g>
                        {line.kind === "tx" && (
                          <g fill="#000000" fontSize={7.92} fontWeight={400}>
                            {line.dateStr && <text x={30.3} y={textSvgY}>{line.dateStr}</text>}
                            {line.code && <text x={99.74} y={textSvgY}>{line.code}</text>}
                            {line.label && <text x={118.9} y={textSvgY}>{line.label}</text>}
                            {line.refMain && <text x={155.86} y={textSvgY}>{line.refMain}</text>}
                            {line.refSuffix && <text x={198.97} y={textSvgY}>{line.refSuffix}</text>}
                            {line.creditStr && (
                              <text x={296.6} y={textSvgY} textAnchor="end">
                                {line.creditStr}
                              </text>
                            )}
                            {line.debitStr && (
                              <text x={390.9} y={textSvgY} textAnchor="end">
                                {line.debitStr}
                              </text>
                            )}
                            {line.taxStr && (
                              <text x={460.8} y={textSvgY} textAnchor="end">
                                {line.taxStr}
                              </text>
                            )}
                            {line.avoirStr && (
                              <text x={563.4} y={textSvgY} textAnchor="end">
                                {line.avoirStr}
                              </text>
                            )}
                          </g>
                        )}
                      </g>
                    );
                  })}

                  {/* Bottom 119 Crisp Vector Dashes */}
                  <g fill="#000000">
                    {DASH_INDICES.map((d) => (
                      <rect
                        key={`db-${d}`}
                        x={CCP_A4.dashXStart + d * CCP_A4.dashStep}
                        y={CCP_A4.height - (CCP_A4.dashBotY + 3.4)}
                        width={3.4}
                        height={0.6}
                      />
                    ))}
                  </g>
                </svg>

                {pageIdx === 0 && showStamps && stampEnabled && dynamicStampUrl && (
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedStampKey("dynamic");
                      dragRef.current = {
                        target: "dynamic",
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: stampPos.xPct,
                        origY: stampPos.yPct,
                      };
                    }}
                    style={{
                      left: `${stampPos.xPct}%`,
                      top: `${stampPos.yPct}%`,
                      width: `${stampPos.wPct}%`,
                      transform: `rotate(${stampPos.rotationDeg}deg)`,
                      opacity: stampPos.opacity,
                    }}
                    title="Drag to reposition stamp"
                    className={`absolute z-20 cursor-move select-none touch-none ${
                      selectedStampKey === "dynamic"
                        ? "ring-1 ring-zinc-900 rounded print:ring-0"
                        : "hover:ring-1 hover:ring-zinc-400 rounded"
                    }`}
                  >
                    <img
                      src={dynamicStampUrl}
                      alt="Authentic Algérie Poste stamp"
                      className="w-full h-auto pointer-events-none"
                    />
                  </div>
                )}

                {pageIdx === 0 &&
                  showStamps &&
                  vaultPlacedStamps.map((s) => (
                    <div
                      key={s.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedStampKey(s.id);
                        dragRef.current = {
                          target: s.id,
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
                        opacity: s.opacity,
                      }}
                      className={`absolute z-20 cursor-move select-none touch-none ${
                        selectedStampKey === s.id
                          ? "ring-1 ring-zinc-900 rounded print:ring-0"
                          : ""
                      }`}
                    >
                      <img src={s.imageDataUrl} alt={s.name} className="w-full h-auto pointer-events-none" />
                    </div>
                  ))}
              </div>
            </A4SheetWrapper>
          ))}
        </div>
      </div>
    </div>
  );
}
