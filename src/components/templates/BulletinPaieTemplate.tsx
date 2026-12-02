"use client";

import React, { useMemo, useState } from "react";
import { Plus, Trash2, Calculator, RotateCcw } from "lucide-react";
import type { ClientProfile } from "@/lib/types";
import {
  calculatePayslip,
  createDefaultRadhwaneLines,
  type LineCalcMode,
  type PayslipInput,
  type PayslipLineItem,
} from "@/lib/calculations/payroll";
import { formatSpacedNumber } from "@/lib/formatters/french";
import { A4SheetWrapper } from "./A4SheetWrapper";

interface Props {
  client: ClientProfile;
  onUpdateClient?: (updated: ClientProfile) => void;
}

const MONTHS = [
  "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
  "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre",
];

export function BulletinPaieTemplate({ client, onUpdateClient }: Props) {
  const [month, setMonth] = useState("Octobre");
  const [year, setYear] = useState("2026");
  const [daysWorked, setDaysWorked] = useState(30);
  const [showBrowserChrome, setShowBrowserChrome] = useState(false);

  const [input, setInput] = useState<PayslipInput>(client.payslipInput);

  const result = useMemo(() => calculatePayslip(input), [input]);

  const updateLine = (id: string, patch: Partial<PayslipLineItem>) => {
    setInput((prev) => ({
      ...prev,
      lines: prev.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
  };

  const addLine = () => {
    const newId = `l-${Date.now()}`;
    setInput((prev) => ({
      ...prev,
      lines: [
        ...prev.lines,
        {
          id: newId,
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

  const removeLine = (id: string) => {
    setInput((prev) => ({
      ...prev,
      lines: prev.lines.filter((l) => l.id !== id),
    }));
  };

  const applyPreset = (pret: number, presetMonth: string) => {
    setMonth(presetMonth);
    setInput((prev) => ({
      ...prev,
      lines: createDefaultRadhwaneLines(pret),
    }));
  };

  const syncToClient = () => {
    if (!onUpdateClient) return;
    onUpdateClient({ ...client, payslipInput: input, updatedAt: new Date().toISOString() });
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left Interactive Calculator Controls */}
      <div className="xl:col-span-5 space-y-4 print:hidden">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calculator className="w-5 h-5 text-blue-600" />
              <h3 className="font-semibold text-slate-900">Live Payroll Calculator</h3>
            </div>
            <div className="flex gap-1.5">
              <button
                onClick={() => applyPreset(7000, "Avril")}
                className="text-xs px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
              >
                Avril (7k)
              </button>
              <button
                onClick={() => applyPreset(0, "Mai")}
                className="text-xs px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
              >
                Mai (0)
              </button>
              <button
                onClick={() => applyPreset(8000, "Octobre")}
                className="text-xs px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700"
              >
                Oct (8k)
              </button>
            </div>
          </div>

          {/* Period & Mode */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-500">Month</label>
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
              >
                {MONTHS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500">Year</label>
              <input
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500">J/trav</label>
              <input
                type="number"
                value={daysWorked}
                onChange={(e) => setDaysWorked(Number(e.target.value) || 0)}
                className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Base Salary Calculation Mode */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Base Salary Formula</span>
              <div className="flex rounded-lg overflow-hidden border border-slate-300 text-xs">
                <button
                  onClick={() => setInput((p) => ({ ...p, mode: "index" }))}
                  className={`px-2.5 py-1 ${input.mode === "index" ? "bg-blue-600 text-white" : "bg-white text-slate-600"}`}
                >
                  Indice × Point
                </button>
                <button
                  onClick={() => setInput((p) => ({ ...p, mode: "direct" }))}
                  className={`px-2.5 py-1 ${input.mode === "direct" ? "bg-blue-600 text-white" : "bg-white text-slate-600"}`}
                >
                  Direct DA
                </button>
              </div>
            </div>

            {input.mode === "index" ? (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] text-slate-500">Indice Base</label>
                  <input
                    type="number"
                    value={input.indiceBase}
                    onChange={(e) => setInput((p) => ({ ...p, indiceBase: Number(e.target.value) || 0 }))}
                    className="w-full px-2 py-1 text-sm bg-white border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500">Indice Éch.</label>
                  <input
                    type="number"
                    value={input.indiceEchelon}
                    onChange={(e) => setInput((p) => ({ ...p, indiceEchelon: Number(e.target.value) || 0 }))}
                    className="w-full px-2 py-1 text-sm bg-white border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500">Point (DA)</label>
                  <input
                    type="number"
                    value={input.pointIndiciaire}
                    onChange={(e) => setInput((p) => ({ ...p, pointIndiciaire: Number(e.target.value) || 0 }))}
                    className="w-full px-2 py-1 text-sm bg-white border border-slate-200 rounded-md"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-slate-500">Salaire de Base</label>
                  <input
                    type="number"
                    value={input.directSalaireDeBase}
                    onChange={(e) => setInput((p) => ({ ...p, directSalaireDeBase: Number(e.target.value) || 0 }))}
                    className="w-full px-2 py-1 text-sm bg-white border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500">I.E.P</label>
                  <input
                    type="number"
                    value={input.directIEP}
                    onChange={(e) => setInput((p) => ({ ...p, directIEP: Number(e.target.value) || 0 }))}
                    className="w-full px-2 py-1 text-sm bg-white border border-slate-200 rounded-md"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div>
                <label className="text-[11px] text-slate-500">SS Rate (%)</label>
                <input
                  type="number"
                  step="0.5"
                  value={input.ssRatePercent}
                  onChange={(e) => setInput((p) => ({ ...p, ssRatePercent: Number(e.target.value) || 0 }))}
                  className="w-full px-2 py-1 text-sm bg-white border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-500">IRG Mode</label>
                <select
                  value={input.irgMode}
                  onChange={(e) => setInput((p) => ({ ...p, irgMode: e.target.value as PayslipInput["irgMode"] }))}
                  className="w-full px-2 py-1 text-sm bg-white border border-slate-200 rounded-md"
                >
                  <option value="algeria_2022">Algeria Barème 2022+</option>
                  <option value="flat_percent">Flat %</option>
                  <option value="manual">Manual Override</option>
                </select>
              </div>
            </div>

            {input.irgMode === "flat_percent" && (
              <div>
                <label className="text-[11px] text-slate-500">Flat IRG Rate (%)</label>
                <input
                  type="number"
                  step="0.5"
                  value={input.irgFlatPercent}
                  onChange={(e) => setInput((p) => ({ ...p, irgFlatPercent: Number(e.target.value) || 0 }))}
                  className="w-full px-2 py-1 text-sm bg-white border border-slate-200 rounded-md"
                />
              </div>
            )}
            {input.irgMode === "manual" && (
              <div>
                <label className="text-[11px] text-slate-500">Manual IRG Amount (DA)</label>
                <input
                  type="number"
                  step="0.01"
                  value={input.irgManualAmount}
                  onChange={(e) => setInput((p) => ({ ...p, irgManualAmount: Number(e.target.value) || 0 }))}
                  className="w-full px-2 py-1 text-sm bg-white border border-slate-200 rounded-md"
                />
              </div>
            )}
          </div>

          {/* Line Items Editor */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Rubriques / Allowances & Deductions</span>
              <button
                onClick={addLine}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                <Plus className="w-3.5 h-3.5" /> Add Line
              </button>
            </div>

            <div className="max-h-[360px] overflow-y-auto space-y-1.5 pr-1">
              {input.lines.map((line) => (
                <div
                  key={line.id}
                  className="p-2 rounded-lg border border-slate-200 bg-white text-xs space-y-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      value={line.code}
                      onChange={(e) => updateLine(line.id, { code: e.target.value })}
                      className="w-12 px-1.5 py-1 border border-slate-200 rounded font-mono text-center"
                      title="Code"
                    />
                    <input
                      value={line.label}
                      onChange={(e) => updateLine(line.id, { label: e.target.value })}
                      className="flex-1 px-2 py-1 border border-slate-200 rounded font-medium"
                    />
                    <select
                      value={line.calcMode}
                      onChange={(e) => updateLine(line.id, { calcMode: e.target.value as LineCalcMode })}
                      className="px-1.5 py-1 border border-slate-200 rounded bg-slate-50"
                    >
                      <option value="fixed">Fixed</option>
                      <option value="percent_of_base">% Base</option>
                      <option value="count_x_rate">N × Rate</option>
                      <option value="ss_auto">Auto SS</option>
                      <option value="irg_auto">Auto IRG</option>
                    </select>
                    <button
                      onClick={() => removeLine(line.id)}
                      className="p-1 text-slate-400 hover:text-red-600"
                      title="Remove line"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {line.calcMode !== "ss_auto" && line.calcMode !== "irg_auto" && (
                    <div className="flex items-center gap-2 text-[11px] text-slate-600">
                      <select
                        value={line.kind}
                        onChange={(e) => updateLine(line.id, { kind: e.target.value as "earning" | "deduction" })}
                        className="px-1.5 py-0.5 border border-slate-200 rounded"
                      >
                        <option value="earning">Gain (+)</option>
                        <option value="deduction">Retenue (-)</option>
                      </select>

                      {line.calcMode === "fixed" ? (
                        <input
                          type="number"
                          step="0.01"
                          value={line.manualAmount}
                          onChange={(e) => updateLine(line.id, { manualAmount: Number(e.target.value) || 0 })}
                          className="w-28 px-2 py-0.5 border border-slate-200 rounded font-mono"
                          placeholder="Amount"
                        />
                      ) : (
                        <>
                          <input
                            type="number"
                            step="0.01"
                            value={line.nbrOuBase ?? ""}
                            placeholder={line.calcMode === "percent_of_base" ? `Auto (${result.basePlusIep})` : "Qty"}
                            onChange={(e) =>
                              updateLine(line.id, {
                                nbrOuBase: e.target.value === "" ? null : Number(e.target.value),
                              })
                            }
                            className="w-24 px-1.5 py-0.5 border border-slate-200 rounded font-mono"
                          />
                          <span>×</span>
                          <input
                            type="number"
                            step="0.01"
                            value={line.taux ?? 0}
                            onChange={(e) => updateLine(line.id, { taux: Number(e.target.value) || 0 })}
                            className="w-16 px-1.5 py-0.5 border border-slate-200 rounded font-mono"
                          />
                          <span>{line.calcMode === "percent_of_base" ? "%" : "DA"}</span>
                        </>
                      )}

                      {line.kind === "earning" && (
                        <label className="ml-auto flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={line.inSalaireDePoste}
                            onChange={(e) => updateLine(line.id, { inSalaireDePoste: e.target.checked })}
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

          {/* Summary & Options */}
          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={showBrowserChrome}
                onChange={(e) => setShowBrowserChrome(e.target.checked)}
              />
              <span>Print Header Line</span>
            </label>
            <div className="flex gap-2">
              <button
                onClick={() => setInput(client.payslipInput)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </button>
              {onUpdateClient && (
                <button
                  onClick={syncToClient}
                  className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                >
                  Save to Client
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right Exact A4 Printable Replica */}
      <div className="xl:col-span-7 overflow-x-auto pb-8">
        <A4SheetWrapper className="p-[11mm] font-sans relative">
          {showBrowserChrome && (
            <div className="flex justify-between text-[10px] text-neutral-600 mb-1.5 font-sans">
              <span>Firefox</span>
              <span>http://192.168.0.40:8080/index.php?p=/imprim_fiche_paie_ol...</span>
            </div>
          )}

          {/* Outer Official Table */}
          <div className="border border-neutral-500 text-[11px] leading-snug">
            {/* Header Row */}
            <div className="grid grid-cols-12 border-b border-neutral-500">
              <div className="col-span-5 p-2 border-r border-neutral-400 uppercase font-serif text-[11.5px] leading-tight">
                <div>{client.employerNameFr}</div>
                <div>{client.employerDepartmentFr}</div>
              </div>
              <div className="col-span-7 flex flex-col">
                <div className="text-center py-1 border-b border-neutral-400 text-[11px]">
                  Bulletin de Paie
                </div>
                <div className="flex-1 flex items-center justify-center py-2 font-bold text-[13px]">
                  {month} {year}
                </div>
              </div>
            </div>

            {/* Employee Metadata */}
            <div className="grid grid-cols-12 border-b border-neutral-500">
              <div className="col-span-5 p-2 border-r border-neutral-400 space-y-0.5 text-[11px]">
                <div>N° Employeur : {client.employerNumber}</div>
                <div>Matricule : {client.matricule}</div>
                <div>Fonction : {client.jobTitleFr}</div>
                <div>Affect : {client.affectation}</div>
                <div className="pt-2">H/trav :</div>
                <div>J/trav : {daysWorked}</div>
              </div>

              <div className="col-span-7 p-2 space-y-1 text-[11px] relative">
                <div className="text-[12px]">
                  Nom : <span className="font-bold font-serif tracking-wide uppercase">{client.firstName} {client.lastName}</span>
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
                  <div>INDICE &nbsp; {input.mode === "index" ? input.indiceBase + input.indiceEchelon : client.indice}</div>
                </div>
                <div>N° SS : {client.ssNumber}</div>
                <div className="grid grid-cols-2 gap-2">
                  <div>N° Compte : {client.ccpAccountNumber}/{client.ccpKey}</div>
                  <div>M/p : CCP</div>
                </div>
              </div>
            </div>

            {/* Line Items Table */}
            <div className="relative">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-neutral-500 font-serif">
                    <th className="py-1 px-1.5 border-r border-neutral-400 w-[9%] font-normal">Code</th>
                    <th className="py-1 px-2 border-r border-neutral-400 w-[36%] font-normal">Libellé</th>
                    <th className="py-1 px-1.5 border-r border-neutral-400 w-[14%] font-normal">Nbr ou Base</th>
                    <th className="py-1 px-1.5 border-r border-neutral-400 w-[10%] font-normal">Taux</th>
                    <th className="py-1 px-1.5 border-r border-neutral-400 w-[15%] font-normal">Gains</th>
                    <th className="py-1 px-1.5 w-[16%] font-normal">Retenues</th>
                  </tr>
                </thead>
                <tbody>
                  {result.lines.map((line) => (
                    <tr key={line.id} className="leading-[1.6]">
                      <td className="px-1.5 border-r border-neutral-400 text-left font-mono">{line.code}</td>
                      <td className="px-2 border-r border-neutral-400 uppercase">{line.label}</td>
                      <td className="px-2 border-r border-neutral-400 text-left tabular-nums">
                        {line.resolvedBase !== null ? formatSpacedNumber(line.resolvedBase) : ""}
                      </td>
                      <td className="px-2 border-r border-neutral-400 text-left tabular-nums">
                        {line.taux !== null ? line.taux.toFixed(2) : ""}
                      </td>
                      <td className="px-2 border-r border-neutral-400 text-left tabular-nums">
                        {line.gains !== null ? formatSpacedNumber(line.gains) : ""}
                      </td>
                      <td className="px-2 text-left tabular-nums">
                        {line.retenues !== null ? formatSpacedNumber(line.retenues, true) : ""}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td className="h-5 border-r border-neutral-400" />
                    <td className="border-r border-neutral-400" />
                    <td className="border-r border-neutral-400" />
                    <td className="border-r border-neutral-400" />
                    <td className="border-r border-neutral-400" />
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Totals Row */}
            <div className="grid grid-cols-12 border-t border-b border-neutral-500 text-[11px]">
              <div className="col-span-4 border-r border-neutral-400 text-center">
                <div className="py-1 border-b border-neutral-400">Salaire de Poste</div>
                <div className="py-1.5 font-medium tabular-nums">{formatSpacedNumber(result.salaireDePoste)}</div>
              </div>
              <div className="col-span-4 border-r border-neutral-400 text-center">
                <div className="py-1 border-b border-neutral-400">Salaire Imposable</div>
                <div className="py-1.5 font-medium tabular-nums">{formatSpacedNumber(result.salaireImposable)}</div>
              </div>
              <div className="col-span-2 border-r border-neutral-400 text-center">
                <div className="py-1 border-b border-neutral-400">Gains</div>
                <div className="py-1.5 font-medium tabular-nums">{formatSpacedNumber(result.totalGains)}</div>
              </div>
              <div className="col-span-2 text-center">
                <div className="py-1 border-b border-neutral-400">Retenues</div>
                <div className="py-1.5 font-medium tabular-nums">{formatSpacedNumber(result.totalRetenues)}</div>
              </div>
            </div>

            {/* Net à payer */}
            <div className="p-2.5 text-[12px]">
              <span className="font-serif">Net à payer :</span>{" "}
              <span className="font-bold tabular-nums ml-4">{formatSpacedNumber(result.netAPayer)}</span>
            </div>
          </div>

          {showBrowserChrome && (
            <div className="flex justify-between text-[10px] text-neutral-600 mt-[90mm]">
              <span>1 sur 1</span>
              <span>{new Date().toLocaleDateString("fr-FR")}</span>
            </div>
          )}
        </A4SheetWrapper>
      </div>
    </div>
  );
}
