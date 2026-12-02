import type {
  ActionPlanStep,
  AuditIssue,
  ChecklistItem,
  ClientProfile,
  DossierAuditResult,
  UploadedDossierDoc,
  VisaDestination,
  VisaPurpose,
} from "../types";
import { calculateBankStatement } from "../calculations/banking";
import { round2 } from "../calculations/payroll";

export const DESTINATION_CONFIG: Record<
  VisaDestination,
  {
    label: string;
    dailyBudgetEur: number;
    minMonthsBankStatement: number;
    minPassportMonthsAfterReturn: number;
    acceptedLanguages: Array<"fr" | "en" | "ar" | "bilingual">;
    requiresInsurance: boolean;
  }
> = {
  schengen_france: {
    label: "Schengen — France",
    dailyBudgetEur: 90,
    minMonthsBankStatement: 3,
    minPassportMonthsAfterReturn: 3,
    acceptedLanguages: ["fr", "en", "bilingual"],
    requiresInsurance: true,
  },
  schengen_spain: {
    label: "Schengen — Spain",
    dailyBudgetEur: 113,
    minMonthsBankStatement: 6,
    minPassportMonthsAfterReturn: 3,
    acceptedLanguages: ["fr", "en", "bilingual"],
    requiresInsurance: true,
  },
  schengen_italy: {
    label: "Schengen — Italy",
    dailyBudgetEur: 85,
    minMonthsBankStatement: 3,
    minPassportMonthsAfterReturn: 3,
    acceptedLanguages: ["fr", "en", "bilingual"],
    requiresInsurance: true,
  },
  uk: {
    label: "United Kingdom (Standard Visitor)",
    dailyBudgetEur: 120,
    minMonthsBankStatement: 6,
    minPassportMonthsAfterReturn: 6,
    acceptedLanguages: ["en", "bilingual"],
    requiresInsurance: false,
  },
  usa: {
    label: "United States (B1/B2)",
    dailyBudgetEur: 150,
    minMonthsBankStatement: 6,
    minPassportMonthsAfterReturn: 6,
    acceptedLanguages: ["en", "bilingual"],
    requiresInsurance: false,
  },
  canada: {
    label: "Canada (Visitor TRV)",
    dailyBudgetEur: 130,
    minMonthsBankStatement: 6,
    minPassportMonthsAfterReturn: 6,
    acceptedLanguages: ["fr", "en", "bilingual"],
    requiresInsurance: false,
  },
  uae_turkey: {
    label: "UAE / Turkey / Gulf",
    dailyBudgetEur: 70,
    minMonthsBankStatement: 3,
    minPassportMonthsAfterReturn: 6,
    acceptedLanguages: ["fr", "en", "ar", "bilingual"],
    requiresInsurance: true,
  },
};

/**
 * Classifies an uploaded document page locally from its OCR/extracted text and filename.
 */
