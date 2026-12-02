"use client";

import React, { useState } from "react";
import { Coins } from "lucide-react";
import type { ClientProfile } from "@/lib/types";
import { formatIsoToFrenchDate, formatSpacedNumber } from "@/lib/formatters/french";
import { A4SheetWrapper } from "./A4SheetWrapper";

interface Props {
  client: ClientProfile;
  eurToDzdRate?: number;
  onUpdateClient?: (updated: ClientProfile) => void;
}

export function AttestationSoldeTemplate({ client, eurToDzdRate = 245, onUpdateClient }: Props) {
  const [refNumber, setRefNumber] = useState("BF/DA/BM/LL/N° 3321 /2026");
  const [balance, setBalance] = useState(client.bankBalanceAmount);
  const [currency, setCurrency] = useState(client.bankCurrency);
  const [balanceDate, setBalanceDate] = useState(client.bankBalanceDate);
  const [issueDateLabel, setIssueDateLabel] = useState("27 OCTOBRE 2026");
  const [directorName, setDirectorName] = useState("BENSELIM Farid");
  const [tripDays, setTripDays] = useState(14);
  const [dailyRequirement, setDailyRequirement] = useState(90);

  const requiredFunds = tripDays * dailyRequirement;
  const dzdEquivalent = currency === "DZD" ? balance : balance * eurToDzdRate;
  const isSufficient = currency === "DZD" ? balance / eurToDzdRate >= requiredFunds : balance >= requiredFunds;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 print:hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Coins className="w-5 h-5 text-blue-600" />
            <h3 className="font-semibold text-slate-900">Balance & Trip Sufficiency</h3>
          </div>
          {onUpdateClient && (
            <button
              onClick={() =>
                onUpdateClient({
                  ...client,
                  bankBalanceAmount: balance,
                  bankCurrency: currency,
                  bankBalanceDate: balanceDate,
                  updatedAt: new Date().toISOString(),
                })
              }
              className="px-3 py-1 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              Save
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[11px] font-medium text-slate-500">Account Balance</label>
            <input
              type="number"
              step="0.01"
              value={balance}
              onChange={(e) => setBalance(Number(e.target.value) || 0)}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as ClientProfile["bankCurrency"])}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
            >
              <option value="EUR">EUR</option>
              <option value="USD">USD</option>
              <option value="GBP">GBP</option>
              <option value="DZD">DZD</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[11px] font-medium text-slate-500">Balance Date</label>
            <input
              type="date"
              value={balanceDate}
              onChange={(e) => setBalanceDate(e.target.value)}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Issue Date Label</label>
            <input
              value={issueDateLabel}
              onChange={(e) => setIssueDateLabel(e.target.value)}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="text-[11px] font-medium text-slate-500">Reference N°</label>
          <input
            value={refNumber}
            onChange={(e) => setRefNumber(e.target.value)}
            className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="text-[11px] font-medium text-slate-500">Director Name</label>
          <input
            value={directorName}
            onChange={(e) => setDirectorName(e.target.value)}
            className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
          />
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
          <div className="font-semibold text-slate-700">Consular Daily Budget Check</div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-500">Trip Days</label>
              <input
                type="number"
                value={tripDays}
                onChange={(e) => setTripDays(Number(e.target.value) || 1)}
                className="w-full px-2 py-1 border border-slate-200 rounded bg-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-500">EUR / Day</label>
              <input
                type="number"
                value={dailyRequirement}
                onChange={(e) => setDailyRequirement(Number(e.target.value) || 0)}
                className="w-full px-2 py-1 border border-slate-200 rounded bg-white"
              />
            </div>
          </div>
          <div className={`p-2 rounded-lg font-medium ${isSufficient ? "bg-emerald-100 text-emerald-900" : "bg-rose-100 text-rose-900"}`}>
            {isSufficient
              ? `Sufficient for ${tripDays} days (Min ${requiredFunds} EUR).`
              : `Below recommended ${requiredFunds} EUR minimum for ${tripDays} days!`}
          </div>
          <div className="text-slate-500">
            Parallel / DZD Reference (~{eurToDzdRate} DZD): <strong>{formatSpacedNumber(dzdEquivalent, true)} DA</strong>
          </div>
        </div>
      </div>

      <div className="xl:col-span-8 overflow-x-auto pb-8">
        <A4SheetWrapper className="p-[18mm] font-serif flex flex-col justify-between">
          <div>
            {/* Bank Header */}
            <div className="flex items-center justify-between border-b-2 border-neutral-800 pb-3 mb-4">
              <div className="w-16 h-14 border border-neutral-400 flex items-center justify-center text-xs font-bold tracking-widest bg-neutral-100">
                BEA
              </div>
              <div className="text-center">
                <div className="font-sans font-bold tracking-[0.14em] text-[13px] uppercase">
                  {client.bankName}
                </div>
                <div className="text-[13px] font-bold mt-0.5">بنك الجزائر الخارجي</div>
                <div className="font-sans font-semibold text-[12px] tracking-wider uppercase mt-0.5">
                  {client.bankBranch}
                </div>
              </div>
              <div className="w-16 h-14 border border-neutral-400 flex items-center justify-center text-xs font-bold tracking-widest bg-neutral-100">
                BEA
              </div>
            </div>

            <div className="font-sans text-[11px] space-y-1 mb-12">
              <div className="font-bold underline">DIRECTION REGIONALE DE CONSTANTINE</div>
              <div className="font-bold">{client.bankBranch}</div>
              <div>✉ {client.bankAddress}</div>
              <div>☎ (034) 52.04.41</div>
              <div>🖨 (034) 52.11.06</div>
              <div>N/ Réf: {refNumber}</div>
            </div>

            <div className="flex justify-center mb-14">
              <div className="border-4 border-double border-neutral-900 px-12 py-2.5 text-[20px] font-bold italic tracking-wide">
                ATTESTATION DE SOLDE
              </div>
            </div>

            <div className="text-[14.5px] leading-[1.9] space-y-5">
              <p className="indent-12">
                Nous soussignés {client.bankName} {client.bankBranch} sis {client.bankAddress}.
              </p>
              <p>
                Attestons par la présente que le compte <strong>N° : {client.bankAccountNumber} clé {client.bankAccountKey}</strong> ouvert sur nos
                livres le <strong>{formatIsoToFrenchDate(client.bankAccountOpenDate)}</strong> au nom de :{" "}
                <strong>{client.lastName} {client.firstName.toUpperCase()} né Le {formatIsoToFrenchDate(client.birthDate)}</strong>
              </p>
              <p>
                <strong>À {client.birthPlace.toUpperCase()}</strong> Accuse un solde créditeur au{" "}
                <strong>{formatIsoToFrenchDate(balanceDate)}</strong> de{" "}
                <strong>{balance.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}.</strong>
              </p>
              <p>Cette attestation est délivrée pour servir et valoir ce que de droit.</p>
            </div>

            <div className="mt-14 flex justify-between items-start text-[13px]">
              <div className="pt-20 font-sans text-[11px] text-neutral-700">
                <div className="font-bold italic underline">Visé Par</div>
                <div>BOUKHITI Messaouda</div>
              </div>
              <div className="w-32 h-32" />
              <div className="text-right space-y-6">
                <div className="font-bold italic">
                  Fait à {client.birthPlace} Le : {issueDateLabel}
                </div>
                <div className="text-center pr-6 space-y-8 font-sans">
                  <div className="font-bold underline italic">LE DIRECTEUR</div>
                  <div>
                    <div className="font-semibold">{directorName}</div>
                    <div className="text-[11px] text-neutral-700">Directeur d&apos;Agence</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-neutral-800 pt-2 text-center font-sans text-[9.5px] text-neutral-700">
            <div>Siège Social : 11, Boulevard Colonel Amirouche – Alger-S.P.A Au Capital : 230.000.000.000 De Da</div>
            <div>Registre De Commerce Alger 00 11452 B 2000</div>
          </div>
        </A4SheetWrapper>
      </div>
    </div>
  );
}
