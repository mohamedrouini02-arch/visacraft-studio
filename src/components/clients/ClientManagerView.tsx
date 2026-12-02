"use client";

import React, { useState } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import type { ClientProfile } from "@/lib/types";
import { createDefaultRadhwaneLines, calculatePayslip } from "@/lib/calculations/payroll";
import { calculateBankStatement } from "@/lib/calculations/banking";
import { ensureClientMonthlyPayslips } from "@/lib/calculations/syncClientLedger";
import { formatSpacedNumber } from "@/lib/formatters/french";

interface Props {
  clients: ClientProfile[];
  activeClientId: string;
  onSelectClient: (id: string) => void;
  onSaveClient: (client: ClientProfile) => Promise<void>;
  onDeleteClient: (id: string) => Promise<void>;
}

const INPUT_CLS =
  "w-full mt-1 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md focus:outline-none focus:border-zinc-500 transition";
const LABEL_CLS = "block text-[11px] font-medium text-zinc-500";

export function ClientManagerView({
  clients,
  activeClientId,
  onSelectClient,
  onSaveClient,
  onDeleteClient,
}: Props) {
  const active = clients.find((c) => c.id === activeClientId) ?? clients[0];
  const [draft, setDraft] = useState<ClientProfile>(active);
  const [savedNotice, setSavedNotice] = useState("");

  React.useEffect(() => {
    setDraft(active);
  }, [active]);

  const createNewClient = async () => {
    const baseInput = {
      ...active.payslipInput,
      lines: createDefaultRadhwaneLines(0),
    };
    const net = calculatePayslip(baseInput).netAPayer;
    const nowId = Date.now();

    const newClient: ClientProfile = {
      ...active,
      id: `client-${nowId}`,
      updatedAt: new Date().toISOString(),
      lastName: "NOUVEAU",
      firstName: "Client",
      arabicFullName: "عميل جديد",
      ccpAccountNumber: "0000000",
      ccpKey: "00",
      ccpReconstructCode: "0101202600000001",
      ccpPeriodStart: "01/05/2026",
      ccpPeriodEnd: "31/10/2026",
      ccpIssuedDate: "31 Oct 2026",
      children: [],
      payslipInput: baseInput,
      monthlyPayslips: [
        { id: `mp-${nowId}-1`, month: "Août", year: "2026", payDate: "01/08/2026", daysWorked: 30, input: baseInput },
        { id: `mp-${nowId}-2`, month: "Septembre", year: "2026", payDate: "01/09/2026", daysWorked: 30, input: baseInput },
        { id: `mp-${nowId}-3`, month: "Octobre", year: "2026", payDate: "01/10/2026", daysWorked: 30, input: baseInput },
      ],
      primes: [],
      ccpOpeningBalance: 100000,
      ccpTransactions: [
        { id: `tx-${nowId}-1`, date: "01/08/2026", code: "263", designation: "263 PAIE", reference: "00003000 50", credit: net, debit: 0, manualTax: 0, autoTax: true, sourceLinkedId: `mp-${nowId}-1` },
        { id: `tx-${nowId}-2`, date: "01/09/2026", code: "263", designation: "263 PAIE", reference: "00003000 50", credit: net, debit: 0, manualTax: 0, autoTax: true, sourceLinkedId: `mp-${nowId}-2` },
        { id: `tx-${nowId}-3`, date: "01/10/2026", code: "263", designation: "263 PAIE", reference: "00003000 50", credit: net, debit: 0, manualTax: 0, autoTax: true, sourceLinkedId: `mp-${nowId}-3` },
      ],
    };
    await onSaveClient(newClient);
    onSelectClient(newClient.id);
  };

  const handleSave = async () => {
    await onSaveClient({ ...draft, updatedAt: new Date().toISOString() });
    setSavedNotice("Saved across Payslips & CCP");
    setTimeout(() => setSavedNotice(""), 2500);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Client List Sidebar */}
      <div className="lg:col-span-4 bg-white rounded-lg border border-stone-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between">
          <h3 className="font-semibold text-zinc-900 text-xs uppercase tracking-wider">
            Client Dossiers ({clients.length})
          </h3>
          <button
            onClick={createNewClient}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition"
          >
            <Plus className="w-3.5 h-3.5" /> New Client
          </button>
        </div>

        <div className="divide-y divide-stone-100">
          {clients.map((c) => {
            const months = ensureClientMonthlyPayslips(c);
            const bank = calculateBankStatement(c.ccpOpeningBalance, c.ccpTransactions);
            const selected = c.id === activeClientId;
            return (
              <div
                key={c.id}
                onClick={() => onSelectClient(c.id)}
                className={`px-4 py-3 cursor-pointer transition flex items-start justify-between border-l-2 ${
                  selected
                    ? "border-l-zinc-900 bg-stone-50"
                    : "border-l-transparent hover:bg-stone-50/60"
                }`}
              >
                <div className="space-y-1">
                  <div className="font-semibold text-sm text-zinc-900">
                    {c.lastName} {c.firstName}
                  </div>
                  <div className="text-xs text-zinc-500">
                    CCP {c.ccpAccountNumber}/{c.ccpKey} · {c.jobTitleFr}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-zinc-500 pt-0.5">
                    <span>{months.length} payslips</span>
                    <span>·</span>
                    <span className="text-zinc-800 font-semibold">
                      {formatSpacedNumber(bank.closingBalance, true)} DA
                    </span>
                  </div>
                </div>
                {clients.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void onDeleteClient(c.id);
                    }}
                    className="p-1 text-zinc-400 hover:text-rose-600 transition"
                    title="Delete client"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Profile Detail Editor */}
      <div className="lg:col-span-8 bg-white rounded-lg border border-stone-200">
        <div className="px-4 sm:px-5 py-3.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-zinc-900 text-sm">
              Client Profile — {draft.lastName} {draft.firstName}
            </h3>
            <p className="text-xs text-zinc-500">
              Identity, employment, and CCP header fields sync directly across templates.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {savedNotice && (
              <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> {savedNotice}
              </span>
            )}
            <button
              onClick={handleSave}
              className="px-3.5 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition"
            >
              Save Profile
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2.5">
              Identity &amp; CCP Account
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={LABEL_CLS}>Last Name</label>
                <input value={draft.lastName} onChange={(e) => setDraft({ ...draft, lastName: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>First Name</label>
                <input value={draft.firstName} onChange={(e) => setDraft({ ...draft, firstName: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>CCP Account &amp; Clé</label>
                <div className="flex gap-1.5 mt-1">
                  <input value={draft.ccpAccountNumber} onChange={(e) => setDraft({ ...draft, ccpAccountNumber: e.target.value })} className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md font-mono focus:outline-none focus:border-zinc-500" />
                  <input value={draft.ccpKey} onChange={(e) => setDraft({ ...draft, ccpKey: e.target.value })} className="w-14 px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-md font-mono text-center focus:outline-none focus:border-zinc-500" />
                </div>
              </div>

              <div>
                <label className={LABEL_CLS}>Address (CCP Line 1)</label>
                <input value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Commune (CCP Line 2)</label>
                <input value={draft.commune} onChange={(e) => setDraft({ ...draft, commune: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Postal Code &amp; City (CCP Line 3)</label>
                <input value={draft.postalCityLine ?? `18026 ${draft.address}`} onChange={(e) => setDraft({ ...draft, postalCityLine: e.target.value })} className={INPUT_CLS} />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-stone-100">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2.5">
              Employment &amp; Payroll Header
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Employer (Header Line 1)</label>
                <input value={draft.employerNameFr} onChange={(e) => setDraft({ ...draft, employerNameFr: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>N° Employeur</label>
                <input value={draft.employerNumber} onChange={(e) => setDraft({ ...draft, employerNumber: e.target.value })} className={`${INPUT_CLS} font-mono`} />
              </div>

              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Department (Header Line 2)</label>
                <input value={draft.employerDepartmentFr} onChange={(e) => setDraft({ ...draft, employerDepartmentFr: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Matricule</label>
                <input value={draft.matricule} onChange={(e) => setDraft({ ...draft, matricule: e.target.value })} className={`${INPUT_CLS} font-mono`} />
              </div>

              <div>
                <label className={LABEL_CLS}>Fonction / Job Title</label>
                <input value={draft.jobTitleFr} onChange={(e) => setDraft({ ...draft, jobTitleFr: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Affectation</label>
                <input value={draft.affectation} onChange={(e) => setDraft({ ...draft, affectation: e.target.value })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Date d&apos;entrée</label>
                <input type="date" value={draft.hireDate} onChange={(e) => setDraft({ ...draft, hireDate: e.target.value })} className={INPUT_CLS} />
              </div>

              <div>
                <label className={LABEL_CLS}>N° Sécurité Sociale (SS)</label>
                <input value={draft.ssNumber} onChange={(e) => setDraft({ ...draft, ssNumber: e.target.value })} className={`${INPUT_CLS} font-mono`} />
              </div>
              <div>
                <label className={LABEL_CLS}>Categ/Sec &amp; Échelon</label>
                <div className="flex gap-1.5 mt-1">
                  <input value={draft.categorySection} onChange={(e) => setDraft({ ...draft, categorySection: e.target.value })} className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-md focus:outline-none focus:border-zinc-500" />
                  <input type="number" value={draft.echelon} onChange={(e) => setDraft({ ...draft, echelon: Number(e.target.value) || 0 })} className="w-16 px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-md font-mono focus:outline-none focus:border-zinc-500" />
                </div>
              </div>
              <div>
                <label className={LABEL_CLS}>Indice</label>
                <input type="number" value={draft.indice} onChange={(e) => setDraft({ ...draft, indice: Number(e.target.value) || 0 })} className={`${INPUT_CLS} font-mono`} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
