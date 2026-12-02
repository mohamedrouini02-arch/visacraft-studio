"use client";

import React, { useMemo, useRef, useState } from "react";
import { Stamp } from "lucide-react";
import type { ClientProfile, PlacedStamp, SavedStamp, TemplateKind } from "@/lib/types";
import { daysBetweenDates, formatIsoToFrenchDate, formatSpacedNumber } from "@/lib/formatters/french";
import { calculatePayslip } from "@/lib/calculations/payroll";
import { A4SheetWrapper } from "./A4SheetWrapper";

interface Props {
  client: ClientProfile;
  savedStamps?: SavedStamp[];
  kind: Extract<
    TemplateKind,
    "attestation_travail" | "titre_conge" | "cover_letter" | "travel_itinerary"
  >;
}

/** Crisp vector emblem matching Algerian Ministry header */
function AlgerianCoatEmblemSvg() {
  return (
    <svg viewBox="0 0 100 100" className="w-14 h-14 mx-auto text-neutral-800" fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="50" cy="50" r="46" strokeWidth="1.8" />
      <circle cx="50" cy="50" r="38" strokeDasharray="3 2" strokeWidth="1" />
      <path d="M50 22 C42 28, 42 40, 50 45 C58 40, 58 28, 50 22 Z" fill="currentColor" fillOpacity="0.12" />
      <path d="M35 60 A18 18 0 0 0 65 60" strokeWidth="2.4" />
      <polygon points="50,48 52.5,55 60,55 54,59.5 56,67 50,62.5 44,67 46,59.5 40,55 47.5,55" fill="currentColor" fillOpacity="0.2" />
      <path d="M22 48 C18 60, 24 74, 38 80" strokeWidth="1.5" />
      <path d="M78 48 C82 60, 76 74, 62 80" strokeWidth="1.5" />
      <text x="50" y="16" textAnchor="middle" fontSize="6.5" fill="currentColor" stroke="none" fontWeight="bold">
        الجمهورية الجزائرية
      </text>
    </svg>
  );
}

/** Crisp vector circular watermark seal centered behind Work Certificate (Page 15) */
function PrisonAdminWatermarkSvg() {
  return (
    <svg
      viewBox="0 0 400 400"
      className="w-[145mm] h-[145mm] text-neutral-300/60 select-none pointer-events-none"
      fill="none"
      stroke="currentColor"
    >
      <circle cx="200" cy="200" r="190" strokeWidth="14" strokeOpacity="0.45" />
      <circle cx="200" cy="200" r="168" strokeWidth="2" strokeOpacity="0.55" />
      <circle cx="200" cy="200" r="115" strokeWidth="2" strokeOpacity="0.5" />
      {/* Balance scales + olive motif */}
      <line x1="200" y1="118" x2="200" y2="258" strokeWidth="4" strokeOpacity="0.45" />
      <line x1="138" y1="158" x2="262" y2="158" strokeWidth="4" strokeOpacity="0.45" />
      <path d="M138 158 L118 205 L158 205 Z" fill="currentColor" fillOpacity="0.18" strokeOpacity="0.4" />
      <path d="M262 158 L242 205 L282 205 Z" fill="currentColor" fillOpacity="0.18" strokeOpacity="0.4" />
      <text x="200" y="76" textAnchor="middle" fontSize="28" fill="currentColor" stroke="none" fontWeight="bold" fillOpacity="0.55">
        وزارة العدل
      </text>
      <text x="200" y="348" textAnchor="middle" fontSize="28" fill="currentColor" stroke="none" fontWeight="bold" fillOpacity="0.55">
        إعادة الإدماج
      </text>
    </svg>
  );
}

