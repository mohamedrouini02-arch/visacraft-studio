"use client";

import React, { useState } from "react";
import type { ClientProfile, TemplateKind } from "@/lib/types";
import { dateToCivilFrenchWords, formatIsoToFrenchDate } from "@/lib/formatters/french";
import { A4SheetWrapper } from "./A4SheetWrapper";

interface Props {
  client: ClientProfile;
  kind: Extract<TemplateKind, "acte_naissance" | "acte_mariage" | "fiche_familiale">;
}

function VerticalBarcode({ code }: { code: string }) {
  return (
    <div className="flex flex-col items-center select-none" aria-hidden>
      <div className="w-8 h-48 flex flex-col justify-between">
        {Array.from({ length: 42 }).map((_, i) => (
          <div
            key={i}
            className="bg-neutral-900 w-full"
            style={{ height: i % 3 === 0 ? "2.5px" : i % 2 === 0 ? "1.2px" : "1.8px", opacity: i % 5 === 0 ? 0.35 : 0.95 }}
          />
        ))}
      </div>
      <div className="text-[7px] font-mono tracking-widest mt-1 -rotate-90 origin-center whitespace-nowrap">
        {code}
      </div>
    </div>
  );
}

export function CivilStatusTemplates({ client, kind }: Props) {
  const [selectedPersonKey, setSelectedPersonKey] = useState<string>("applicant");
  const [issueDate, setIssueDate] = useState("28/10/2026");
  const [officerName, setOfficerName] = useState("CHENOUI Rabah");
  const [presidentName, setPresidentName] = useState("MERABTA ASSAM");
  const [showStamp, setShowStamp] = useState(true);
  const [customNote, setCustomNote] = useState("");

  // Resolve person fields for Acte de Naissance
  const person = (() => {
    if (selectedPersonKey === "applicant") {
      return {
        actNo: "1330",
        fullName: `${client.lastName}.${client.firstName}`,
        sex: client.sex === "M" ? "Masculin" : "Féminin",
        birthDate: client.birthDate,
        birthTime: client.birthTime,
        birthPlace: client.birthPlace,
        birthCommune: client.birthPlace,
        birthWilaya: client.birthWilaya,
        father: client.fatherName,
        mother: client.motherName,
        marginal:
          client.maritalStatus === "married"
            ? `Marié à ${client.marriagePlace} Le : ${formatIsoToFrenchDate(client.marriageDate)} N°:${client.marriageActNumber} Avec : ${client.spouseLastName} ${client.spouseFirstName}`
            : "",
      };
    }
    if (selectedPersonKey === "spouse") {
      return {
        actNo: "3387",
        fullName: `${client.spouseLastName}.${client.spouseFirstName}`,
        sex: "Féminin",
        birthDate: client.spouseBirthDate,
        birthTime: "01:10 du Soir",
        birthPlace: client.spouseBirthPlace,
        birthCommune: client.spouseBirthPlace,
        birthWilaya: client.spouseBirthWilaya,
        father: client.spouseFatherName,
        mother: client.spouseMotherName,
        marginal: `Mariée à ${client.marriagePlace} Le : ${formatIsoToFrenchDate(client.marriageDate)} N°: 76 Avec : ${client.lastName} ${client.firstName}`,
      };
    }
    const child = client.children.find((c) => c.id === selectedPersonKey) ?? client.children[0];
    return {
      actNo: child?.actNumber ?? "001",
      fullName: `${child?.lastName ?? client.lastName}.${child?.firstName ?? ""}`,
      sex: child?.sex === "F" ? "Féminin" : "Masculin",
      birthDate: child?.birthDate ?? "2020-01-01",
      birthTime: child?.birthTime ?? "10:00",
      birthPlace: child?.birthPlace ?? client.commune,
      birthCommune: child?.birthCommune ?? client.commune,
      birthWilaya: child?.birthWilaya ?? client.wilaya,
      father: `${client.firstName} Ben ${client.fatherName.split(" ")[0]}`,
      mother: `${client.spouseLastName} ${client.spouseFirstName}`,
      marginal: "",
    };
  })();

  if (kind === "acte_naissance") {
    return (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 print:hidden">
          <h3 className="font-semibold text-slate-900">Acte de Naissance (E.C.7)</h3>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Family Member to Fill</label>
            <select
              value={selectedPersonKey}
              onChange={(e) => setSelectedPersonKey(e.target.value)}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
            >
              <option value="applicant">Applicant: {client.lastName} {client.firstName}</option>
              {client.maritalStatus === "married" && (
                <option value="spouse">Spouse: {client.spouseLastName} {client.spouseFirstName}</option>
              )}
              {client.children.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  Child: {ch.lastName} {ch.firstName} ({ch.birthDate})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-500">Issue Date</label>
              <input value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500">Civil Officer</label>
              <input value={officerName} onChange={(e) => setOfficerName(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">P/ Le Président APC</label>
            <input value={presidentName} onChange={(e) => setPresidentName(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input type="checkbox" checked={showStamp} onChange={(e) => setShowStamp(e.target.checked)} />
            <span>Show Stamp &amp; &ldquo;VALABLE UNIQUEMENT À L&apos;ÉTRANGER&rdquo;</span>
          </label>
          <div className="p-2.5 rounded-lg bg-slate-50 text-[11px] text-slate-600">
            Auto-converted French words:<br />
            <strong className="text-slate-900">{dateToCivilFrenchWords(person.birthDate)}</strong>
          </div>
        </div>

        <div className="xl:col-span-8 overflow-x-auto pb-8">
          <A4SheetWrapper className="p-[14mm] font-sans text-[12px] relative flex flex-col justify-between">
            <div>
              <div className="text-center font-bold text-[15px] tracking-wide mb-3">
                REPUBLIQUE ALGERIENNE DEMOCRATIQUE ET POPULAIRE
              </div>

              <div className="flex justify-between items-start mb-2">
                <div className="text-[12px] leading-snug">
                  <div>Ministère de l&apos;Intérieur, des collectivités locales</div>
                  <div>et de l&apos;Aménagement du Territoire</div>
                  <div>Wilaya : ......<strong>{client.wilaya.toUpperCase()}</strong>...............</div>
                  <div>Daïra : .......<strong>{client.daira.toUpperCase()}</strong>............</div>
                  <div>Commune : ...<strong>{client.commune.toUpperCase()}</strong>............</div>
                </div>
                {showStamp && (
                  <div className="text-rose-600/80 font-bold text-center rotate-[-8deg] pr-6 pt-1 text-[14px] tracking-wide">
                    <div>VALABLE UNIQUEMENT</div>
                    <div className="mt-1">A L&apos;ÉTRANGER</div>
                  </div>
                )}
              </div>

              <div className="text-center mt-2 mb-4">
                <div className="font-bold text-[15px] tracking-wide">ACTE DE NAISSANCE</div>
                <div className="text-[12px]">( Copie intégrale (1) – Extrait (2) )</div>
                <div className="text-[8.5px] text-neutral-700">
                  Établi en langue étrangère en application de l&apos;article 127 de l&apos;ordonnance n°70-20 du 19 février 1970 relative à l&apos;état civil, modifiée et complétée
                </div>
              </div>

              <div className="grid grid-cols-12 gap-3">
                <div className="col-span-2 text-[11px] space-y-3 pt-4">
                  <div>
                    <div>Numéro de l&apos;acte</div>
                    <div className="font-bold mt-1">.{person.actNo}...............</div>
                  </div>
                  <div className="pt-20">
                    <VerticalBarcode code={`ES1000(101E)S2026${person.actNo}`} />
                  </div>
                </div>

                <div className="col-span-10 space-y-3 text-[12px]">
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    le (3) <strong>{dateToCivilFrenchWords(person.birthDate)}</strong>
                  </div>
                  <div className="grid grid-cols-2 gap-2 border-b border-dotted border-neutral-500 pb-0.5">
                    <div>à...<strong>{person.birthTime}</strong>... heures</div>
                    <div>est né(e) à .....<strong>{person.birthPlace}</strong></div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 border-b border-dotted border-neutral-500 pb-0.5">
                    <div>commune de <strong>{person.birthCommune}</strong></div>
                    <div>wilaya de <strong>{person.birthWilaya}</strong></div>
                  </div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    l....nommé (e) (4).<strong>{person.fullName}</strong>
                  </div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    du sexe <em><strong>{person.sex}</strong></em>
                  </div>
                  <div className="grid grid-cols-12 gap-2 border-b border-dotted border-neutral-500 pb-0.5">
                    <div className="col-span-7">fil....de.<strong>{person.father}</strong>...âgé de /</div>
                    <div className="col-span-5">profession./</div>
                  </div>
                  <div className="grid grid-cols-12 gap-2 border-b border-dotted border-neutral-500 pb-0.5">
                    <div className="col-span-7">et de.<strong>{person.mother}</strong>...âgée de /</div>
                    <div className="col-span-5">profession./</div>
                  </div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    domiciliés à <strong>{client.address}</strong>.......commune de <strong>{client.commune}</strong>.......wilaya de <strong>{client.wilaya}</strong>
                  </div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    dressé le <strong>{formatIsoToFrenchDate(person.birthDate)}</strong>..........à..Neuf..........heures du Matin
                  </div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    sur déclaration faité par Madame / Monsieur ...........................................
                  </div>
                  <div className="pt-3 border-b border-dotted border-neutral-500 pb-0.5">
                    lecture faite, a signé avec nous <strong>{officerName}</strong>...............officier d&apos;état civil à la commune
                  </div>
                  <div className="pt-2 space-y-2">
                    <div>
                      mentions marginales : <strong>{person.marginal || customNote}</strong>
                    </div>
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div key={i} className="border-b border-dotted border-neutral-500 h-4" />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-between items-end pt-4">
              <div className="text-[9.5px] space-y-0.5">
                <div>1 et 2 rayer les mentions inutiles</div>
                <div>3 en toutes lettres</div>
                <div>4 nom et prénom de l&apos;enfant</div>
                <div className="pt-2 font-semibold text-[11px]">Réf : E.C.7</div>
              </div>
              <div className="text-right space-y-2 relative">
                <div>
                  Fait à .<strong>{client.commune}</strong>................ Le <strong>{issueDate}</strong>...........
                </div>
                <div className="text-center pr-4">
                  <div>L&apos;officier de l&apos;état civil</div>
                  <div className="text-[10px]">(nom et prénom – qualité - signature et cachet )</div>
                </div>
                {showStamp && (
                  <div className="text-rose-600/80 font-bold text-[11px] pt-2 pr-4">
                    <div>P/ Le Président de l&apos;assemblée</div>
                    <div>populaire Communale</div>
                    <div>{presidentName}</div>
                  </div>
                )}
              </div>
            </div>
          </A4SheetWrapper>
        </div>
      </div>
    );
  }

  if (kind === "acte_mariage") {
    return (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 print:hidden">
          <h3 className="font-semibold text-slate-900">Acte de Mariage (E.C.1)</h3>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Issue Date</label>
            <input value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Civil Officer</label>
            <input value={officerName} onChange={(e) => setOfficerName(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Marginal Note</label>
            <input value={customNote} onChange={(e) => setCustomNote(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input type="checkbox" checked={showStamp} onChange={(e) => setShowStamp(e.target.checked)} />
            <span>Show Stamp &amp; Foreign Use Mark</span>
          </label>
        </div>

        <div className="xl:col-span-8 overflow-x-auto pb-8">
          <A4SheetWrapper className="p-[14mm] font-sans text-[12px] flex flex-col justify-between">
            <div>
              <div className="text-center font-bold text-[15px] mb-3">
                REPUBLIQUE ALGERIENNE DEMOCRATIQUE ET POPULAIRE
              </div>
              <div className="flex justify-between items-start mb-2">
                <div className="leading-snug">
                  <div>Ministère de l&apos;Intérieur, des collectivités locales</div>
                  <div>et de l&apos;Aménagement du Territoire</div>
                  <div>Wilaya : ...<strong>{client.wilaya.toUpperCase()}</strong></div>
                  <div>Daïra : ....<strong>{client.daira.toUpperCase()}</strong></div>
                  <div>Commune : ..<strong>{client.commune.toUpperCase()}</strong></div>
                </div>
                {showStamp && (
                  <div className="text-rose-600/80 font-bold text-center rotate-[-12deg] pr-8 text-[14px]">
                    <div>VALABLE UNIQUEMENT</div>
                    <div className="mt-1">A L&apos;ÉTRANGER</div>
                  </div>
                )}
              </div>

              <div className="text-center mt-2 mb-4">
                <div className="font-bold text-[15px]">ACTE DE MARIAGE</div>
                <div className="text-[12px]">( Copie intégrale (1) – Extrait (2) )</div>
                <div className="text-[8.5px] text-neutral-700">
                  Établi en langue étrangère en application de l&apos;article 127 de l&apos;ordonnance n°70-20 du 19 février 1970 relative à l&apos;état civil, modifiée et complétée
                </div>
              </div>

              <div className="grid grid-cols-12 gap-3">
                <div className="col-span-2 text-[11px] space-y-3 pt-4">
                  <div>Numéro de l&apos;acte</div>
                  <div className="font-bold">.{client.marriageActNumber}.............</div>
                  <div className="pt-20">
                    <VerticalBarcode code={`ES1000(101E)S2026${client.marriageActNumber}`} />
                  </div>
                </div>

                <div className="col-span-10 space-y-3">
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    le <strong>{dateToCivilFrenchWords(client.marriageDate)}</strong>
                  </div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    à..Dix............ heures...../.......à la commune de <strong>{client.marriagePlace}</strong>
                  </div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    daïra de <strong>{client.daira}</strong>.............wilaya de <strong>{client.wilaya}</strong>
                  </div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    a été transcrit à notre commune le mariage célébré le (3)..../....
                  </div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    devant le notaire....../......................entre les deux époux cités ci-dessous
                  </div>
                  <div>comparu devant nous publiquement au siège de la commune (4) :</div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    le nommé <strong>{client.lastName}.{client.firstName}</strong>
                  </div>
                  <div className="grid grid-cols-2 border-b border-dotted border-neutral-500 pb-0.5">
                    <div>profession <strong>{client.jobTitleFr}</strong></div>
                    <div>né le : <strong>{formatIsoToFrenchDate(client.birthDate)}</strong></div>
                  </div>
                  <div className="grid grid-cols-2 border-b border-dotted border-neutral-500 pb-0.5">
                    <div>à la commune de <strong>{client.birthPlace}</strong></div>
                    <div>wilaya de <strong>{client.birthWilaya}</strong></div>
                  </div>
                  <div className="grid grid-cols-2 border-b border-dotted border-neutral-500 pb-0.5">
                    <div>fils de <strong>{client.fatherName}</strong></div>
                    <div>et de <strong>{client.motherName}</strong></div>
                  </div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    et la nommée <strong>{client.spouseLastName}.{client.spouseFirstName}</strong>
                  </div>
                  <div className="grid grid-cols-2 border-b border-dotted border-neutral-500 pb-0.5">
                    <div>profession ....../......</div>
                    <div>née le : <strong>{formatIsoToFrenchDate(client.spouseBirthDate)}</strong></div>
                  </div>
                  <div className="grid grid-cols-2 border-b border-dotted border-neutral-500 pb-0.5">
                    <div>à la commune de <strong>{client.spouseBirthPlace}</strong></div>
                    <div>wilaya de <strong>{client.spouseBirthWilaya}</strong></div>
                  </div>
                  <div className="grid grid-cols-2 border-b border-dotted border-neutral-500 pb-0.5">
                    <div>fille de <strong>{client.spouseFatherName}</strong></div>
                    <div>et de <strong>{client.spouseMotherName}</strong></div>
                  </div>
                  <div className="pt-2">
                    lesquels ont déclaré publiquement vouloir se prendre pour époux, et nous avons prononcé au nom de la loi qu&apos;ils sont unis par le mariage.
                  </div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5 pt-2">
                    et nous <strong>{officerName}</strong>...........................officier de l&apos;état civil de la commune de <strong>{client.commune}</strong>
                  </div>
                  <div className="border-b border-dotted border-neutral-500 pb-0.5">
                    mentions marginales : {customNote}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-between items-end pt-4">
              <div className="text-[9.5px] space-y-0.5">
                <div>1 et 2 rayer les mentions inutiles</div>
                <div>3 extrait ou acte de mariage conclus devant le notaire</div>
                <div>4 extrait ou acte de mariage conclus devant l&apos;officier de l&apos;état civil</div>
                <div className="pt-2 font-semibold text-[11px]">Réf : E.C.1</div>
              </div>
              <div className="text-right space-y-2">
                <div>Fait à <strong>{client.commune}</strong>.............. Le <strong>{issueDate}</strong></div>
                <div className="text-center pr-4">
                  <div>L&apos;officier de l&apos;état civil</div>
                  <div className="text-[10px]">(nom et prénom – qualité - signature et cachet )</div>
                </div>
                {showStamp && (
                  <div className="text-rose-600/80 font-bold text-[11px] pt-2 pr-4">
                    <div>P/ Le Président de l&apos;assemblée</div>
                    <div>populaire Communale</div>
                    <div>{presidentName}</div>
                  </div>
                )}
              </div>
            </div>
          </A4SheetWrapper>
        </div>
      </div>
    );
  }

  // Fiche Familiale (E.C.3 - 2 Pages)
  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 print:hidden">
        <h3 className="font-semibold text-slate-900">Fiche Familiale (E.C.3 — 2 Pages)</h3>
        <p className="text-xs text-slate-600">
          Auto-synced with {client.lastName} {client.firstName}&apos;s profile ({client.children.length} children). Corrected spelling across all lines!
        </p>
        <div>
          <label className="text-[11px] font-medium text-slate-500">Issue Date</label>
          <input value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
        </div>
        <div>
          <label className="text-[11px] font-medium text-slate-500">APC President</label>
          <input value={presidentName} onChange={(e) => setPresidentName(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
        </div>
      </div>

      <div className="xl:col-span-8 space-y-6 overflow-x-auto pb-8">
        {/* Page 1 */}
        <A4SheetWrapper className="p-[12mm] font-sans text-[11.5px]">
          <div className="text-center font-bold text-[15px] mb-1">
            REPUBLIQUE ALGERIENNE DEMOCRATIQUE ET POPULAIRE
          </div>
          <div className="text-center font-bold text-[14px]">FICHE FAMILIALE DE L&apos;ÉTAT CIVIL</div>
          <div className="text-center text-[8.5px] mb-4">
            Établie en langue étrangère en application de l&apos;article 127 de l&apos;ordonnance n° 70-20 du 19 février 1970 relative à l&apos;état civil modifiée et complétée
          </div>

          <div className="border border-neutral-800">
            <div className="grid grid-cols-12 border-b border-neutral-800">
              <div className="col-span-5 p-2.5 border-r border-neutral-800 space-y-1">
                <div>Ministère de l&apos;Intérieur, des Collectivités Locales et de l&apos;Aménagement du Territoire</div>
                <div>Wilaya : <strong>{client.wilaya.toUpperCase()}</strong></div>
                <div>Daïra : <strong>{client.daira.toUpperCase()}</strong></div>
                <div>Commune : <strong>{client.commune.toUpperCase()}</strong></div>
              </div>
              <div className="col-span-7 p-2.5 text-[11px]">
                Observation : pour valoir la vie ou le non-divorce, la ou les mentions non décédé ou non divorcé devront, selon les cas, transcrites et figurées expressément dans la marge devant chaque personne concernée
              </div>
            </div>

            <div className="grid grid-cols-12 border-b border-neutral-800 min-h-[110mm]">
              <div className="col-span-5 p-3 border-r border-neutral-800 flex items-center">
                <strong>non décédé</strong>
              </div>
              <div className="col-span-7 p-3 space-y-3">
                <div>
                  <div>Nom : <strong>{client.lastName}</strong></div>
                  <div className="text-[10px] pl-10">(au complet dans l&apos;ordre de l&apos;état civil)</div>
                </div>
                <div>
                  <div>Prénom : <strong>{client.firstName}</strong></div>
                  <div className="text-[10px] pl-10">(nom de jeune fille)</div>
                </div>
                <div>Epouse (1) – veuve (2) : /</div>
                <div>
                  <div>Né (e) le : <strong>{formatIsoToFrenchDate(client.birthDate)}</strong></div>
                  <div className="text-[10px] pl-10">(le mois doit être transcrit en toutes lettres)</div>
                </div>
                <div>A : <strong>{client.birthPlace} - {client.birthWilaya}</strong></div>
                <div>Fil...(e) de : <strong>{client.fatherName}</strong></div>
                <div>Et de : <strong>{client.motherName}</strong></div>
              </div>
            </div>

            <div className="grid grid-cols-12 min-h-[45mm]">
              <div className="col-span-5 border-r border-neutral-800" />
              <div className="col-span-7 p-3 space-y-2">
                <div>Mariée (e) le : <strong>{formatIsoToFrenchDate(client.marriageDate)}</strong></div>
                <div>A : <strong>{client.marriagePlace}</strong></div>
                <div>Conjoint : <strong>{client.spouseLastName} {client.spouseFirstName}</strong></div>
                <div>Observations : <strong>non décédée non divorcée</strong></div>
              </div>
            </div>
          </div>

          <div className="mt-4 text-[10px]">
            <div>1- 2 : rayer les mentions inutiles</div>
            <div className="mt-2 font-semibold">Réf : E.C.3</div>
          </div>
        </A4SheetWrapper>

        {/* Page 2: Children Table */}
        <A4SheetWrapper className="p-[12mm] font-sans text-[11.5px]">
          <table className="w-full border-collapse border border-neutral-800 mb-8">
            <thead>
              <tr>
                <th className="border border-neutral-800 p-2 w-[18%]" rowSpan={2}>Observation</th>
                <th className="border border-neutral-800 p-2 w-[30%]" rowSpan={2}>Prénom des enfants au complet dans l&apos;ordre de l&apos;état-civil</th>
                <th className="border border-neutral-800 p-2 w-[14%]" rowSpan={2}>Sexe (mettre M ou F)</th>
                <th className="border border-neutral-800 p-1 text-center" colSpan={2}>Naissance</th>
              </tr>
              <tr>
                <th className="border border-neutral-800 p-1 w-[18%]">Date</th>
                <th className="border border-neutral-800 p-1 w-[20%]">Lieu</th>
              </tr>
            </thead>
            <tbody>
              {client.children.map((ch) => (
                <tr key={ch.id}>
                  <td className="border border-neutral-800 p-2">{ch.statusNote}</td>
                  <td className="border border-neutral-800 p-2 font-semibold">{ch.firstName}</td>
                  <td className="border border-neutral-800 p-2 text-center">{ch.sex}</td>
                  <td className="border border-neutral-800 p-2 text-center">{formatIsoToFrenchDate(ch.birthDate)}</td>
                  <td className="border border-neutral-800 p-2">{ch.birthPlace}</td>
                </tr>
              ))}
              {Array.from({ length: Math.max(0, 10 - client.children.length) }).map((_, idx) => (
                <tr key={`empty-${idx}`}>
                  <td className="border border-neutral-800 h-7" />
                  <td className="border border-neutral-800" />
                  <td className="border border-neutral-800" />
                  <td className="border border-neutral-800" />
                  <td className="border border-neutral-800" />
                </tr>
              ))}
            </tbody>
          </table>

          <div className="text-[11px] leading-relaxed mb-8">
            « Quiconque se fait délivrer indûment ou tente de se faire délivrer indûment un des documents désignés à l&apos;article 222, soit en faisant de fausses déclarations, soit en prenant un faux nom ou une fausse qualité, soit en fournissant de faux renseignements, certificats ou attestations, est puni d&apos;un emprisonnement de trois (3) mois à trois (3) ans et d&apos;une amende de cinq cents (500) à cinq mille (5.000) DA »
          </div>

          <div className="grid grid-cols-12 items-start">
            <div className="col-span-4 text-[11px]">
              <div>Certifié conforme</div>
              <div>aux pièces présentées</div>
            </div>
            <div className="col-span-8 space-y-6">
              <div className="space-y-1">
                <div>Je soussigné</div>
                <div>nom et prénom : <strong>{client.lastName} {client.firstName}</strong></div>
                <div>certifie sur l&apos;honneur l&apos;exactitude des déclarations portées sur cette fiche.</div>
              </div>
              <div className="text-right space-y-4">
                <div>Fait à <strong>{client.commune}</strong>................ le <strong>{issueDate}</strong></div>
                <div className="text-center">
                  <div>L&apos;officier de l&apos;état civil</div>
                  <div className="text-[10px]">Nom et prénom – qualité signature et cachet</div>
                  {showStamp && (
                    <div className="text-rose-600/80 font-bold text-[11px] pt-3">
                      P/ Le Président de l&apos;assemblée populaire Communale — {presidentName}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </A4SheetWrapper>
      </div>
    </div>
  );
}
