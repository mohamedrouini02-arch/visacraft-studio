"use client";

import React, { useMemo, useState } from "react";
import { Calculator } from "lucide-react";
import type { ClientProfile } from "@/lib/types";
import { calculatePrimeDeRendement } from "@/lib/calculations/prime";
import { formatSpacedNumber } from "@/lib/formatters/french";
import { A4SheetWrapper } from "./A4SheetWrapper";

export function PrimeRendementTemplate({ client }: { client: ClientProfile }) {
  const [trimester, setTrimester] = useState("3ème Trimestre");
  const [year, setYear] = useState("2026");
  const [baseAmount, setBaseAmount] = useState(100170);
  const [tauxPrimePercent, setTauxPrimePercent] = useState(30);
  const [ssRatePercent, setSsRatePercent] = useState(9);
  const [irgRatePercent, setIrgRatePercent] = useState(10);
  const [monthsInPeriod, setMonthsInPeriod] = useState(3);
  const [daysWorked, setDaysWorked] = useState(90);

  const result = useMemo(
    () =>
      calculatePrimeDeRendement({
        baseAmount,
        tauxPrimePercent,
        ssRatePercent,
        irgRatePercent,
        monthsInPeriod,
      }),
    [baseAmount, tauxPrimePercent, ssRatePercent, irgRatePercent, monthsInPeriod]
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 print:hidden">
        <div className="flex items-center gap-2">
          <Calculator className="w-5 h-5 text-blue-600" />
          <h3 className="font-semibold text-slate-900">Prime de Rendement Calculator</h3>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[11px] font-medium text-slate-500">Period</label>
            <select
              value={trimester}
              onChange={(e) => setTrimester(e.target.value)}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
            >
              <option>1er Trimestre</option>
              <option>2ème Trimestre</option>
              <option>3ème Trimestre</option>
              <option>4ème Trimestre</option>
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
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[11px] font-medium text-slate-500">Quarterly Base (DA)</label>
            <input
              type="number"
              value={baseAmount}
              onChange={(e) => setBaseAmount(Number(e.target.value) || 0)}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Prime Taux (%)</label>
            <input
              type="number"
              value={tauxPrimePercent}
              onChange={(e) => setTauxPrimePercent(Number(e.target.value) || 0)}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Retenue SS (%)</label>
            <input
              type="number"
              value={ssRatePercent}
              onChange={(e) => setSsRatePercent(Number(e.target.value) || 0)}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Retenue IRG (%)</label>
            <input
              type="number"
              value={irgRatePercent}
              onChange={(e) => setIrgRatePercent(Number(e.target.value) || 0)}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">J/trav</label>
            <input
              type="number"
              value={daysWorked}
              onChange={(e) => setDaysWorked(Number(e.target.value) || 0)}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Months</label>
            <input
              type="number"
              value={monthsInPeriod}
              onChange={(e) => setMonthsInPeriod(Number(e.target.value) || 1)}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>
        </div>

        <div className="p-3 rounded-xl bg-blue-50 border border-blue-100 text-xs space-y-1">
          <div className="flex justify-between"><span>Gross Bonus:</span><strong className="font-mono">{formatSpacedNumber(result.grossBonus)} DA</strong></div>
          <div className="flex justify-between"><span>Retenue SS ({ssRatePercent}%):</span><span className="font-mono text-rose-700">-{formatSpacedNumber(result.ssDeduction)} DA</span></div>
          <div className="flex justify-between"><span>IRG Base:</span><span className="font-mono">{formatSpacedNumber(result.irgBase)} DA</span></div>
          <div className="flex justify-between"><span>Retenue IRG ({irgRatePercent}%):</span><span className="font-mono text-rose-700">-{formatSpacedNumber(result.irgDeduction)} DA</span></div>
          <div className="flex justify-between pt-1 border-t border-blue-200 text-sm font-bold text-blue-900">
            <span>Net à Payer:</span>
            <span className="font-mono">{formatSpacedNumber(result.netAPayer)} DA</span>
          </div>
        </div>
      </div>

      <div className="xl:col-span-8 overflow-x-auto pb-8">
        <A4SheetWrapper className="p-[12mm]">
          <div className="border border-neutral-500 text-[11px]">
            <div className="grid grid-cols-12 border-b border-neutral-500">
              <div className="col-span-5 p-2 border-r border-neutral-400 uppercase font-serif text-[11.5px]">
                <div>{client.employerNameFr}</div>
                <div>{client.employerDepartmentFr}</div>
              </div>
              <div className="col-span-7 flex flex-col text-center">
                <div className="py-1.5 border-b border-neutral-400 font-bold font-serif">
                  Prime de Rendement {year}
                </div>
                <div className="py-2 font-bold font-serif text-[12px]">{trimester}</div>
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-neutral-500">
              <div className="col-span-5 p-2 border-r border-neutral-400 space-y-0.5">
                <div>N° Employeur : {client.employerNumber}</div>
                <div>Matricule : {client.matricule}</div>
                <div>Fonction : {client.jobTitleFr}</div>
                <div>Affect : {client.affectation}</div>
                <div className="pt-3">H/trav :</div>
                <div>J/trav : {daysWorked}</div>
              </div>
              <div className="col-span-7 p-2 space-y-1.5">
                <div className="text-[12px]">
                  Nom : <span className="font-bold font-serif uppercase">{client.firstName} {client.lastName}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>Sit Familiale : M0{client.children.length}/00</div>
                  <div>
                    <div>Categ/Sec : {client.categorySection}</div>
                    <div className="mt-1">Ech : {client.echelon}</div>
                    <div>INDICE &nbsp; {client.indice}</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <div>N° Compte : {client.ccpAccountNumber}/{client.ccpKey}</div>
                  <div>M/p : CCP</div>
                </div>
              </div>
            </div>

            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-neutral-500 font-serif">
                  <th className="py-1 px-2 border-r border-neutral-400 w-[10%] font-normal">Code</th>
                  <th className="py-1 px-2 border-r border-neutral-400 w-[34%] font-normal">Libellé</th>
                  <th className="py-1 px-2 border-r border-neutral-400 w-[15%] font-normal">Nbr ou Base</th>
                  <th className="py-1 px-2 border-r border-neutral-400 w-[9%] font-normal">Taux</th>
                  <th className="py-1 px-2 border-r border-neutral-400 w-[16%] font-normal">Gains</th>
                  <th className="py-1 px-2 w-[16%] font-normal">Retenues</th>
                </tr>
              </thead>
              <tbody>
                <tr className="leading-[1.8]">
                  <td className="px-2 border-r border-neutral-400">333</td>
                  <td className="px-2 border-r border-neutral-400">Prime de Rendement</td>
                  <td className="px-2 border-r border-neutral-400 text-right tabular-nums">{formatSpacedNumber(baseAmount)}</td>
                  <td className="px-2 border-r border-neutral-400 text-right">{tauxPrimePercent}</td>
                  <td className="px-2 border-r border-neutral-400 text-right tabular-nums">{formatSpacedNumber(result.grossBonus)}</td>
                  <td className="px-2" />
                </tr>
                <tr className="leading-[1.8]">
                  <td className="px-2 border-r border-neutral-400">610</td>
                  <td className="px-2 border-r border-neutral-400">Retenue SS</td>
                  <td className="px-2 border-r border-neutral-400 text-right tabular-nums">{formatSpacedNumber(result.grossBonus)}</td>
                  <td className="px-2 border-r border-neutral-400 text-right">{ssRatePercent}</td>
                  <td className="px-2 border-r border-neutral-400" />
                  <td className="px-2 text-right tabular-nums">{formatSpacedNumber(result.ssDeduction)}</td>
                </tr>
                <tr className="leading-[1.8]">
                  <td className="px-2 border-r border-neutral-400">980</td>
                  <td className="px-2 border-r border-neutral-400">Retenue IRG</td>
                  <td className="px-2 border-r border-neutral-400 text-right tabular-nums">{formatSpacedNumber(result.irgBase)}</td>
                  <td className="px-2 border-r border-neutral-400 text-right">{irgRatePercent}</td>
                  <td className="px-2 border-r border-neutral-400" />
                  <td className="px-2 text-right tabular-nums">{formatSpacedNumber(result.irgDeduction)}</td>
                </tr>
                <tr>
                  <td className="h-12 border-r border-neutral-400" />
                  <td className="border-r border-neutral-400" />
                  <td className="border-r border-neutral-400" />
                  <td className="border-r border-neutral-400" />
                  <td className="border-r border-neutral-400" />
                  <td />
                </tr>
              </tbody>
            </table>

            <div className="grid grid-cols-12 border-t border-neutral-500 py-2 px-4 font-bold font-serif text-[12px]">
              <div className="col-span-6 text-center">
                Net à Payer : <span className="ml-3 tabular-nums">{formatSpacedNumber(result.netAPayer)}</span>
              </div>
              <div className="col-span-6 text-center">
                Net Par Mois : <span className="ml-3 tabular-nums">{formatSpacedNumber(result.netParMois)}</span>
              </div>
            </div>
          </div>
        </A4SheetWrapper>
      </div>
    </div>
  );
}