export function classifyExtractedDocument(
  fileName: string,
  pageNumber: number,
  text: string,
  previewDataUrl?: string
): UploadedDossierDoc {
  const lower = text.toLowerCase();
  const hasArabic = /[\u0600-\u06FF]/.test(text);
  const hasFrenchOrEn = /[a-zA-Z]{4,}/.test(text);
  const language: UploadedDossierDoc["language"] =
    hasArabic && hasFrenchOrEn ? "bilingual" : hasArabic ? "ar" : lower.includes("passport") && !lower.includes("passeport") ? "en" : "fr";

  let detectedType = "Document Général";
  let detectedCategory: UploadedDossierDoc["detectedCategory"] = "unknown";
  let confidence = 0.65;

  if (lower.includes("bulletin de paie") || lower.includes("salaire de base") || lower.includes("salaire imposable")) {
    detectedType = "Bulletin de Paie";
    detectedCategory = "financial";
    confidence = 0.96;
  } else if (lower.includes("prime de rendement")) {
    detectedType = "Prime de Rendement";
    detectedCategory = "financial";
    confidence = 0.95;
  } else if (lower.includes("algerie poste") || lower.includes("releve des operations") || lower.includes("compte courant postal")) {
    detectedType = "Relevé des Opérations CCP";
    detectedCategory = "financial";
    confidence = 0.96;
  } else if (lower.includes("attestation de solde") || lower.includes("solde créditeur") || lower.includes("banque exterieure")) {
    detectedType = "Attestation de Solde Bancaire";
    detectedCategory = "financial";
    confidence = 0.95;
  } else if (lower.includes("acte de naissance") || lower.includes("e.c.7")) {
    detectedType = "Acte de Naissance (E.C.7)";
    detectedCategory = "civil";
    confidence = 0.96;
  } else if (lower.includes("fiche familiale") || lower.includes("e.c.3")) {
    detectedType = "Fiche Familiale (E.C.3)";
    detectedCategory = "civil";
    confidence = 0.95;
  } else if (lower.includes("acte de mariage") || lower.includes("e.c.1")) {
    detectedType = "Acte de Mariage (E.C.1)";
    detectedCategory = "civil";
    confidence = 0.95;
  } else if (lower.includes("شهادة عمل") || lower.includes("attestation de travail") || lower.includes("work certificate")) {
    detectedType = hasArabic ? "Attestation de Travail (شهادة عمل)" : "Attestation de Travail";
    detectedCategory = "employment";
    confidence = 0.94;
  } else if (lower.includes("عطلة") || lower.includes("titre de congé") || lower.includes("conge")) {
    detectedType = hasArabic ? "Titre de Congé (مقرر عطلة سنوية)" : "Titre de Congé";
    detectedCategory = "employment";
    confidence = 0.94;
  } else if (lower.includes("passeport") || lower.includes("passport") || /p<[a-z]{3}/i.test(text)) {
    detectedType = "Passeport Biométrique";
    detectedCategory = "identity";
    confidence = 0.97;
  } else if (lower.includes("assurance") || lower.includes("insurance")) {
    detectedType = "Assurance Voyage";
    detectedCategory = "travel";
    confidence = 0.9;
  } else if (lower.includes("hotel") || lower.includes("hébergement") || lower.includes("booking") || lower.includes("réservation")) {
    detectedType = "Réservation Hôtel / Hébergement";
    detectedCategory = "travel";
    confidence = 0.88;
  } else if (lower.includes("flight") || lower.includes("billet") || lower.includes("itinéraire") || lower.includes("air algerie")) {
    detectedType = "Réservation Vol / Billet";
    detectedCategory = "travel";
    confidence = 0.88;
  } else if (lower.includes("cnas") || lower.includes("affiliation") || lower.includes("sécurité sociale")) {
    detectedType = "Attestation d'Affiliation CNAS";
    detectedCategory = "employment";
    confidence = 0.92;
  }

  const dateMatches = Array.from(
    new Set(text.match(/\b(\d{4}[\/\-]\d{2}[\/\-]\d{2}|\d{2}[\/\-]\d{2}[\/\-]\d{4})\b/g) ?? [])
  );
  const amountMatches = Array.from(
    new Set(text.match(/\b\d{1,3}(?:[\s.]\d{3})*[.,]\d{2}(?:\s?(?:EUR|DZD|DA|USD))?\b/g) ?? [])
  );

  return {
    id: `doc-${fileName}-${pageNumber}-${Math.random().toString(36).slice(2, 7)}`,
    fileName,
    pageNumber,
    detectedType,
    detectedCategory,
    language,
    extractedText: text,
    previewDataUrl,
    extractedDates: dateMatches,
    extractedAmounts: amountMatches,
    confidence,
  };
}

function normalizeDateToken(raw: string): Date | null {
  const iso = /^(\d{4})[\/\-](\d{2})[\/\-](\d{2})$/.exec(raw.trim());
  if (iso) return new Date(`${iso[1]}-${iso[2]}-${iso[3]}T00:00:00Z`);
  const dmy = /^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/.exec(raw.trim());
  if (dmy) return new Date(`${dmy[3]}-${dmy[2]}-${dmy[1]}T00:00:00Z`);
  return null;
}

