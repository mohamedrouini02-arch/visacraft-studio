"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  FileDown,
  Link2,
  Plus,
  RefreshCw,
  Stamp,
  Trash2,
} from "lucide-react";
import type {
  ClientProfile,
  MonthlyPayslipRecord,
  PlacedStamp,
  PrimeRecord,
  SavedStamp,
} from "@/lib/types";
import {
  calculatePayslip,
  type LineCalcMode,
  type PayslipInput,
  type PayslipLineItem,
} from "@/lib/calculations/payroll";
import { calculatePrimeDeRendement } from "@/lib/calculations/prime";
import { ensureSixConsecutiveMonthlyPayslips } from "@/lib/calculations/ccpRandomizer";
import {
  ensureClientMonthlyPayslips,
  ensureClientPrimes,
  syncPayslipsAndPrimesToCcp,
} from "@/lib/calculations/syncClientLedger";
import { formatSpacedNumber } from "@/lib/formatters/french";
import {
  exportPayslipsVectorPdf,
  exportPrimeVectorPdf,
} from "@/lib/templates/payslipVectorPdf";
import { A4SheetWrapper } from "./A4SheetWrapper";
import { MobileWorkspaceSwitch } from "./MobileWorkspaceSwitch";

interface Props {
  client: ClientProfile;
  savedStamps: SavedStamp[];
  onSaveClient: (updated: ClientProfile) => Promise<void>;
  onJumpToCcp?: () => void;
}

const MONTHS = [
  "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
  "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre",
];

const INPUT_CLS =
  "w-full px-2 py-1 text-xs bg-white border border-stone-200 rounded-md focus:outline-none focus:border-zinc-500 transition";