export function EmploymentTravelTemplates({ client, savedStamps = [], kind }: Props) {
  const [lang, setLang] = useState<"ar" | "fr" | "en">("ar");
  const [docNumber, setDocNumber] = useState(kind === "titre_conge" ? "2026/116" : "2026/20");
  const [issueDate, setIssueDate] = useState("2026-10-27");
  const [issuePlace, setIssuePlace] = useState("الميلية");
  const [directorTitleAr, setDirectorTitleAr] = useState("مدير مؤسسة الوقاية الميلية");
  const [leaveStart, setLeaveStart] = useState("2026-12-15");
  const [leaveEnd, setLeaveEnd] = useState("2026-12-29");
  const [leaveYear, setLeaveYear] = useState("2026");
  const [leaveRankLineAr, setLeaveRankLineAr] = useState(
    `${client.jobTitleAr}، رقم الذاتية: ${client.matricule} بمؤسسة الوقاية الميلية`
  );
  const [showWatermark, setShowWatermark] = useState(true);
  const [placedStamps, setPlacedStamps] = useState<PlacedStamp[]>([]);
  const [selectedStampId, setSelectedStampId] = useState<string | null>(null);

  const [embassyName, setEmbassyName] = useState("Consulat Général de France");
  const [destinationCity, setDestinationCity] = useState("Paris, France");
  const [hotelName, setHotelName] = useState("Hôtel Mercure Paris Centre Tour Eiffel");
  const [flightRef, setFlightRef] = useState("Air Algérie AH1000 / AH1001");
  const [explainDeposit, setExplainDeposit] = useState(true);
  const [depositExplanation, setDepositExplanation] = useState(
    "Le virement exceptionnel de 300 000,00 DA reçu le 10/05/2026 sur mon compte CCP correspond à une épargne familiale / remboursement de prêt personnel dûment justifié, distinct de mes revenus salariaux réguliers."
  );

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const stampDragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const leaveDays = useMemo(() => daysBetweenDates(leaveStart, leaveEnd), [leaveStart, leaveEnd]);
  const payslip = useMemo(() => calculatePayslip(client.payslipInput), [client.payslipInput]);
  const selectedStamp = placedStamps.find((s) => s.id === selectedStampId) ?? null;

  const insertStamp = (s: SavedStamp) => {
    const newPlaced: PlacedStamp = {
      id: `st-${Date.now()}`,
      stampId: s.id,
      name: s.name,
      imageDataUrl: s.imageDataUrl,
      xPct: 16,
      yPct: 68,
      wPct: s.defaultWidthPct || 20,
      rotationDeg: 0,
      opacity: 1,
    };
    setPlacedStamps((prev) => [...prev, newPlaced]);
    setSelectedStampId(newPlaced.id);
  };

  const renderPlacedStamps = () =>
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
        className={`absolute cursor-move select-none z-20 ${
          s.id === selectedStampId ? "ring-2 ring-blue-500 rounded print:ring-0" : ""
        }`}
      >
        <img src={s.imageDataUrl} alt={s.name} className="w-full h-auto pointer-events-none" />
      </div>
    ));

  const StampVaultControls = () => (
    <div className="pt-2 border-t border-slate-100 space-y-2">
      <div className="text-xs font-bold text-slate-700 flex items-center gap-1">
        <Stamp className="w-3.5 h-3.5 text-blue-600" /> Stamp Vault (Exact Saved Stamps)
      </div>
      {savedStamps.length === 0 ? (
        <p className="text-[11px] text-slate-500">
          No saved stamps yet. Crop any exact stamp in <strong>Pixel Replica Studio</strong> or <strong>Translations &amp; Stamps</strong> to reuse it here cleanly.
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {savedStamps.map((s) => (
            <button
              key={s.id}
              onClick={() => insertStamp(s)}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 text-xs"
            >
              <img src={s.imageDataUrl} alt={s.name} className="w-4 h-4 object-contain" />
              <span>+ {s.name}</span>
            </button>
          ))}
        </div>
      )}
      {selectedStamp && (
        <div className="p-2 rounded-lg bg-blue-50 border border-blue-200 text-xs space-y-1.5">
          <div className="flex justify-between font-semibold text-blue-900">
            <span>{selectedStamp.name}</span>
            <button
              onClick={() => {
                setPlacedStamps((p) => p.filter((x) => x.id !== selectedStamp.id));
                setSelectedStampId(null);
              }}
              className="text-rose-600"
            >
              Remove
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[10px]">
              Size: {selectedStamp.wPct}%
              <input
                type="range"
                min={8}
                max={42}
                value={selectedStamp.wPct}
                onChange={(e) =>
                  setPlacedStamps((p) =>
                    p.map((x) => (x.id === selectedStamp.id ? { ...x, wPct: Number(e.target.value) } : x))
                  )
                }
                className="w-full"
              />
            </label>
            <label className="text-[10px]">
              Rotate: {selectedStamp.rotationDeg}°
              <input
                type="range"
                min={-25}
                max={25}
                value={selectedStamp.rotationDeg}
                onChange={(e) =>
                  setPlacedStamps((p) =>
                    p.map((x) => (x.id === selectedStamp.id ? { ...x, rotationDeg: Number(e.target.value) } : x))
                  )
                }
                className="w-full"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );

  if (kind === "attestation_travail") {
    return (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 print:hidden">
          <h3 className="font-semibold text-slate-900">Attestation de Travail / شهادة عمل</h3>
          <p className="text-xs text-slate-500">
            Clean pure-vector template matching the exact official framing, circular watermark, and typography. Languages are strictly separated.
          </p>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Document Language</label>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as "ar" | "fr" | "en")}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
            >
              <option value="ar">Arabic Original (شهادة عمل)</option>
              <option value="fr">French Standalone Document</option>
              <option value="en">English Standalone Document</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-500">Document N°</label>
              <input value={docNumber} onChange={(e) => setDocNumber(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500">Issue Date</label>
              <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
            </div>
          </div>
          {lang === "ar" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-500">مكان التحرير</label>
                  <input dir="rtl" value={issuePlace} onChange={(e) => setIssuePlace(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-500">توقيع المسؤول</label>
                  <input dir="rtl" value={directorTitleAr} onChange={(e) => setDirectorTitleAr(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input type="checkbox" checked={showWatermark} onChange={(e) => setShowWatermark(e.target.checked)} />
                <span>Show Circular Ministry Watermark</span>
              </label>
            </>
          )}
          <StampVaultControls />
        </div>

        <div className="xl:col-span-8 overflow-x-auto pb-8">
          <A4SheetWrapper className="p-[13mm] bg-white relative">
            <div
              ref={sheetRef}
              onPointerMove={(e) => {
                if (!stampDragRef.current || !sheetRef.current) return;
                const r = sheetRef.current.getBoundingClientRect();
                const nx = Math.max(0, Math.min(85, Number((stampDragRef.current.origX + ((e.clientX - stampDragRef.current.startX) / r.width) * 100).toFixed(2))));
                const ny = Math.max(0, Math.min(88, Number((stampDragRef.current.origY + ((e.clientY - stampDragRef.current.startY) / r.height) * 100).toFixed(2))));
                const id = stampDragRef.current.id;
                setPlacedStamps((p) => p.map((x) => (x.id === id ? { ...x, xPct: nx, yPct: ny } : x)));
              }}
              onPointerUp={() => {
                stampDragRef.current = null;
              }}
              className="border border-neutral-800 px-[12mm] py-[10mm] min-h-[271mm] flex flex-col justify-between relative overflow-hidden"
            >
              {lang === "ar" && showWatermark && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
                  <PrisonAdminWatermarkSvg />
                </div>
              )}

              <div className="relative z-10">
                {lang === "ar" && (
                  <div dir="rtl" className="space-y-4">
                    <div className="text-center space-y-1 font-serif">
                      <div className="text-[16px] font-semibold">الجمهورية الجزائرية الديمقراطية الشعبية</div>
                      <div className="text-[15px] font-semibold pr-16">{client.employerNameAr}</div>
                      <div className="text-[14.5px] font-semibold pr-24">
                        المديرية العامة لإدارة السجون وإعادة الإدماج
                      </div>
                      <div className="text-[14px] pr-28">{directorTitleAr}</div>
                      <div className="text-[14px] pr-36 pt-1">
                        الرقم: <span className="font-mono" dir="ltr">{docNumber}</span>
                      </div>
                    </div>

                    <div className="text-center py-6">
                      <span className="text-[40px] font-bold tracking-wide text-neutral-900">
                        شـهـادة عـمـل
                      </span>
                    </div>

                    <div className="text-[15px] leading-[2.3] space-y-1 font-serif">
                      <div>يشهد السيد/ {directorTitleAr}، الممضي أسفله:</div>
                      <div className="pr-12">
                        بأن السيد/ <strong>{client.arabicFullName}</strong>
                      </div>
                      <div>
                        تاريخ ومكان الميلاد: <strong dir="ltr">{client.birthDate.replace(/-/g, "/")}</strong> بـ {client.birthPlace} - {client.birthWilaya}
                      </div>
                      <div>
                        الرتبة ومكان العمل: <strong>{client.jobTitleAr}</strong> بمصالح المديرية العامة لإدارة السجون وإعادة الإدماج
                      </div>
                      <div>
                        تاريخ الدخول إلى الإدارة: <strong dir="ltr">{client.hireDate.replace(/-/g, "/")}</strong> إلى غاية: يومنا هذا
                      </div>
                      <div>
                        وقد سلمت له هذه الشهادة بناء على طلبه ، للإدلاء بها عند الاقتضاء وبما هو مقرر قانونا.
                      </div>
                    </div>

                    <div className="pt-8 pl-8 text-left text-[14.5px] font-serif">
                      <div>
                        حرر بـ {issuePlace} في <span dir="ltr">{issueDate.replace(/-/g, "/")}</span>
                      </div>
                      <div className="pl-6 pt-2 font-semibold">{directorTitleAr}</div>
                    </div>
                  </div>
                )}

                {lang === "fr" && (
                  <div className="space-y-5 font-serif text-[13px]">
                    <div className="text-center space-y-0.5 uppercase">
                      <div className="font-bold text-[13.5px]">REPUBLIQUE ALGERIENNE DEMOCRATIQUE ET POPULAIRE</div>
                      <div className="font-bold">{client.employerNameFr}</div>
                      <div className="text-[11px]">{client.employerDepartmentFr}</div>
                      <div className="text-left font-normal normal-case pt-3">N° : {docNumber}</div>
                    </div>
                    <div className="text-center text-[22px] font-bold tracking-wider underline py-3">
                      ATTESTATION DE TRAVAIL
                    </div>
                    <div className="leading-[1.95] space-y-2.5">
                      <p>Je soussigné, Directeur de l&apos;établissement ({client.affectation}), atteste par la présente que :</p>
                      <p>Monsieur : <strong>{client.lastName} {client.firstName}</strong></p>
                      <p>Né le : <strong>{formatIsoToFrenchDate(client.birthDate)}</strong> à {client.birthPlace} ({client.birthWilaya})</p>
                      <p>Grade / Fonction : <strong>{client.jobTitleFr}</strong> (Matricule : {client.matricule})</p>
                      <p>Est employé(e) au sein de notre administration depuis le <strong>{formatIsoToFrenchDate(client.hireDate)}</strong> jusqu&apos;à ce jour.</p>
                      <p>En foi de quoi, la présente attestation est délivrée à l&apos;intéressé(e) sur sa demande pour servir et valoir ce que de droit.</p>
                    </div>
                    <div className="text-right pt-8">
                      Fait à {client.birthPlace}, le <strong>{formatIsoToFrenchDate(issueDate)}</strong>
                    </div>
                  </div>
                )}

                {lang === "en" && (
                  <div className="space-y-5 font-serif text-[13px]">
                    <div className="text-center space-y-0.5 uppercase">
                      <div className="font-bold text-[13.5px]">PEOPLE&apos;S DEMOCRATIC REPUBLIC OF ALGERIA</div>
                      <div className="font-bold">MINISTRY OF JUSTICE</div>
                      <div className="text-[11px]">GENERAL DIRECTORATE OF PRISON ADMINISTRATION AND REINTEGRATION</div>
                      <div className="text-left font-normal normal-case pt-3">Ref N° : {docNumber}</div>
                    </div>
                    <div className="text-center text-[22px] font-bold tracking-wider underline py-3">
                      CERTIFICATE OF EMPLOYMENT
                    </div>
                    <div className="leading-[1.95] space-y-2.5">
                      <p>I, the undersigned Director of ({client.affectation}), hereby certify that:</p>
                      <p>Mr.: <strong>{client.lastName} {client.firstName}</strong></p>
                      <p>Date of Birth: <strong>{formatIsoToFrenchDate(client.birthDate)}</strong> in {client.birthPlace} ({client.birthWilaya})</p>
                      <p>Position: <strong>{client.jobTitleFr}</strong> (Employee ID: {client.matricule})</p>
                      <p>Has been employed with our institution since <strong>{formatIsoToFrenchDate(client.hireDate)}</strong> to the present date.</p>
                      <p>This certificate is issued upon request for all legal purposes.</p>
                    </div>
                    <div className="text-right pt-8">
                      Issued at {client.birthPlace}, on <strong>{formatIsoToFrenchDate(issueDate)}</strong>
                    </div>
                  </div>
                )}
              </div>

              {renderPlacedStamps()}
            </div>
          </A4SheetWrapper>
        </div>
      </div>
    );
  }

  if (kind === "titre_conge") {
    return (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 print:hidden">
          <h3 className="font-semibold text-slate-900">Titre de Congé / مقرر عطلة سنوية</h3>
          <p className="text-xs text-slate-500">
            Clean pure-vector template matching the exact official decrees, coat of arms, and leave duration math. Languages are strictly separated.
          </p>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Document Language</label>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as "ar" | "fr" | "en")}
              className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
            >
              <option value="ar">Arabic Original (مقرر عطلة سنوية)</option>
              <option value="fr">French Standalone Document</option>
              <option value="en">English Standalone Document</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-500">Leave Start</label>
              <input type="date" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500">Leave End</label>
              <input type="date" value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-blue-50 text-xs text-blue-900 font-medium">
            Auto-calculated Duration: <strong>{leaveDays} jour(s)</strong> (داخل و خارج التراب الوطني)
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-500">Decision N°</label>
              <input value={docNumber} onChange={(e) => setDocNumber(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500">Leave Year</label>
              <input value={leaveYear} onChange={(e) => setLeaveYear(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500">Issue Date</label>
              <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
            </div>
          </div>
          {lang === "ar" && (
            <div>
              <label className="text-[11px] font-medium text-slate-500">الرتبة ورقم الذاتية والمؤسسة</label>
              <input dir="rtl" value={leaveRankLineAr} onChange={(e) => setLeaveRankLineAr(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
            </div>
          )}
          <StampVaultControls />
        </div>

        <div className="xl:col-span-8 overflow-x-auto pb-8">
          <A4SheetWrapper className="p-[15mm] bg-white relative">
            <div
              ref={sheetRef}
              onPointerMove={(e) => {
                if (!stampDragRef.current || !sheetRef.current) return;
                const r = sheetRef.current.getBoundingClientRect();
                const nx = Math.max(0, Math.min(85, Number((stampDragRef.current.origX + ((e.clientX - stampDragRef.current.startX) / r.width) * 100).toFixed(2))));
                const ny = Math.max(0, Math.min(88, Number((stampDragRef.current.origY + ((e.clientY - stampDragRef.current.startY) / r.height) * 100).toFixed(2))));
                const id = stampDragRef.current.id;
                setPlacedStamps((p) => p.map((x) => (x.id === id ? { ...x, xPct: nx, yPct: ny } : x)));
              }}
              onPointerUp={() => {
                stampDragRef.current = null;
              }}
              className="min-h-[267mm] relative"
            >
              {lang === "ar" && (
                <div dir="rtl" className="space-y-3 font-serif">
                  <div className="text-center space-y-0.5">
                    <AlgerianCoatEmblemSvg />
                    <div className="text-[14.5px] font-semibold pt-1">الجمهورية الجزائرية الديمقراطية الشعبية</div>
                    <div className="text-[14.5px] font-semibold">{client.employerNameAr}</div>
                    <div className="text-[13.5px] font-semibold text-left pl-10 pt-1">
                      المديرية العامة لإدارة السجون وإعادة الإدماج
                    </div>
                    <div className="text-[13px] text-left pl-24">{directorTitleAr.replace("مدير ", "")}</div>
                    <div className="text-[13.5px] text-left pl-24 font-bold">
                      الرقم: <span dir="ltr" className="font-mono">{docNumber}</span>
                    </div>
                  </div>

                  <div className="text-center text-[17px] font-bold pt-2 pb-1">
                    مقرر عطلة سنوية
                  </div>

                  <div className="text-[12.5px] leading-[1.85] space-y-1">
                    <div className="font-semibold">إن {directorTitleAr}،</div>
                    <div>
                      - بمقتضى الأمر رقم 06-03 المؤرخ في 19 جمادي الثانية 1427 الموافق 15 يوليو سنة 2006 النموذجي لعمال المؤسسات والإدارات العمومية، المتمم .
                    </div>
                    <div>
                      - بمقتضى المرسوم التنفيذي رقم 90-99 المؤرخ في 27 مارس 1990، المتعلق بسلطة التعيين والتسيير الإداري للموظفين، أعوان الإدارات المركزية، الولايات، البلديات والمؤسسات العمومية ذات الطابع الإداري.
                    </div>
                    <div>
                      - بمقتضى المرسوم التنفيذي رقم 04-393 المؤرخ 4 ديسمبر 2004، المتضمن تنظيم المديرية العامة لإدارة السجون و إعادة الإدماج،
                    </div>
                    <div>
                      - و بمقتضى المرسوم التنفيذي رقم 167/08 المؤرخ في 03 جمادى الثانية عام 1429 الموافق 07 جوان سنة 2008، المتضمن القانون الأساسي الخاص بالموظفين المنتمين للأسلاك الخاصة بإدارة السجون، المعدل والمتمم،
                    </div>
                    <div>
                      - بناء على طلب عطلة سنوية لسنة {leaveYear}، للسيد(ة)/ <strong>{client.arabicFullName}</strong> {client.jobTitleAr} مدتها ({leaveDays}) يوما.
                    </div>
                  </div>

                  <div className="text-center text-[15px] font-bold underline py-2">
                    يقرر ما يلي
                  </div>

                  <div className="text-[13px] leading-[1.9] space-y-2">
                    <div>
                      <strong className="underline">المادة الأولى:</strong> تمنح عطلة سنوية للسيد(ة)/ <strong>{client.arabicFullName}</strong> ، {leaveRankLineAr} لمدة <strong>({leaveDays}) يوم</strong> لسنة {leaveYear} ، إبتداء من <strong dir="ltr">{leaveStart.replace(/-/g, "/")}</strong> إلى غاية <strong dir="ltr">{leaveEnd.replace(/-/g, "/")}</strong>.
                    </div>
                    <div className="text-center font-bold text-[14px] pt-2">
                      للتمتع بها داخل و خارج التراب الوطني
                    </div>
                  </div>

                  <div className="pt-8 pl-20 text-left text-[13.5px]">
                    <div>
                      حرر بـ {issuePlace} في : <span dir="ltr" className="font-mono">{issueDate.replace(/-/g, "/")}</span>
                    </div>
                    <div className="pt-2 font-semibold pl-4">{directorTitleAr}</div>
                  </div>
                </div>
              )}

              {lang === "fr" && (
                <div className="space-y-4 font-serif text-[13px]">
                  <div className="text-center uppercase space-y-0.5">
                    <div className="font-bold">REPUBLIQUE ALGERIENNE DEMOCRATIQUE ET POPULAIRE</div>
                    <div className="font-bold">{client.employerNameFr}</div>
                    <div className="text-[11px]">{client.employerDepartmentFr}</div>
                    <div className="text-left normal-case font-normal pt-2">Décision N° : {docNumber}</div>
                  </div>
                  <div className="text-center font-bold text-[17px] underline py-2">
                    DÉCISION DE CONGÉ ANNUEL (TITRE DE CONGÉ)
                  </div>
                  <div className="leading-[1.9] space-y-3">
                    <p>Vu l&apos;ordonnance n° 06-03 du 15 juillet 2006 portant statut général de la fonction publique ;</p>
                    <p>
                      <strong>Article 1er :</strong> Un congé annuel d&apos;une durée de <strong>{leaveDays} jours</strong> est accordé à Monsieur <strong>{client.lastName} {client.firstName}</strong>, {client.jobTitleFr} (Matricule {client.matricule}), à compter du <strong>{formatIsoToFrenchDate(leaveStart)}</strong> au <strong>{formatIsoToFrenchDate(leaveEnd)}</strong> inclus.
                    </p>
                    <p className="text-center font-bold pt-2">
                      Pour en jouir à l&apos;intérieur et à l&apos;extérieur du territoire national.
                    </p>
                  </div>
                  <div className="text-right pt-6">
                    Fait à {client.birthPlace}, le <strong>{formatIsoToFrenchDate(issueDate)}</strong>
                  </div>
                </div>
              )}

              {lang === "en" && (
                <div className="space-y-4 font-serif text-[13px]">
                  <div className="text-center uppercase space-y-0.5">
                    <div className="font-bold">PEOPLE&apos;S DEMOCRATIC REPUBLIC OF ALGERIA</div>
                    <div className="font-bold">MINISTRY OF JUSTICE</div>
                    <div className="text-[11px]">GENERAL DIRECTORATE OF PRISON ADMINISTRATION AND REINTEGRATION</div>
                    <div className="text-left normal-case font-normal pt-2">Decision No : {docNumber}</div>
                  </div>
                  <div className="text-center font-bold text-[17px] underline py-2">
                    ANNUAL LEAVE AUTHORIZATION
                  </div>
                  <div className="leading-[1.9] space-y-3">
                    <p>Pursuant to Ordinance No. 06-03 of July 15, 2006 governing Civil Service regulations;</p>
                    <p>
                      <strong>Article 1:</strong> Paid annual leave of <strong>{leaveDays} days</strong> is granted to Mr. <strong>{client.lastName} {client.firstName}</strong>, {client.jobTitleFr} (ID {client.matricule}), from <strong>{formatIsoToFrenchDate(leaveStart)}</strong> to <strong>{formatIsoToFrenchDate(leaveEnd)}</strong> inclusive.
                    </p>
                    <p className="text-center font-bold pt-2">
                      Authorized for travel inside and outside the national territory.
                    </p>
                  </div>
                  <div className="text-right pt-6">
                    Issued at {client.birthPlace}, on <strong>{formatIsoToFrenchDate(issueDate)}</strong>
                  </div>
                </div>
              )}

              {renderPlacedStamps()}
            </div>
          </A4SheetWrapper>
        </div>
      </div>
    );
  }

  if (kind === "cover_letter") {
    return (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 print:hidden">
          <h3 className="font-semibold text-slate-900">Personalized Cover Letter Builder</h3>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Embassy / Consulate</label>
            <input value={embassyName} onChange={(e) => setEmbassyName(e.target.value)} className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Destination City</label>
            <input value={destinationCity} onChange={(e) => setDestinationCity(e.target.value)} className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-500">Trip Start</label>
              <input type="date" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500">Trip End</label>
              <input type="date" value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Hotel / Stay</label>
            <input value={hotelName} onChange={(e) => setHotelName(e.target.value)} className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={explainDeposit} onChange={(e) => setExplainDeposit(e.target.checked)} />
            <span>Include Bank Deposit Explanation Paragraph</span>
          </label>
          {explainDeposit && (
            <textarea
              rows={4}
              value={depositExplanation}
              onChange={(e) => setDepositExplanation(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
          )}
        </div>

        <div className="xl:col-span-8 overflow-x-auto pb-8">
          <A4SheetWrapper className="p-[20mm] font-serif text-[12.5px] leading-[1.75]">
            <div className="flex justify-between mb-8">
              <div>
                <div className="font-bold uppercase">{client.lastName} {client.firstName}</div>
                <div>{client.address}, {client.commune}, {client.wilaya}</div>
                <div>Tél : {client.phone}</div>
                <div>Passeport N° : {client.passportNumber}</div>
              </div>
              <div className="text-right">
                <div>{client.commune}, le {formatIsoToFrenchDate(issueDate)}</div>
              </div>
            </div>

            <div className="mb-6">
              <div>À l&apos;attention de Monsieur/Madame le Consul</div>
              <div className="font-bold">{embassyName}</div>
            </div>

            <div className="font-bold underline mb-6">
              Objet : Lettre explicative — Demande de visa de court séjour (Tourisme) du {formatIsoToFrenchDate(leaveStart)} au {formatIsoToFrenchDate(leaveEnd)}
            </div>

            <div className="space-y-4 text-justify">
              <p>Madame, Monsieur le Consul,</p>
              <p>
                J&apos;ai l&apos;honneur de soumettre auprès de vos services ma demande de visa de court séjour afin d&apos;effectuer un séjour touristique à <strong>{destinationCity}</strong> du <strong>{formatIsoToFrenchDate(leaveStart)}</strong> au <strong>{formatIsoToFrenchDate(leaveEnd)}</strong> ({leaveDays} jours).
              </p>
              <p>
                Sur le plan professionnel, j&apos;occupe le poste stable de <strong>{client.jobTitleFr}</strong> au sein du <strong>{client.employerNameFr}</strong> ({client.affectation}) depuis le <strong>{formatIsoToFrenchDate(client.hireDate)}</strong>, avec un salaire net mensuel régulier de <strong>{formatSpacedNumber(payslip.netAPayer)} DA</strong> complété par une prime de rendement trimestrielle. Mon employeur m&apos;a officiellement accordé un congé annuel couvrant exactement la période de ce voyage (cf. Titre de Congé ci-joint).
              </p>
              <p>
                Sur le plan financier, l&apos;ensemble de mes frais de séjour et de déplacement est intégralement couvert par mes ressources personnelles : je dispose d&apos;un solde en devises de <strong>{client.bankBalanceAmount.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} {client.bankCurrency}</strong> auprès de la {client.bankName} ({client.bankBranch}), ainsi que de mon compte CCP n° {client.ccpAccountNumber}/{client.ccpKey} domiciliant mes salaires mensuels.
              </p>
              {explainDeposit && (
                <p>
                  <strong>Précision sur les mouvements bancaires :</strong> {depositExplanation}
                </p>
              )}
              <p>
                Mes attaches familiales, sociales et professionnelles en Algérie sont particulièrement solides : je suis marié à Mme {client.spouseLastName} {client.spouseFirstName} et père de {client.children.length} enfant(s) scolarisés/résidant en Algérie, et je reprendrai mon poste dès l&apos;expiration de mon congé. Mon hébergement est réservé à <strong>{hotelName}</strong> ({flightRef}).
              </p>
              <p>
                Je vous remercie par avance de l&apos;attention bienveillante que vous porterez à mon dossier et vous prie d&apos;agréer, Madame, Monsieur le Consul, l&apos;expression de ma haute considération.
              </p>
            </div>

            <div className="mt-10 text-right pr-8">
              <div className="font-bold">{client.lastName} {client.firstName}</div>
              <div className="italic text-neutral-500 mt-4">(Signature)</div>
            </div>
          </A4SheetWrapper>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 print:hidden">
        <h3 className="font-semibold text-slate-900">Travel Program &amp; Bookings</h3>
        <div>
          <label className="text-[11px] font-medium text-slate-500">Destination City</label>
          <input value={destinationCity} onChange={(e) => setDestinationCity(e.target.value)} className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[11px] font-medium text-slate-500">Arrival</label>
            <input type="date" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-500">Departure</label>
            <input type="date" value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} className="w-full mt-0.5 px-2 py-1 text-sm border border-slate-200 rounded-lg" />
          </div>
        </div>
        <div>
          <label className="text-[11px] font-medium text-slate-500">Hotel</label>
          <input value={hotelName} onChange={(e) => setHotelName(e.target.value)} className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg" />
        </div>
        <div>
          <label className="text-[11px] font-medium text-slate-500">Flight Reference</label>
          <input value={flightRef} onChange={(e) => setFlightRef(e.target.value)} className="w-full mt-0.5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg" />
        </div>
      </div>

      <div className="xl:col-span-8 overflow-x-auto pb-8">
        <A4SheetWrapper className="p-[18mm] font-sans text-[12px] space-y-6">
          <div className="border-b-2 border-slate-900 pb-4 flex justify-between items-end">
            <div>
              <div className="text-xs uppercase tracking-widest text-slate-500">Dossier Consulaire — Programme de Voyage</div>
              <h1 className="text-2xl font-bold text-slate-900 mt-1">Itinéraire Touristique : {destinationCity}</h1>
            </div>
            <div className="text-right text-xs">
              <div className="font-bold">{client.lastName} {client.firstName}</div>
              <div>Passeport : {client.passportNumber}</div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
            <div>
              <div className="text-slate-500">Dates du Séjour</div>
              <div className="font-bold">{formatIsoToFrenchDate(leaveStart)} → {formatIsoToFrenchDate(leaveEnd)} ({leaveDays} jours)</div>
            </div>
            <div>
              <div className="text-slate-500">Vols Prévus</div>
              <div className="font-bold">{flightRef}</div>
            </div>
            <div>
              <div className="text-slate-500">Hébergement</div>
              <div className="font-bold">{hotelName}</div>
            </div>
          </div>

          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2 text-left w-[18%]">Jour</th>
                <th className="border border-slate-300 p-2 text-left w-[25%]">Ville / Étape</th>
                <th className="border border-slate-300 p-2 text-left">Programme &amp; Visites</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-300 p-2 font-semibold">Jour 1 ({formatIsoToFrenchDate(leaveStart)})</td>
                <td className="border border-slate-300 p-2">Arrivée — {destinationCity}</td>
                <td className="border border-slate-300 p-2">Vol aller {flightRef}, transfert et installation à {hotelName}.</td>
              </tr>
              <tr>
                <td className="border border-slate-300 p-2 font-semibold">Jours 2 à {Math.max(2, leaveDays - 1)}</td>
                <td className="border border-slate-300 p-2">{destinationCity}</td>
                <td className="border border-slate-300 p-2">Visites culturelles, musées, quartiers historiques et découvertes locales.</td>
              </tr>
              <tr>
                <td className="border border-slate-300 p-2 font-semibold">Jour {leaveDays} ({formatIsoToFrenchDate(leaveEnd)})</td>
                <td className="border border-slate-300 p-2">Retour — Alger</td>
                <td className="border border-slate-300 p-2">Check-out de l&apos;hôtel, transfert aéroport et vol retour vers l&apos;Algérie.</td>
              </tr>
            </tbody>
          </table>

          <div className="p-3 border border-slate-300 rounded-lg text-xs space-y-1">
            <div className="font-bold">Budget Estimatif &amp; Couverture Financière</div>
            <div>Solde disponible : <strong>{client.bankBalanceAmount.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} {client.bankCurrency}</strong> (~{Math.round(client.bankBalanceAmount / Math.max(1, leaveDays))} {client.bankCurrency}/jour).</div>
            <div>Reprise de travail confirmée auprès de : {client.employerNameFr} ({client.affectation}).</div>
          </div>
        </A4SheetWrapper>
      </div>
    </div>
  );
}