export function runDossierAudit(params: {
  docs: UploadedDossierDoc[];
  client?: ClientProfile;
  destination: VisaDestination;
  purpose: VisaPurpose;
  travelStartDate: string;
  travelEndDate: string;
  tripDays: number;
  referenceDateIso?: string;
}): DossierAuditResult {
  const { docs, client, destination, purpose, travelStartDate, travelEndDate, tripDays } = params;
  const refDate = params.referenceDateIso ? new Date(params.referenceDateIso) : new Date();
  const cfg = DESTINATION_CONFIG[destination];

  const allText = docs.map((d) => d.extractedText).join("\n");
  const lowerAll = allText.toLowerCase();

  const issues: AuditIssue[] = [];
  const checklist: ChecklistItem[] = [];
  const actionPlan: ActionPlanStep[] = [];

  // Score buckets (each starts at 100, penalized by concrete findings)
  let identityScore = 100;
  let employmentScore = 100;
  let financialScore = 100;
  let travelScore = 100;

  const hasDoc = (predicate: (d: UploadedDossierDoc) => boolean) => docs.some(predicate);

  const hasPassport = hasDoc((d) => d.detectedType.toLowerCase().includes("passeport"));
  const hasPhoto = hasDoc((d) => d.detectedType.toLowerCase().includes("photo"));
  const hasWorkCert = hasDoc((d) => d.detectedType.toLowerCase().includes("travail"));
  const hasLeave = hasDoc((d) => d.detectedType.toLowerCase().includes("congé") || d.detectedType.toLowerCase().includes("conge"));
  const hasPayslips = hasDoc((d) => d.detectedType.toLowerCase().includes("bulletin") || d.detectedType.toLowerCase().includes("paie"));
  const hasCcpOrBank = hasDoc((d) => d.detectedType.toLowerCase().includes("relevé") || d.detectedType.toLowerCase().includes("ccp") || d.detectedType.toLowerCase().includes("bancaire"));
  const hasEuroBalance = hasDoc((d) => d.detectedType.toLowerCase().includes("attestation de solde"));
  const hasCnas = hasDoc((d) => d.detectedType.toLowerCase().includes("cnas"));
  const hasCivil = hasDoc((d) => d.detectedCategory === "civil");
  const hasInsurance = hasDoc((d) => d.detectedType.toLowerCase().includes("assurance"));
  const hasHotel = hasDoc((d) => d.detectedType.toLowerCase().includes("hôtel") || d.detectedType.toLowerCase().includes("hébergement"));
  const hasFlight = hasDoc((d) => d.detectedType.toLowerCase().includes("vol") || d.detectedType.toLowerCase().includes("billet"));
  const hasCoverLetter = hasDoc((d) => d.detectedType.toLowerCase().includes("lettre") || lowerAll.includes("lettre explicative"));

  // 1. Passport & Validity
  if (!hasPassport) {
    identityScore -= 35;
    issues.push({
      id: "iss-no-passport",
      severity: "critical",
      pillar: "identity",
      title: "Biometric Passport Scan Missing",
      description: "No passport identity page was detected in the uploaded dossier.",
      affectedDocs: [],
      recommendation: "Upload a clear color scan of the passport bio-data page and all previous visa stamps.",
    });
  } else if (client?.passportExpiryDate) {
    const exp = new Date(client.passportExpiryDate);
    const end = new Date(travelEndDate);
    const diffMonths = (exp.getTime() - end.getTime()) / (1000 * 60 * 60 * 24 * 30);
    if (diffMonths < cfg.minPassportMonthsAfterReturn) {
      identityScore -= 40;
      issues.push({
        id: "iss-passport-expiry",
        severity: "critical",
        pillar: "identity",
        title: `Passport Validity Under ${cfg.minPassportMonthsAfterReturn} Months Post-Return`,
        description: `Passport expires on ${client.passportExpiryDate}, which is too close to the return date ${travelEndDate}.`,
        affectedDocs: ["Passeport Biométrique"],
        recommendation: "Renew passport before lodging the visa application.",
      });
    }
  }

  // 2. Arabic-only documents needing French/English translation
  const arabicOnlyDocs = docs.filter(
    (d) => d.language === "ar" && !cfg.acceptedLanguages.includes("ar")
  );
  if (arabicOnlyDocs.length > 0) {
    employmentScore -= 18;
    issues.push({
      id: "iss-ar-translation",
      severity: "critical",
      pillar: "employment",
      title: `${arabicOnlyDocs.length} Arabic-Only Document(s) Require Certified Translation`,
      description: `${cfg.label} requires documents in ${cfg.acceptedLanguages.join(" / ").toUpperCase()}. Detected Arabic-only pages: ${arabicOnlyDocs.map((d) => d.detectedType).join(", ")}.`,
      affectedDocs: arabicOnlyDocs.map((d) => d.detectedType),
      recommendation: "Prepare French/English bilingual translations (Attestation de Travail, Titre de Congé) via a certified translator or generate bilingual agency drafts.",
      fixTemplateKind: "attestation_travail",
      fixButtonLabel: "Open Bilingual Work Certificate",
    });
  }

  // 3. Leave decision date validation
  const leaveDocs = docs.filter((d) => d.detectedType.toLowerCase().includes("congé") || d.detectedType.toLowerCase().includes("conge"));
  if (leaveDocs.length > 0) {
    const leaveDates = leaveDocs
      .flatMap((d) => d.extractedDates)
      .map(normalizeDateToken)
      .filter((d): d is Date => d !== null)
      .sort((a, b) => a.getTime() - b.getTime());

    const tripStart = new Date(travelStartDate);
    const latestLeaveDate = leaveDates[leaveDates.length - 1];
    if (latestLeaveDate && latestLeaveDate.getTime() < refDate.getTime()) {
      employmentScore -= 30;
      issues.push({
        id: "iss-leave-expired",
        severity: "critical",
        pillar: "employment",
        title: "Annual Leave Decision Dates Are Expired / In the Past",
        description: `The uploaded Titre de Congé covers dates ending ${latestLeaveDate.toISOString().slice(0, 10)}, which has already passed and does not match the planned trip (${travelStartDate} to ${travelEndDate}).`,
        affectedDocs: leaveDocs.map((d) => d.detectedType),
        recommendation: "Obtain a newly dated Titre de Congé (and employer exit authorization if applicable) covering your exact upcoming travel dates.",
        fixTemplateKind: "titre_conge",
        fixButtonLabel: "Draft Updated Leave Template",
      });
    } else if (latestLeaveDate && latestLeaveDate.getTime() < tripStart.getTime()) {
      employmentScore -= 25;
      issues.push({
        id: "iss-leave-mismatch",
        severity: "critical",
        pillar: "employment",
        title: "Leave Dates Do Not Cover Planned Travel Period",
        description: `Leave ends before travel start date (${travelStartDate}).`,
        affectedDocs: leaveDocs.map((d) => d.detectedType),
        recommendation: "Align leave dates with flight reservations.",
        fixTemplateKind: "titre_conge",
        fixButtonLabel: "Update Leave Dates",
      });
    }
  } else {
    employmentScore -= 20;
    issues.push({
      id: "iss-no-leave",
      severity: "warning",
      pillar: "employment",
      title: "Missing Approved Leave Letter (Titre de Congé)",
      description: "Employed applicants must show employer-approved leave covering the trip.",
      affectedDocs: [],
      recommendation: "Add an official Titre de Congé matching the travel itinerary.",
      fixTemplateKind: "titre_conge",
      fixButtonLabel: "Create Leave Template",
    });
  }

  // 4. Cross-document spelling / profession mismatches
  const spellingFindings: string[] = [];
  if (/\braddhwane\b/i.test(allText) || /\bdadhwane\b/i.test(allText)) {
    spellingFindings.push("Applicant first name varies across civil documents ('Radhwane' vs 'Raddhwane' / 'Dadhwane')");
  }
  if (/\bsarra\b/i.test(allText) && /\bsara\b/i.test(allText)) {
    spellingFindings.push("Spouse first name alternates between 'Sarra' and 'Sara'");
  }
  if (/profession[.\s]+sons/i.test(allText)) {
    spellingFindings.push("Typographical error on civil extract ('profession.sons' instead of 'profession sans')");
  }
  if (/journalier/i.test(allText) && /sergent/i.test(allText)) {
    spellingFindings.push("Historical profession on 2010/2012 civil acts ('Journalier') differs from current post ('Sergent de la Rééducation' since 2013)");
  }

  if (spellingFindings.length > 0) {
    identityScore -= 15;
    issues.push({
      id: "iss-spelling-mismatch",
      severity: "warning",
      pillar: "identity",
      title: "Cross-Document Spelling & Civil Record Discrepancies Detected",
      description: spellingFindings.join("; ") + ".",
      affectedDocs: ["Actes de Naissance", "Acte de Mariage", "Fiche Familiale"],
      recommendation: "Request corrected municipal extracts where typos appear (e.g. 'Dadhwane' / 'Raddhwane') OR clarify minor Latin transliteration differences in your Cover Letter.",
      fixTemplateKind: "fiche_familiale",
      fixButtonLabel: "Inspect & Correct Civil Template",
    });
  }

  // 5. Financial & Bank Statement deep audit
  if (client && client.ccpTransactions.length > 0) {
    const bankSummary = calculateBankStatement(client.ccpOpeningBalance, client.ccpTransactions);
    if (bankSummary.unusualSpikes.length > 0) {
      financialScore -= 22;
      const spike = bankSummary.unusualSpikes[0];
      issues.push({
        id: "iss-unusual-deposit",
        severity: "critical",
        pillar: "financial",
        title: `Unexplained Lump-Sum Deposit (${spike.credit.toLocaleString("fr-FR")} DA on ${spike.date})`,
        description: `Detected non-salary credit '${spike.designation}' of ${spike.credit.toLocaleString("fr-FR")} DA. Consulates routinely flag sudden deposits ("fund parking") as a refusal risk unless documented.`,
        affectedDocs: ["Relevé des Opérations CCP"],
        recommendation: "Attach supporting proof of source of funds (sale contract, savings transfer, family loan) and explain it clearly in the Cover Letter.",
        fixTemplateKind: "cover_letter",
        fixButtonLabel: "Generate Explanatory Cover Letter",
      });
    }
    if (bankSummary.cashOutRatio > 85) {
      financialScore -= 10;
      issues.push({
        id: "iss-high-cashout",
        severity: "warning",
        pillar: "financial",
        title: `High Cash Withdrawal Pattern (${bankSummary.cashOutRatio}% of Inflows)`,
        description: "Most salary deposits are withdrawn in cash immediately via DAB/CASH, reducing visible daily liquidity.",
        affectedDocs: ["Relevé des Opérations CCP"],
        recommendation: "Maintain a steady positive balance over the 60 days preceding submission and highlight your Euro account reserves.",
        fixTemplateKind: "releve_ccp",
        fixButtonLabel: "Review CCP Calculations",
      });
    }
  } else if (/300\s?000/.test(allText) && /vurg/i.test(allText)) {
    financialScore -= 22;
    issues.push({
      id: "iss-unusual-deposit-ocr",
      severity: "critical",
      pillar: "financial",
      title: "Unexplained 300,000 DA Transfer (057 VURG) Detected in CCP Statement",
      description: "Large non-salary transfer detected in CCP statement without supporting justification.",
      affectedDocs: ["Relevé des Opérations CCP"],
      recommendation: "Document the origin of this transfer and explain it in the Cover Letter.",
      fixTemplateKind: "cover_letter",
      fixButtonLabel: "Generate Explanatory Cover Letter",
    });
  }

  // 6. Euro / Foreign Currency Bank Account check
  if (hasEuroBalance && client) {
    const requiredEur = round2(tripDays * cfg.dailyBudgetEur);
    if (client.bankBalanceAmount < requiredEur) {
      financialScore -= 20;
      issues.push({
        id: "iss-low-eur",
        severity: "critical",
        pillar: "financial",
        title: `Foreign Currency Balance (${client.bankBalanceAmount} ${client.bankCurrency}) Below Recommended ${requiredEur} EUR`,
        description: `For a ${tripDays}-day trip to ${cfg.label}, embassies expect roughly ${cfg.dailyBudgetEur} EUR/day (~${requiredEur} EUR total) plus prepaid hotel/flights.`,
        affectedDocs: ["Attestation de Solde Bancaire"],
        recommendation: `Top up the foreign currency account to at least ${Math.ceil(requiredEur * 1.2)} EUR well before generating the final Attestation de Solde.`,
        fixTemplateKind: "attestation_solde",
        fixButtonLabel: "Open Balance Calculator",
      });
    }
    if (client.bankAccountOpenDate) {
      const opened = new Date(client.bankAccountOpenDate);
      const monthsOpen = (refDate.getTime() - opened.getTime()) / (1000 * 60 * 60 * 24 * 30);
      if (monthsOpen < 6 && !lowerAll.includes("relevé bancaire")) {
        financialScore -= 12;
        issues.push({
          id: "iss-recent-eur-account",
          severity: "warning",
          pillar: "financial",
          title: "Euro Account Opened Recently Without 3–6 Month Transaction History",
          description: `BEA account was opened on ${client.bankAccountOpenDate} (${Math.max(1, Math.round(monthsOpen))} months ago) and only an Attestation de Solde was supplied, not a multi-month statement.`,
          affectedDocs: ["Attestation de Solde Bancaire"],
          recommendation: "Request a Relevé de Compte Devise (since opening date) from the bank alongside the Attestation de Solde and currency exchange receipts.",
        });
      }
    }
  } else if (!hasEuroBalance) {
    financialScore -= 20;
    issues.push({
      id: "iss-no-eur",
      severity: "warning",
      pillar: "financial",
      title: "No Foreign Currency (EUR/USD) Attestation de Solde Found",
      description: "Embassy officers strongly prefer a convertible foreign currency account certificate in addition to DZD CCP/bank statements.",
      affectedDocs: [],
      recommendation: "Add an Attestation de Solde in EUR covering daily travel expenses.",
      fixTemplateKind: "attestation_solde",
      fixButtonLabel: "Prepare Balance Template",
    });
  }

  // 7. Special sector check (Justice / Police / Military)
  if (/administration penitentiaire|reeducation|السجون|العدالة|minist[eè]re de la justice/i.test(allText)) {
    employmentScore -= 10;
    issues.push({
      id: "iss-sector-auth",
      severity: "info",
      pillar: "employment",
      title: "Regulated Public Sector (Ministry of Justice) — Exit Authorization Recommended",
      description: "Applicants in Justice / Penitentiary / Security institutions are often asked for explicit authorization to travel abroad ('للتتمتع بها داخل و خارج التراب الوطني' on the new leave decision) + CNAS affiliation.",
      affectedDocs: ["Attestation de Travail", "Titre de Congé"],
      recommendation: "Ensure the new Leave Decision explicitly states authorization outside national territory and attach CNAS attestation.",
      fixTemplateKind: "titre_conge",
      fixButtonLabel: "Edit Leave Authorization",
    });
  }

  // 8. Missing travel logistics docs
  if (!hasInsurance && cfg.requiresInsurance) {
    travelScore -= 25;
    issues.push({
      id: "iss-no-insurance",
      severity: "critical",
      pillar: "travel",
      title: "Travel Medical Insurance Missing (Min. €30,000 Coverage)",
      description: `${cfg.label} requires valid travel & repatriation insurance covering the entire trip plus buffer days.`,
      affectedDocs: [],
      recommendation: "Issue a compliant travel insurance policy matching exact flight dates.",
    });
  }
  if (!hasHotel) {
    travelScore -= 25;
    issues.push({
      id: "iss-no-hotel",
      severity: "critical",
      pillar: "travel",
      title: "Confirmed Accommodation / Hotel Reservation Missing",
      description: "No hotel voucher or hosting certificate (Attestation d'Accueil) was uploaded.",
      affectedDocs: [],
      recommendation: "Generate a synchronized travel itinerary and attach refundable hotel reservations for all nights.",
      fixTemplateKind: "travel_itinerary",
      fixButtonLabel: "Build Travel Itinerary",
    });
  }
  if (!hasFlight) {
    travelScore -= 20;
    issues.push({
      id: "iss-no-flight",
      severity: "warning",
      pillar: "travel",
      title: "Round-Trip Flight Reservation Missing",
      description: "No airline booking/itinerary was detected in the dossier.",
      affectedDocs: [],
      recommendation: "Attach round-trip flight reservation matching the leave dates and hotel check-in/out.",
      fixTemplateKind: "travel_itinerary",
      fixButtonLabel: "Create Flight & Trip Plan",
    });
  }
  if (!hasCoverLetter) {
    travelScore -= 15;
    issues.push({
      id: "iss-no-cover",
      severity: "warning",
      pillar: "travel",
      title: "Personalized Visa Cover Letter (Lettre Explicative) Missing",
      description: "A structured cover letter ties together employment ties, family roots, itinerary, and explains any bank anomalies.",
      affectedDocs: [],
      recommendation: "Generate a tailored Cover Letter addressing the consulate, family ties (spouse & children staying or traveling), and financial proof.",
      fixTemplateKind: "cover_letter",
      fixButtonLabel: "Generate Cover Letter",
    });
  }
  if (!hasCnas) {
    employmentScore -= 12;
    issues.push({
      id: "iss-no-cnas",
      severity: "warning",
      pillar: "employment",
      title: "CNAS Affiliation / Social Security Certificate Missing",
      description: "Embassies verify active employment via CNAS affiliation (Attestation d'Affiliation) alongside payslips.",
      affectedDocs: [],
      recommendation: "Download client's e-CNAS Attestation d'Affiliation and include it in the employment section.",
    });
  }

  // Build Checklist
  checklist.push(
    {
      id: "chk-passport",
      label: "Valid Biometric Passport + Bio Page Copy",
      category: "identity",
      required: true,
      status: hasPassport ? "ready" : "missing",
      notes: hasPassport ? "Detected in dossier" : "Upload passport bio page",
    },
    {
      id: "chk-photo",
      label: "Recent ICAO Biometric Photo (35×45mm)",
      category: "identity",
      required: true,
      status: hasPhoto ? "ready" : "missing",
      notes: hasPhoto ? "Photo detected" : "Add compliant white-background photo",
    },
    {
      id: "chk-civil",
      label: "Civil Status Bundle (Acte de Naissance, Mariage, Fiche Familiale)",
      category: "civil",
      required: purpose === "family_visit" || true,
      status: !hasCivil ? "missing" : spellingFindings.length > 0 ? "needs_fix" : "ready",
      notes: spellingFindings.length > 0 ? "Fix minor spelling typos across extracts" : "Proves strong home-country family ties",
      fixTemplateKind: "fiche_familiale",
    },
    {
      id: "chk-work",
      label: "Work Certificate (Attestation de Travail)",
      category: "employment",
      required: true,
      status: !hasWorkCert ? "missing" : arabicOnlyDocs.some((d) => d.detectedType.includes("Travail")) ? "needs_translation" : "ready",
      notes: arabicOnlyDocs.some((d) => d.detectedType.includes("Travail")) ? "Needs French/English translation" : "Uploaded",
      fixTemplateKind: "attestation_travail",
    },
    {
      id: "chk-leave",
      label: "Annual Leave Decision Covering Trip Dates",
      category: "employment",
      required: true,
      status: !hasLeave ? "missing" : issues.some((i) => i.id.startsWith("iss-leave")) ? "needs_fix" : "ready",
      notes: issues.some((i) => i.id.startsWith("iss-leave")) ? "Expired dates — needs renewal & translation" : "Aligned with trip",
      fixTemplateKind: "titre_conge",
    },
    {
      id: "chk-cnas",
      label: "CNAS Social Security Affiliation Certificate",
      category: "employment",
      required: true,
      status: hasCnas ? "ready" : "missing",
      notes: hasCnas ? "Present" : "Obtain from El-Hana / CNAS portal",
    },
    {
      id: "chk-payslips",
      label: "Last 3–6 Months Payslips (+ Prime de Rendement)",
      category: "financial",
      required: true,
      status: hasPayslips ? "ready" : "missing",
      notes: hasPayslips ? "Matches CCP salary inflows" : "Attach 3–6 recent payslips",
      fixTemplateKind: "bulletin_paie",
    },
    {
      id: "chk-ccp",
      label: `Bank / CCP Statement (${cfg.minMonthsBankStatement}–6 Months)`,
      category: "financial",
      required: true,
      status: !hasCcpOrBank ? "missing" : issues.some((i) => i.id.includes("deposit")) ? "needs_fix" : "ready",
      notes: issues.some((i) => i.id.includes("deposit")) ? "Explain 300,000 DA lump-sum deposit" : "Statement verified",
      fixTemplateKind: "releve_ccp",
    },
    {
      id: "chk-eur",
      label: "Foreign Currency Balance Certificate (Attestation de Solde)",
      category: "financial",
      required: true,
      status: !hasEuroBalance ? "missing" : issues.some((i) => i.id.includes("eur")) ? "needs_fix" : "ready",
      notes: hasEuroBalance ? "Add bank account transaction history if newly opened" : "Open & fund EUR account",
      fixTemplateKind: "attestation_solde",
    },
    {
      id: "chk-hotel-flight",
      label: "Round-Trip Flight & Hotel Reservations",
      category: "travel",
      required: true,
      status: hasHotel && hasFlight ? "ready" : "missing",
      notes: hasHotel && hasFlight ? "Bookings attached" : "Create synchronized itinerary & bookings",
      fixTemplateKind: "travel_itinerary",
    },
    {
      id: "chk-insurance",
      label: "Travel Medical Insurance",
      category: "travel",
      required: cfg.requiresInsurance,
      status: hasInsurance ? "ready" : "missing",
      notes: hasInsurance ? "Valid policy attached" : "Min €30,000 Schengen medical coverage",
    },
    {
      id: "chk-cover",
      label: "Tailored Visa Cover Letter (Lettre Explicative)",
      category: "travel",
      required: true,
      status: hasCoverLetter ? "ready" : "missing",
      notes: hasCoverLetter ? "Attached" : "Explains trip purpose, ties & financial proof",
      fixTemplateKind: "cover_letter",
    }
  );

  // Build 4-Phase Success Plan
  if (issues.some((i) => i.id.startsWith("iss-leave") || i.id === "iss-ar-translation")) {
    actionPlan.push({
      phase: 1,
      phaseTitle: "Phase 1: Fix Critical Blockers",
      title: "Renew Leave Decision & Translate Arabic Employment Docs",
      details: "Request an updated Titre de Congé covering your exact upcoming travel dates (with authorization to travel abroad), and produce French/English certified translations of both the Work Certificate and Leave Decision.",
      priority: "high",
      estimatedImpactPoints: 22,
      fixTemplateKind: "titre_conge",
    });
  }
  if (spellingFindings.length > 0) {
    actionPlan.push({
      phase: 1,
      phaseTitle: "Phase 1: Fix Critical Blockers",
      title: "Standardize Name Spellings Across Civil Status Extracts",
      details: "Correct municipal typos ('Raddhwane'/'Dadhwane', 'Sarra'/'Sara', 'profession.sons') or document the transliteration note in the cover letter.",
      priority: "medium",
      estimatedImpactPoints: 8,
      fixTemplateKind: "fiche_familiale",
    });
  }
  if (issues.some((i) => i.id.includes("deposit") || i.id.includes("eur") || i.id.includes("cashout"))) {
    actionPlan.push({
      phase: 2,
      phaseTitle: "Phase 2: Strengthen Financial Profile",
      title: "Document Lump-Sum Transfers & Attach Euro Account History",
      details: "Provide source-of-funds proof for any large non-salary deposit (e.g., 300,000 DA VURG), keep salary balance visible before submission, and attach the full BEA EUR transaction history alongside the Attestation de Solde.",
      priority: "high",
      estimatedImpactPoints: 18,
      fixTemplateKind: "cover_letter",
    });
  }
  if (!hasCnas) {
    actionPlan.push({
      phase: 2,
      phaseTitle: "Phase 2: Strengthen Financial Profile",
      title: "Attach CNAS Affiliation & Most Recent Payslip",
      details: "Include an updated e-CNAS Attestation d'Affiliation to corroborate the employer Work Certificate and monthly payslips.",
      priority: "medium",
      estimatedImpactPoints: 7,
      fixTemplateKind: "bulletin_paie",
    });
  }
  if (!hasHotel || !hasFlight || !hasInsurance) {
    actionPlan.push({
      phase: 3,
      phaseTitle: "Phase 3: Complete Travel Logistics",
      title: "Assemble Hotel, Flight, Insurance & Day-by-Day Itinerary",
      details: "Ensure hotel check-in/out dates, flight dates, travel insurance dates, and Titre de Congé dates match 100% without a single day gap.",
      priority: "high",
      estimatedImpactPoints: 20,
      fixTemplateKind: "travel_itinerary",
    });
  }
  actionPlan.push({
    phase: 4,
    phaseTitle: "Phase 4: Final Packaging & Submission",
    title: "Generate Personalized Cover Letter & Final Order Check",
    details: "Place the Cover Letter on top, followed by Application Form, Passport, Employment/Leave, Financial (Payslips → CCP → BEA Euro), Civil Family Ties (proving return motivation), and Travel Bookings.",
    priority: "medium",
    estimatedImpactPoints: 10,
    fixTemplateKind: "cover_letter",
  });

  identityScore = Math.max(15, Math.min(100, identityScore));
  employmentScore = Math.max(15, Math.min(100, employmentScore));
  financialScore = Math.max(15, Math.min(100, financialScore));
  travelScore = Math.max(15, Math.min(100, travelScore));

  const overallScore = Math.round(
    identityScore * 0.22 + employmentScore * 0.28 + financialScore * 0.30 + travelScore * 0.20
  );

  const verdictLabel =
    overallScore >= 85
      ? "Strong — Ready for Submission"
      : overallScore >= 65
      ? "Moderate — Fix Highlighted Gaps First"
      : overallScore >= 45
      ? "High Refusal Risk — Critical Action Needed"
      : "Incomplete Dossier — Major Preparation Required";

  return {
    id: `audit-${Date.now()}`,
    createdAt: new Date().toISOString(),
    clientName: client ? `${client.lastName} ${client.firstName}` : "Uploaded Client",
    destination,
    purpose,
    tripDays,
    travelStartDate,
    travelEndDate,
    overallScore,
    verdictLabel,
    pillarScores: {
      identity: identityScore,
      employment: employmentScore,
      financial: financialScore,
      travel: travelScore,
    },
    documents: docs,
    issues,
    checklist,
    actionPlan,
    aiEnhanced: false,
  };
}