export function PayslipsWorkspace({ client, savedStamps, onSaveClient, onJumpToCcp }: Props) {
  const [subTab, setSubTab] = useState<"monthly" | "prime">("monthly");
  const [mobilePane, setMobilePane] = useState<"edit" | "preview">("edit");
  const [monthlyList, setMonthlyList] = useState<MonthlyPayslipRecord[]>(() =>
    ensureClientMonthlyPayslips(client)
  );
  const [primeList, setPrimeList] = useState<PrimeRecord[]>(() => ensureClientPrimes(client));
  const [activeMonthId, setActiveMonthId] = useState<string>(() => monthlyList[0]?.id ?? "");
  const [activePrimeId, setActivePrimeId] = useState<string>(() => primeList[0]?.id ?? "");
  const [autoSyncCcp, setAutoSyncCcp] = useState<boolean>(true);
  const [showStamps, setShowStamps] = useState<boolean>(true);
  const [placedStamps, setPlacedStamps] = useState<PlacedStamp[]>([]);
  const [selectedStampId, setSelectedStampId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string>("");

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const nextMonthly = ensureClientMonthlyPayslips(client);
    const nextPrimes = ensureClientPrimes(client);
    setMonthlyList(nextMonthly);
    setPrimeList(nextPrimes);
    setActiveMonthId(nextMonthly[nextMonthly.length - 1]?.id ?? nextMonthly[0]?.id ?? "");
    setActivePrimeId(nextPrimes[0]?.id ?? "");
  }, [client.id]);

  const activeMonth = useMemo(
    () => monthlyList.find((m) => m.id === activeMonthId) ?? monthlyList[0],
    [monthlyList, activeMonthId]
  );

  const activePrime = useMemo(
    () => primeList.find((p) => p.id === activePrimeId) ?? primeList[0],
    [primeList, activePrimeId]
  );

  const result = useMemo(
    () => (activeMonth ? calculatePayslip(activeMonth.input) : null),
    [activeMonth]
  );

  const primeResult = useMemo(
    () =>
      activePrime
        ? calculatePrimeDeRendement({
            baseAmount: activePrime.baseAmount,
            tauxPrimePercent: activePrime.tauxPrimePercent,
            ssRatePercent: activePrime.ssRatePercent,
            irgRatePercent: activePrime.irgRatePercent,
            monthsInPeriod: activePrime.monthsInPeriod,
          })
        : null,
    [activePrime]
  );

  const persistSchedule = async (
    nextMonthly: MonthlyPayslipRecord[],
    nextPrimes: PrimeRecord[],
    noticeMsg: string
  ) => {
    const baseUpdated: ClientProfile = {
      ...client,
      payslipInput: nextMonthly[nextMonthly.length - 1]?.input ?? client.payslipInput,
      monthlyPayslips: nextMonthly,
      primes: nextPrimes,
      updatedAt: new Date().toISOString(),
    };
    const finalClient = autoSyncCcp ? syncPayslipsAndPrimesToCcp(baseUpdated) : baseUpdated;
    await onSaveClient(finalClient);
    setStatusNotice(noticeMsg);
    setTimeout(() => setStatusNotice(""), 2800);
  };

  const updateActiveMonth = (patch: Partial<MonthlyPayslipRecord>) => {
    if (!activeMonth) return;
    setMonthlyList((prev) => prev.map((m) => (m.id === activeMonth.id ? { ...m, ...patch } : m)));
  };

  const updateActiveInput = (updater: (prev: PayslipInput) => PayslipInput) => {
    if (!activeMonth) return;
    updateActiveMonth({ input: updater(activeMonth.input) });
  };

  const updateLine = (lineId: string, patch: Partial<PayslipLineItem>) => {
    updateActiveInput((prev) => ({
      ...prev,
      lines: prev.lines.map((l) => (l.id === lineId ? { ...l, ...patch } : l)),
    }));
  };

  const addLine = () => {
    updateActiveInput((prev) => ({
      ...prev,
      lines: [
        ...prev.lines,
        {
          id: `l-${Date.now()}`,
          code: "290",
          label: "PRIME SPECIALE",
          kind: "earning",
          calcMode: "percent_of_base",
          nbrOuBase: null,
          taux: 10,
          manualAmount: 0,
          inSalaireDePoste: true,
          isTaxableIRG: true,
        },
      ],
    }));
  };

  const removeLine = (lineId: string) => {
    updateActiveInput((prev) => ({
      ...prev,
      lines: prev.lines.filter((l) => l.id !== lineId),
    }));
  };

  const addNewMonth = () => {
    const last = activeMonth ?? monthlyList[monthlyList.length - 1];
    const nextMonthIdx = last ? (MONTHS.indexOf(last.month) + 1) % 12 : 0;
    const monthName = MONTHS[nextMonthIdx];
    const mm = String(nextMonthIdx + 1).padStart(2, "0");
    const yr = last?.year ?? "2026";
    const newRec: MonthlyPayslipRecord = {
      id: `mp-${Date.now()}`,
      month: monthName,
      year: yr,
      payDate: `01/${mm}/${yr}`,
      daysWorked: last?.daysWorked ?? 30,
      input: JSON.parse(JSON.stringify(last?.input ?? client.payslipInput)) as PayslipInput,
    };
    const next = [...monthlyList, newRec];
    setMonthlyList(next);
    setActiveMonthId(newRec.id);
  };

  const fillSixMonths = async () => {
    const next = ensureSixConsecutiveMonthlyPayslips({
      ...client,
      monthlyPayslips: monthlyList,
    });
    setMonthlyList(next);
    setActiveMonthId(next[next.length - 1].id);
    await persistSchedule(
      next,
      primeList,
      autoSyncCcp ? "6 months synced to CCP" : "6 months created"
    );
  };

  const deleteMonth = async (id: string) => {
    if (monthlyList.length <= 1) return;
    const next = monthlyList.filter((m) => m.id !== id);
    setMonthlyList(next);
    if (activeMonthId === id) setActiveMonthId(next[0].id);
    await persistSchedule(next, primeList, "Month removed");
  };

  const applyCurrentBaseToAllMonths = async () => {
    if (!activeMonth) return;
    const templateInput = activeMonth.input;
    const next = monthlyList.map((m) => ({
      ...m,
      input: JSON.parse(JSON.stringify(templateInput)) as PayslipInput,
    }));
    setMonthlyList(next);
    await persistSchedule(
      next,
      primeList,
      autoSyncCcp ? "Applied & synced to CCP" : "Applied to all months"
    );
  };

  const updateActivePrime = (patch: Partial<PrimeRecord>) => {
    if (!activePrime) return;
    setPrimeList((prev) => prev.map((p) => (p.id === activePrime.id ? { ...p, ...patch } : p)));
  };

  const placeStamp = (s: SavedStamp) => {
    const newPl: PlacedStamp = {
      id: `pst-${Date.now()}`,
      stampId: s.id,
      name: s.name,
      imageDataUrl: s.imageDataUrl,
      xPct: 35,
      yPct: 38,
      wPct: s.defaultWidthPct || 19,
      rotationDeg: 0,
      opacity: 1,
    };
    setPlacedStamps((prev) => [...prev, newPl]);
    setSelectedStampId(newPl.id);
    setShowStamps(true);
  };

  const selectedPlaced = placedStamps.find((s) => s.id === selectedStampId) ?? null;

  return (
    <div className="space-y-4">
      {/* Unified Header & Month Strip */}
      <div className="bg-white rounded-lg border border-stone-200 overflow-hidden print:hidden">
        <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="inline-flex rounded-md bg-stone-100 p-0.5 border border-stone-200">
              <button
                onClick={() => setSubTab("monthly")}
                className={`px-3 py-1 rounded text-xs font-medium transition ${
                  subTab === "monthly" ? "bg-white text-zinc-950 shadow-xs" : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                Bulletins de Paie ({monthlyList.length})
              </button>
              <button
                onClick={() => setSubTab("prime")}
                className={`px-3 py-1 rounded text-xs font-medium transition ${
                  subTab === "prime" ? "bg-white text-zinc-950 shadow-xs" : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                Primes ({primeList.length})
              </button>
            </div>

            {statusNotice && (
              <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> {statusNotice}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-xs font-medium text-zinc-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSyncCcp}
                onChange={(e) => setAutoSyncCcp(e.target.checked)}
                className="accent-zinc-900"
              />
              <Link2 className="w-3.5 h-3.5 text-zinc-500" />
              <span>Sync CCP</span>
            </label>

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
              onClick={() =>
                persistSchedule(
                  monthlyList,
                  primeList,
                  autoSyncCcp ? "Saved & synced to CCP" : "Saved"
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-stone-200 bg-white hover:bg-stone-50 text-zinc-900 text-xs font-medium transition"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Save &amp; Sync
            </button>

            {subTab === "monthly" && activeMonth && (
              <>
                <button
                  onClick={() =>
                    exportPayslipsVectorPdf({
                      client,
                      records: [activeMonth],
                      showStamps,
                      placedStamps,
                      filename: `Bulletin_${client.lastName}_${activeMonth.month}_${activeMonth.year}.pdf`,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-stone-200 bg-white hover:bg-stone-50 text-zinc-800 text-xs font-medium transition"
                >
                  <FileDown className="w-3.5 h-3.5" /> Export Month
                </button>
                <button
                  onClick={() =>
                    exportPayslipsVectorPdf({
                      client,
                      records: monthlyList,
                      showStamps,
                      placedStamps,
                      filename: `Bulletins_${client.lastName}_${monthlyList.length}_Mois.pdf`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition"
                >
                  <FileDown className="w-3.5 h-3.5" /> Export All ({monthlyList.length}) PDF
                </button>
              </>
            )}

            {subTab === "prime" && activePrime && (
              <button
                onClick={() =>
                  exportPrimeVectorPdf({
                    client,
                    prime: activePrime,
                    showStamps,
                    placedStamps,
                    filename: `Prime_${client.lastName}_${activePrime.title.replace(/\s+/g, "_")}.pdf`,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition"
              >
                <FileDown className="w-3.5 h-3.5" /> Export Prime PDF
              </button>
            )}
          </div>
        </div>

        {/* Month / Prime Tabs Strip */}
        {subTab === "monthly" ? (
          <div className="px-4 py-2 border-t border-stone-100 bg-stone-50/50 flex flex-wrap items-center gap-1.5">
            {monthlyList.map((m) => {
              const net = calculatePayslip(m.input).netAPayer;
              const active = m.id === activeMonth?.id;
              return (
                <div
                  key={m.id}
                  onClick={() => setActiveMonthId(m.id)}
                  className={`cursor-pointer inline-flex items-center gap-2 px-2.5 py-1 rounded-md border text-xs transition ${
                    active
                      ? "bg-zinc-900 border-zinc-900 text-white"
                      : "bg-white border-stone-200 text-zinc-700 hover:border-zinc-400"
                  }`}
                >
                  <span className="font-medium">
                    {m.month} {m.year}
                  </span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      active ? "text-zinc-300" : "text-zinc-500"
                    }`}
                  >
                    {formatSpacedNumber(net)}
                  </span>
                  {monthlyList.length > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void deleteMonth(m.id);
                      }}
                      className={`opacity-60 hover:opacity-100 ${
                        active ? "text-white" : "text-zinc-400 hover:text-rose-600"
                      }`}
                      title="Remove month"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
            <button
              onClick={addNewMonth}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-dashed border-stone-300 text-xs font-medium text-zinc-600 hover:border-zinc-500 hover:text-zinc-900"
            >
              <Plus className="w-3 h-3" /> Add Month
            </button>
            {monthlyList.length < 6 && (
              <button
                onClick={() => void fillSixMonths()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 bg-white hover:bg-stone-100 text-xs font-medium text-zinc-800"
              >
                <Plus className="w-3 h-3" /> Fill 6 Months
              </button>
            )}
            <div className="w-full sm:w-auto sm:ml-auto pt-1 sm:pt-0 flex items-center justify-between sm:justify-end gap-3">
              <span className="text-xs font-mono tabular-nums text-zinc-600">
                Total:{" "}
                <strong className="text-zinc-900">
                  {formatSpacedNumber(
                    monthlyList.reduce((sum, m) => sum + calculatePayslip(m.input).netAPayer, 0)
                  )}{" "}
                  DA
                </strong>
              </span>
              {onJumpToCcp && (
                <button
                  onClick={onJumpToCcp}
                  className="text-xs font-medium text-zinc-700 hover:text-zinc-950"
                >
                  CCP →
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="px-4 py-2 border-t border-stone-100 bg-stone-50/50 flex flex-wrap items-center gap-1.5">
            {primeList.map((p) => {
              const net = calculatePrimeDeRendement({
                baseAmount: p.baseAmount,
                tauxPrimePercent: p.tauxPrimePercent,
                ssRatePercent: p.ssRatePercent,
                irgRatePercent: p.irgRatePercent,
                monthsInPeriod: p.monthsInPeriod,
              }).netAPayer;
              const active = p.id === activePrime?.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setActivePrimeId(p.id)}
                  className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-md border text-xs transition ${
                    active
                      ? "bg-zinc-900 border-zinc-900 text-white"
                      : "bg-white border-stone-200 text-zinc-700 hover:border-zinc-400"
                  }`}
                >
                  <span className="font-medium">
                    {p.title} {p.year}
                  </span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      active ? "text-zinc-300" : "text-zinc-500"
                    }`}
                  >
                    {formatSpacedNumber(net)}
                  </span>
                </button>
              );
            })}
            <button
              onClick={() => {
                const np: PrimeRecord = {
                  id: `pr-${Date.now()}`,
                  title: "4ème Trimestre",
                  year: "2026",
                  payDate: "02/12/2026",
                  daysWorked: 90,
                  baseAmount: activePrime?.baseAmount ?? 100170,
                  tauxPrimePercent: 30,
                  ssRatePercent: 9,
                  irgRatePercent: 10,
                  monthsInPeriod: 3,
                };
                setPrimeList((prev) => [...prev, np]);
                setActivePrimeId(np.id);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-dashed border-stone-300 text-xs font-medium text-zinc-600 hover:border-zinc-500 hover:text-zinc-900"
            >
              <Plus className="w-3 h-3" /> Add Prime
            </button>
          </div>
        )}
      </div>

      {/* Mobile Edit / A4 Preview Toggle */}
      <MobileWorkspaceSwitch
        pane={mobilePane}
        onChange={setMobilePane}
        editLabel="Edit Payroll"
        previewLabel="A4 Sheet"
        summaryText={
          subTab === "monthly" && result
            ? `${formatSpacedNumber(result.netAPayer)} DA`
            : subTab === "prime" && primeResult
            ? `${formatSpacedNumber(primeResult.netAPayer)} DA`
            : undefined
        }
      />

      {/* Main Split: Calculator + Stamp Tray (Left) / A4 Preview (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div
          className={`${
            mobilePane === "edit" ? "block" : "hidden xl:block"
          } xl:col-span-5 space-y-4 print:hidden`}
        >
          {subTab === "monthly" && activeMonth && result && (
            <div className="bg-white rounded-lg border border-stone-200 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-zinc-900 text-xs">
                    {activeMonth.month} {activeMonth.year} Parameters
                  </h3>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono tabular-nums font-bold text-zinc-900">
                    Net: {formatSpacedNumber(result.netAPayer)} DA
                  </span>
                  <button
                    onClick={applyCurrentBaseToAllMonths}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-700 border border-stone-200 bg-stone-50 hover:bg-stone-100 px-2 py-1 rounded"
                  >
                    <Copy className="w-3 h-3" /> Copy to All
                  </button>
                </div>
              </div>

              <div className="p-3.5 space-y-3.5 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="text-[10px] text-zinc-500 block mb-0.5">Month</label>
                    <select
                      value={activeMonth.month}
                      onChange={(e) => updateActiveMonth({ month: e.target.value })}
                      className={INPUT_CLS}
                    >
                      {MONTHS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-500 block mb-0.5">Year</label>
                    <input
                      value={activeMonth.year}
                      onChange={(e) => updateActiveMonth({ year: e.target.value })}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-500 block mb-0.5">CCP Pay Date</label>
                    <input
                      value={activeMonth.payDate}
                      onChange={(e) => updateActiveMonth({ payDate: e.target.value })}
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-500 block mb-0.5">J/trav</label>
                    <input
                      type="number"
                      value={activeMonth.daysWorked}
                      onChange={(e) =>
                        updateActiveMonth({ daysWorked: Number(e.target.value) || 0 })
                      }
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </div>
                </div>

                {/* Base Salary Formula Box */}
                <div className="p-3 rounded-md bg-stone-50 border border-stone-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-zinc-700">
                      Base Salary Calculation
                    </span>
                    <div className="inline-flex rounded border border-stone-200 bg-white overflow-hidden text-[11px]">
                      <button
                        onClick={() => updateActiveInput((p) => ({ ...p, mode: "index" }))}
                        className={`px-2 py-0.5 ${
                          activeMonth.input.mode === "index"
                            ? "bg-zinc-900 text-white"
                            : "text-zinc-600"
                        }`}
                      >
                        Indice × Point
                      </button>
                      <button
                        onClick={() => updateActiveInput((p) => ({ ...p, mode: "direct" }))}
                        className={`px-2 py-0.5 ${
                          activeMonth.input.mode === "direct"
                            ? "bg-zinc-900 text-white"
                            : "text-zinc-600"
                        }`}
                      >
                        Direct DA
                      </button>
                    </div>
                  </div>

                  {activeMonth.input.mode === "index" ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="text-[10px] text-zinc-500">Indice Base</label>
                        <input
                          type="number"
                          value={activeMonth.input.indiceBase}
                          onChange={(e) =>
                            updateActiveInput((p) => ({
                              ...p,
                              indiceBase: Number(e.target.value) || 0,
                            }))
                          }
                          className={`${INPUT_CLS} font-mono`}
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-zinc-500">Indice Éch.</label>
                        <input
                          type="number"
                          value={activeMonth.input.indiceEchelon}
                          onChange={(e) =>
                            updateActiveInput((p) => ({
                              ...p,
                              indiceEchelon: Number(e.target.value) || 0,
                            }))
                          }
                          className={`${INPUT_CLS} font-mono`}
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-zinc-500">Point (DA)</label>
                        <input
                          type="number"
                          value={activeMonth.input.pointIndiciaire}
                          onChange={(e) =>
                            updateActiveInput((p) => ({
                              ...p,
                              pointIndiciaire: Number(e.target.value) || 0,
                            }))
                          }
                          className={`${INPUT_CLS} font-mono`}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-zinc-500">Salaire de Base</label>
                        <input
                          type="number"
                          value={activeMonth.input.directSalaireDeBase}
                          onChange={(e) =>
                            updateActiveInput((p) => ({
                              ...p,
                              directSalaireDeBase: Number(e.target.value) || 0,
                            }))
                          }
                          className={`${INPUT_CLS} font-mono`}
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-zinc-500">I.E.P</label>
                        <input
                          type="number"
                          value={activeMonth.input.directIEP}
                          onChange={(e) =>
                            updateActiveInput((p) => ({
                              ...p,
                              directIEP: Number(e.target.value) || 0,
                            }))
                          }
                          className={`${INPUT_CLS} font-mono`}
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-zinc-500">SS Rate (%)</label>
                      <input
                        type="number"
                        step="0.5"
                        value={activeMonth.input.ssRatePercent}
                        onChange={(e) =>
                          updateActiveInput((p) => ({
                            ...p,
                            ssRatePercent: Number(e.target.value) || 0,
                          }))
                        }
                        className={`${INPUT_CLS} font-mono`}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-zinc-500">IRG Mode</label>
                      <select
                        value={activeMonth.input.irgMode}
                        onChange={(e) =>
                          updateActiveInput((p) => ({
                            ...p,
                            irgMode: e.target.value as PayslipInput["irgMode"],
                          }))
                        }
                        className={INPUT_CLS}
                      >
                        <option value="algeria_2022">Algeria Barème 2022+</option>
                        <option value="flat_percent">Flat %</option>
                        <option value="manual">Manual Override</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Rubriques */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-zinc-700">Rubriques</span>
                    <button
                      onClick={addLine}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-700 hover:text-zinc-950"
                    >
                      <Plus className="w-3 h-3" /> Add Rubrique
                    </button>
                  </div>

                  <div className="max-h-[340px] overflow-y-auto border border-stone-200 rounded-md divide-y divide-stone-100">
                    {activeMonth.input.lines.map((line) => (
                      <div key={line.id} className="p-2 bg-white space-y-1.5">
                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                          <input
                            value={line.code}
                            onChange={(e) => updateLine(line.id, { code: e.target.value })}
                            className="w-12 px-1.5 py-0.5 border border-stone-200 rounded font-mono text-[11px] text-center"
                          />
                          <input
                            value={line.label}
                            onChange={(e) => updateLine(line.id, { label: e.target.value })}
                            className="flex-1 min-w-[130px] px-2 py-0.5 border border-stone-200 rounded text-xs font-medium"
                          />
                          <select
                            value={line.calcMode}
                            onChange={(e) =>
                              updateLine(line.id, { calcMode: e.target.value as LineCalcMode })
                            }
                            className="px-1.5 py-0.5 border border-stone-200 rounded bg-stone-50 text-[11px]"
                          >
                            <option value="fixed">Fixed</option>
                            <option value="percent_of_base">% Base</option>
                            <option value="count_x_rate">N × Rate</option>
                            <option value="ss_auto">Auto SS</option>
                            <option value="irg_auto">Auto IRG</option>
                          </select>
                          <button
                            onClick={() => removeLine(line.id)}
                            className="p-1 text-zinc-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {line.calcMode !== "ss_auto" && line.calcMode !== "irg_auto" && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-600">
                            <select
                              value={line.kind}
                              onChange={(e) =>
                                updateLine(line.id, {
                                  kind: e.target.value as "earning" | "deduction",
                                })
                              }
                              className="px-1.5 py-0.5 border border-stone-200 rounded bg-white"
                            >
                              <option value="earning">Gain (+)</option>
                              <option value="deduction">Retenue (-)</option>
                            </select>

                            {line.calcMode === "fixed" ? (
                              <input
                                type="number"
                                step="0.01"
                                value={line.manualAmount}
                                onChange={(e) =>
                                  updateLine(line.id, { manualAmount: Number(e.target.value) || 0 })
                                }
                                className="w-28 px-2 py-0.5 border border-stone-200 rounded font-mono tabular-nums"
                              />
                            ) : (
                              <>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={line.nbrOuBase ?? ""}
                                  placeholder={`Auto (${result.basePlusIep})`}
                                  onChange={(e) =>
                                    updateLine(line.id, {
                                      nbrOuBase:
                                        e.target.value === "" ? null : Number(e.target.value),
                                    })
                                  }
                                  className="w-24 px-1.5 py-0.5 border border-stone-200 rounded font-mono tabular-nums"
                                />
                                <span>×</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={line.taux ?? 0}
                                  onChange={(e) =>
                                    updateLine(line.id, { taux: Number(e.target.value) || 0 })
                                  }
                                  className="w-16 px-1.5 py-0.5 border border-stone-200 rounded font-mono tabular-nums"
                                />
                                <span>{line.calcMode === "percent_of_base" ? "%" : "DA"}</span>
                              </>
                            )}

                            {line.kind === "earning" && (
                              <label className="ml-auto flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={line.inSalaireDePoste}
                                  onChange={(e) =>
                                    updateLine(line.id, { inSalaireDePoste: e.target.checked })
                                  }
                                  className="accent-zinc-900"
                                />
                                <span>SS</span>
                              </label>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {subTab === "prime" && activePrime && primeResult && (
            <div className="bg-white rounded-lg border border-stone-200 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-stone-200 flex items-center justify-between">
                <span className="font-semibold text-zinc-900 text-xs">
                  Prime de Rendement Calculator
                </span>
                <span className="font-mono tabular-nums text-xs font-bold text-zinc-900">
                  {formatSpacedNumber(primeResult.netAPayer)} DA
                </span>
              </div>
              <div className="p-3.5 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] text-zinc-500">Period</label>
                    <input
                      value={activePrime.title}
                      onChange={(e) => updateActivePrime({ title: e.target.value })}
                      className={`${INPUT_CLS} mt-0.5`}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-500">Year</label>
                    <input
                      value={activePrime.year}
                      onChange={(e) => updateActivePrime({ year: e.target.value })}
                      className={`${INPUT_CLS} mt-0.5`}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-500">CCP Pay Date</label>
                    <input
                      value={activePrime.payDate}
                      onChange={(e) => updateActivePrime({ payDate: e.target.value })}
                      className={`${INPUT_CLS} font-mono mt-0.5`}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-zinc-500">Base Amount (DA)</label>
                    <input
                      type="number"
                      value={activePrime.baseAmount}
                      onChange={(e) =>
                        updateActivePrime({ baseAmount: Number(e.target.value) || 0 })
                      }
                      className={`${INPUT_CLS} font-mono tabular-nums mt-0.5`}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-500">Taux Prime (%)</label>
                    <input
                      type="number"
                      value={activePrime.tauxPrimePercent}
                      onChange={(e) =>
                        updateActivePrime({ tauxPrimePercent: Number(e.target.value) || 0 })
                      }
                      className={`${INPUT_CLS} font-mono tabular-nums mt-0.5`}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-500">SS (%)</label>
                    <input
                      type="number"
                      value={activePrime.ssRatePercent}
                      onChange={(e) =>
                        updateActivePrime({ ssRatePercent: Number(e.target.value) || 0 })
                      }
                      className={`${INPUT_CLS} font-mono tabular-nums mt-0.5`}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-500">IRG (%)</label>
                    <input
                      type="number"
                      value={activePrime.irgRatePercent}
                      onChange={(e) =>
                        updateActivePrime({ irgRatePercent: Number(e.target.value) || 0 })
                      }
                      className={`${INPUT_CLS} font-mono tabular-nums mt-0.5`}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Stamp Tray */}
          <div className="bg-white rounded-lg border border-stone-200 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-stone-200 flex items-center justify-between">
              <div className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5">
                <Stamp className="w-3.5 h-3.5 text-zinc-500" />
                <span>Stamp Vault</span>
              </div>
              <span className="text-[11px] text-zinc-400">
                {showStamps ? "Included on export" : "Hidden"}
              </span>
            </div>
            <div className="p-3.5 space-y-2.5">
              {savedStamps.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Crop any stamp inside <strong>Translations</strong> to place it here.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {savedStamps.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => placeStamp(s)}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-stone-200 bg-white hover:bg-stone-50 text-[11px] text-zinc-700"
                    >
                      <img src={s.imageDataUrl} alt={s.name} className="w-3.5 h-3.5 object-contain" />
                      <span>+ {s.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {selectedPlaced && showStamps && (
                <div className="p-2.5 rounded-md bg-stone-50 border border-stone-200 text-xs space-y-1.5">
                  <div className="flex justify-between font-medium text-zinc-800">
                    <span>{selectedPlaced.name}</span>
                    <button
                      onClick={() => {
                        setPlacedStamps((p) => p.filter((x) => x.id !== selectedPlaced.id));
                        setSelectedStampId(null);
                      }}
                      className="text-rose-600"
                    >
                      Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[10px] text-zinc-600">
                    <label>
                      Size {selectedPlaced.wPct}%
                      <input
                        type="range"
                        min={8}
                        max={38}
                        value={selectedPlaced.wPct}
                        onChange={(e) =>
                          setPlacedStamps((p) =>
                            p.map((x) =>
                              x.id === selectedPlaced.id ? { ...x, wPct: Number(e.target.value) } : x
                            )
                          )
                        }
                        className="w-full accent-zinc-900"
                      />
                    </label>
                    <label>
                      Rotate {selectedPlaced.rotationDeg}°
                      <input
                        type="range"
                        min={-25}
                        max={25}
                        value={selectedPlaced.rotationDeg}
                        onChange={(e) =>
                          setPlacedStamps((p) =>
                            p.map((x) =>
                              x.id === selectedPlaced.id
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
          </div>
        </div>

        {/* Right: Clean A4 Exact Preview */}
        <div
          className={`${
            mobilePane === "preview" ? "block" : "hidden xl:block"
          } xl:col-span-7 pb-8 print:block print:pb-0`}
        >
          <A4SheetWrapper className="p-[10mm] bg-white border border-stone-200/80 shadow-sm relative">
            <div
              ref={sheetRef}
              onPointerMove={(e) => {
                if (!dragRef.current || !sheetRef.current) return;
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
                const id = dragRef.current.id;
                setPlacedStamps((p) => p.map((x) => (x.id === id ? { ...x, xPct: nx, yPct: ny } : x)));
              }}
              onPointerUp={() => {
                dragRef.current = null;
              }}
              onPointerCancel={() => {
                dragRef.current = null;
              }}
              className="relative min-h-[275mm]"
            >
              {subTab === "monthly" && activeMonth && result && (
                <div className="border border-neutral-500 text-[10.5px] leading-snug font-sans">
                  <div className="grid grid-cols-12 border-b border-neutral-500">
                    <div className="col-span-5 p-2 border-r border-neutral-400 uppercase font-serif text-[11px] leading-tight">
                      <div>{client.employerNameFr}</div>
                      <div>{client.employerDepartmentFr}</div>
                    </div>
                    <div className="col-span-7 flex flex-col">
                      <div className="text-center py-1 border-b border-neutral-400 text-[10.5px]">
                        Bulletin de Paie
                      </div>
                      <div className="flex-1 flex items-center justify-center py-2 font-bold text-[12.5px]">
                        {activeMonth.month} {activeMonth.year}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-12 border-b border-neutral-500">
                    <div className="col-span-5 p-2 border-r border-neutral-400 space-y-0.5">
                      <div>N° Employeur : {client.employerNumber}</div>
                      <div>Matricule : {client.matricule}</div>
                      <div>Fonction : {client.jobTitleFr}</div>
                      <div>Affect : {client.affectation}</div>
                      <div className="pt-2">H/trav :</div>
                      <div>J/trav : {activeMonth.daysWorked}</div>
                    </div>
                    <div className="col-span-7 p-2 space-y-1">
                      <div className="text-[11.5px]">
                        Nom :{" "}
                        <span className="font-bold font-serif uppercase">
                          {client.firstName} {client.lastName}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div>Sit Familiale : M0{client.children.length}/00</div>
                        <div>
                          <div>Categ/Sec : {client.categorySection}</div>
                          <div>Ech : {client.echelon}</div>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>Date entrée : {client.hireDate}</div>
                        <div>
                          INDICE &nbsp;{" "}
                          {activeMonth.input.mode === "index"
                            ? activeMonth.input.indiceBase + activeMonth.input.indiceEchelon
                            : client.indice}
                        </div>
                      </div>
                      <div>N° SS : {client.ssNumber}</div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          N° Compte : {client.ccpAccountNumber}/{client.ccpKey}
                        </div>
                        <div>M/p : CCP</div>
                      </div>
                    </div>
                  </div>

                  <table className="w-full border-collapse text-[10.5px]">
                    <thead>
                      <tr className="border-b border-neutral-500 font-serif">
                        <th className="py-1 px-1.5 border-r border-neutral-400 w-[8%] font-normal">Code</th>
                        <th className="py-1 px-2 border-r border-neutral-400 w-[36.5%] font-normal">Libellé</th>
                        <th className="py-1 px-1.5 border-r border-neutral-400 w-[15%] font-normal">Nbr ou Base</th>
                        <th className="py-1 px-1.5 border-r border-neutral-400 w-[10%] font-normal">Taux</th>
                        <th className="py-1 px-1.5 border-r border-neutral-400 w-[15.5%] font-normal">Gains</th>
                        <th className="py-1 px-1.5 w-[15%] font-normal">Retenues</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.lines.map((line) => (
                        <tr key={line.id} className="leading-[1.6]">
                          <td className="px-1.5 border-r border-neutral-400">{line.code}</td>
                          <td className="px-2 border-r border-neutral-400 uppercase">{line.label}</td>
                          <td className="px-2 border-r border-neutral-400 tabular-nums">
                            {line.resolvedBase !== null ? formatSpacedNumber(line.resolvedBase) : ""}
                          </td>
                          <td className="px-2 border-r border-neutral-400 tabular-nums">
                            {line.taux !== null ? line.taux.toFixed(2) : ""}
                          </td>
                          <td className="px-2 border-r border-neutral-400 tabular-nums">
                            {line.gains !== null ? formatSpacedNumber(line.gains) : ""}
                          </td>
                          <td className="px-2 tabular-nums">
                            {line.retenues !== null ? formatSpacedNumber(line.retenues, true) : ""}
                          </td>
                        </tr>
                      ))}
                      <tr>
                        <td className="h-6 border-r border-neutral-400" />
                        <td className="border-r border-neutral-400" />
                        <td className="border-r border-neutral-400" />
                        <td className="border-r border-neutral-400" />
                        <td className="border-r border-neutral-400" />
                        <td />
                      </tr>
                    </tbody>
                  </table>

                  <div className="grid grid-cols-12 border-t border-b border-neutral-500">
                    <div className="col-span-4 border-r border-neutral-400 text-center">
                      <div className="py-1 border-b border-neutral-400">Salaire de Poste</div>
                      <div className="py-1.5 font-medium tabular-nums">
                        {formatSpacedNumber(result.salaireDePoste)}
                      </div>
                    </div>
                    <div className="col-span-4 border-r border-neutral-400 text-center">
                      <div className="py-1 border-b border-neutral-400">Salaire Imposable</div>
                      <div className="py-1.5 font-medium tabular-nums">
                        {formatSpacedNumber(result.salaireImposable)}
                      </div>
                    </div>
                    <div className="col-span-2 border-r border-neutral-400 text-center">
                      <div className="py-1 border-b border-neutral-400">Gains</div>
                      <div className="py-1.5 font-medium tabular-nums">
                        {formatSpacedNumber(result.totalGains)}
                      </div>
                    </div>
                    <div className="col-span-2 text-center">
                      <div className="py-1 border-b border-neutral-400">Retenues</div>
                      <div className="py-1.5 font-medium tabular-nums">
                        {formatSpacedNumber(result.totalRetenues)}
                      </div>
                    </div>
                  </div>

                  <div className="p-2.5 text-[11.5px]">
                    <span className="font-serif">Net à payer :</span>
                    <span className="font-bold tabular-nums ml-5">
                      {formatSpacedNumber(result.netAPayer)}
                    </span>
                  </div>
                </div>
              )}

              {subTab === "prime" && activePrime && primeResult && (
                <div className="border border-neutral-500 text-[10.5px] leading-snug font-sans">
                  <div className="grid grid-cols-12 border-b border-neutral-500">
                    <div className="col-span-5 p-2 border-r border-neutral-400 uppercase font-serif text-[11px]">
                      <div>{client.employerNameFr}</div>
                      <div>{client.employerDepartmentFr}</div>
                    </div>
                    <div className="col-span-7 flex flex-col text-center">
                      <div className="py-1.5 border-b border-neutral-400 font-bold font-serif">
                        Prime de Rendement {activePrime.year}
                      </div>
                      <div className="py-2 font-bold font-serif text-[12px]">{activePrime.title}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-12 border-b border-neutral-500">
                    <div className="col-span-5 p-2 border-r border-neutral-400 space-y-0.5">
                      <div>N° Employeur : {client.employerNumber}</div>
                      <div>Matricule : {client.matricule}</div>
                      <div>Fonction : {client.jobTitleFr}</div>
                      <div>Affect : {client.affectation}</div>
                      <div className="pt-3">H/trav :</div>
                      <div>J/trav : {activePrime.daysWorked}</div>
                    </div>
                    <div className="col-span-7 p-2 space-y-1.5">
                      <div className="text-[11.5px]">
                        Nom :{" "}
                        <span className="font-bold font-serif uppercase">
                          {client.firstName} {client.lastName}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>Sit Familiale : M0{client.children.length}/00</div>
                        <div>
                          <div>Categ/Sec : {client.categorySection}</div>
                          <div>Ech : {client.echelon}</div>
                          <div>INDICE &nbsp; {client.indice}</div>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-2">
                        <div>
                          N° Compte : {client.ccpAccountNumber}/{client.ccpKey}
                        </div>
                        <div>M/p : CCP</div>
                      </div>
                    </div>
                  </div>

                  <table className="w-full border-collapse text-[10.5px]">
                    <thead>
                      <tr className="border-b border-neutral-500 font-serif">
                        <th className="py-1 px-2 border-r border-neutral-400 w-[8%] font-normal">Code</th>
                        <th className="py-1 px-2 border-r border-neutral-400 w-[36.5%] font-normal">Libellé</th>
                        <th className="py-1 px-2 border-r border-neutral-400 w-[15%] font-normal">Nbr ou Base</th>
                        <th className="py-1 px-2 border-r border-neutral-400 w-[10%] font-normal">Taux</th>
                        <th className="py-1 px-2 border-r border-neutral-400 w-[15.5%] font-normal">Gains</th>
                        <th className="py-1 px-2 w-[15%] font-normal">Retenues</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="leading-[1.8]">
                        <td className="px-2 border-r border-neutral-400">333</td>
                        <td className="px-2 border-r border-neutral-400">Prime de Rendement</td>
                        <td className="px-2 border-r border-neutral-400 tabular-nums">
                          {formatSpacedNumber(activePrime.baseAmount)}
                        </td>
                        <td className="px-2 border-r border-neutral-400">{activePrime.tauxPrimePercent}</td>
                        <td className="px-2 border-r border-neutral-400 tabular-nums">
                          {formatSpacedNumber(primeResult.grossBonus)}
                        </td>
                        <td className="px-2" />
                      </tr>
                      <tr className="leading-[1.8]">
                        <td className="px-2 border-r border-neutral-400">610</td>
                        <td className="px-2 border-r border-neutral-400">Retenue SS</td>
                        <td className="px-2 border-r border-neutral-400 tabular-nums">
                          {formatSpacedNumber(primeResult.grossBonus)}
                        </td>
                        <td className="px-2 border-r border-neutral-400">{activePrime.ssRatePercent}</td>
                        <td className="px-2 border-r border-neutral-400" />
                        <td className="px-2 tabular-nums">{formatSpacedNumber(primeResult.ssDeduction)}</td>
                      </tr>
                      <tr className="leading-[1.8]">
                        <td className="px-2 border-r border-neutral-400">980</td>
                        <td className="px-2 border-r border-neutral-400">Retenue IRG</td>
                        <td className="px-2 border-r border-neutral-400 tabular-nums">
                          {formatSpacedNumber(primeResult.irgBase)}
                        </td>
                        <td className="px-2 border-r border-neutral-400">{activePrime.irgRatePercent}</td>
                        <td className="px-2 border-r border-neutral-400" />
                        <td className="px-2 tabular-nums">{formatSpacedNumber(primeResult.irgDeduction)}</td>
                      </tr>
                      <tr>
                        <td className="h-10 border-r border-neutral-400" />
                        <td className="border-r border-neutral-400" />
                        <td className="border-r border-neutral-400" />
                        <td className="border-r border-neutral-400" />
                        <td className="border-r border-neutral-400" />
                        <td />
                      </tr>
                    </tbody>
                  </table>

                  <div className="grid grid-cols-12 border-t border-neutral-500 py-2 px-4 font-bold font-serif text-[11.5px]">
                    <div className="col-span-6 text-center">
                      Net à Payer :{" "}
                      <span className="ml-3 tabular-nums">
                        {formatSpacedNumber(primeResult.netAPayer)}
                      </span>
                    </div>
                    <div className="col-span-6 text-center">
                      Net Par Mois :{" "}
                      <span className="ml-3 tabular-nums">
                        {formatSpacedNumber(primeResult.netParMois)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {showStamps &&
                placedStamps.map((s) => (
                  <div
                    key={s.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedStampId(s.id);
                      dragRef.current = {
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
                    className={`absolute z-20 cursor-move select-none touch-none ${
                      s.id === selectedStampId ? "ring-1 ring-zinc-900 rounded print:ring-0" : ""
                    }`}
                  >
                    <img src={s.imageDataUrl} alt={s.name} className="w-full h-auto pointer-events-none" />
                  </div>
                ))}
            </div>
          </A4SheetWrapper>
        </div>
      </div>
    </div>
  );
}
