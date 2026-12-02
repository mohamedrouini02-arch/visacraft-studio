import type { BankTransactionRow } from "./calculations/banking";
import type { PayslipInput } from "./calculations/payroll";

export type TemplateKind =
  | "bulletin_paie"
  | "prime_rendement"
  | "releve_ccp"
  | "attestation_solde"
  | "acte_naissance"
  | "acte_mariage"
  | "fiche_familiale"
  | "attestation_travail"
  | "titre_conge"
  | "cover_letter"
  | "travel_itinerary"
  | "replica_canvas";

export interface FamilyChild {
  id: string;
  firstName: string;
  lastName: string;
  sex: "M" | "F";
  birthDate: string; // YYYY-MM-DD
  birthTime: string;
  birthPlace: string;
  birthCommune: string;
  birthWilaya: string;
  actNumber: string;
  statusNote: string;
}

export interface MonthlyPayslipRecord {
  id: string;
  month: string;
  year: string;
  payDate: string; // DD/MM/YYYY matching CCP credit date
  daysWorked: number;
  input: PayslipInput;
}

export interface PrimeRecord {
  id: string;
  title: string;
  year: string;
  payDate: string; // DD/MM/YYYY matching CCP credit date
  daysWorked: number;
  baseAmount: number;
  tauxPrimePercent: number;
  ssRatePercent: number;
  irgRatePercent: number;
  monthsInPeriod: number;
}

export interface ClientProfile {
  id: string;
  updatedAt: string;
  // Identity
  lastName: string;
  firstName: string;
  arabicFullName: string;
  sex: "M" | "F";
  birthDate: string;
  birthTime: string;
  birthPlace: string;
  birthWilaya: string;
  fatherName: string;
  motherName: string;
  address: string;
  commune: string;
  daira: string;
  wilaya: string;
  postalCityLine?: string;
  phone: string;
  email: string;
  // Passport
  passportNumber: string;
  passportIssueDate: string;
  passportExpiryDate: string;
  passportAuthority: string;
  personalNumber: string;
  // Marriage & Spouse
  maritalStatus: "single" | "married" | "divorced" | "widowed";
  marriageDate: string;
  marriagePlace: string;
  marriageActNumber: string;
  spouseLastName: string;
  spouseFirstName: string;
  spouseBirthDate: string;
  spouseBirthPlace: string;
  spouseBirthWilaya: string;
  spouseFatherName: string;
  spouseMotherName: string;
  children: FamilyChild[];
  // Employment
  employerNameFr: string;
  employerDepartmentFr: string;
  employerNameAr: string;
  employerDepartmentAr: string;
  employerNumber: string;
  matricule: string;
  jobTitleFr: string;
  jobTitleAr: string;
  affectation: string;
  hireDate: string;
  categorySection: string;
  echelon: number;
  indice: number;
  ssNumber: string;
  // Financial & Connected Payroll/CCP
  ccpAccountNumber: string;
  ccpKey: string;
  ccpReconstructCode?: string;
  ccpPeriodStart?: string;
  ccpPeriodEnd?: string;
  ccpIssuedDate?: string;
  ccpReferenceSalary?: string;
  bankName: string;
  bankBranch: string;
  bankAddress: string;
  bankAccountNumber: string;
  bankAccountKey: string;
  bankAccountOpenDate: string;
  bankBalanceAmount: number;
  bankCurrency: "EUR" | "DZD" | "USD" | "GBP";
  bankBalanceDate: string;
  payslipInput: PayslipInput;
  monthlyPayslips?: MonthlyPayslipRecord[];
  primes?: PrimeRecord[];
  ccpOpeningBalance: number;
  ccpTransactions: BankTransactionRow[];
}

export type ReplicaElementType = "text" | "formula" | "table" | "badge";

export interface ReplicaElement {
  id: string;
  type: ReplicaElementType;
  name: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  text: string;
  formula?: string;
  fontSizePt: number;
  fontFamily: "serif" | "sans" | "mono" | "arabic";
  fontWeight: "normal" | "bold";
  italic?: boolean;
  color: string;
  align: "left" | "center" | "right";
  dir: "ltr" | "rtl";
  bgMask: boolean;
  bgMaskColor: string;
  borderColor?: string;
  tableRows?: string[][];
}

export interface ProtectedRegion {
  id: string;
  label: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

export interface SavedStamp {
  id: string;
  name: string;
  category: "translator" | "signature" | "official" | "header";
  imageDataUrl: string;
  aspectRatio: number;
  defaultWidthPct: number;
  createdAt: string;
}

export interface PlacedStamp {
  id: string;
  stampId: string;
  name: string;
  imageDataUrl: string;
  xPct: number;
  yPct: number;
  wPct: number;
  rotationDeg: number;
  opacity: number;
}

export interface TranslationDocument {
  id: string;
  title: string;
  sourceLang: "ar" | "fr" | "en";
  targetLang: "fr" | "en" | "ar";
  sourceFileName?: string;
  sourceImageDataUrl?: string;
  sourceExtractedText: string;
  headerCountry: string;
  headerMinistry: string;
  headerSubtitle: string;
  referenceLine: string;
  documentTitle: string;
  bodyParagraphs: string[];
  footerPlaceDate: string;
  translatorCertificationLine: string;
  placedStamps: PlacedStamp[];
  updatedAt: string;
}

export interface ReplicaTemplate {
  id: string;
  title: string;
  category: "official" | "financial" | "civil" | "travel" | "custom_replica";
  kind: TemplateKind;
  updatedAt: string;
  sourceFileName?: string;
  backgroundImageDataUrl?: string;
  stampOverlayDataUrl?: string;
  backgroundOpacity?: number;
  showMaskPatches?: boolean;
  autoPreserveColoredStamps?: boolean;
  protectedRegions?: ProtectedRegion[];
  placedStamps?: PlacedStamp[];
  elements?: ReplicaElement[];
  /** Custom data overrides for structured templates */
  structuredData?: Record<string, unknown>;
}

export type VisaDestination =
  | "schengen_france"
  | "schengen_spain"
  | "schengen_italy"
  | "uk"
  | "usa"
  | "canada"
  | "uae_turkey";

export type VisaPurpose = "tourism" | "family_visit" | "business" | "study";

export interface UploadedDossierDoc {
  id: string;
  fileName: string;
  pageNumber: number;
  detectedType: string;
  detectedCategory: "identity" | "civil" | "employment" | "financial" | "travel" | "unknown";
  language: "fr" | "ar" | "en" | "bilingual";
  extractedText: string;
  previewDataUrl?: string;
  extractedDates: string[];
  extractedAmounts: string[];
  confidence: number;
}

export interface AuditIssue {
  id: string;
  severity: "critical" | "warning" | "info";
  pillar: "identity" | "employment" | "financial" | "travel";
  title: string;
  description: string;
  affectedDocs: string[];
  recommendation: string;
  fixTemplateKind?: TemplateKind;
  fixButtonLabel?: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  category: "identity" | "civil" | "employment" | "financial" | "travel";
  required: boolean;
  status: "ready" | "needs_fix" | "needs_translation" | "missing";
  notes: string;
  fixTemplateKind?: TemplateKind;
}

export interface ActionPlanStep {
  phase: 1 | 2 | 3 | 4;
  phaseTitle: string;
  title: string;
  details: string;
  priority: "high" | "medium" | "low";
  estimatedImpactPoints: number;
  fixTemplateKind?: TemplateKind;
}

export interface DossierAuditResult {
  id: string;
  createdAt: string;
  clientName: string;
  destination: VisaDestination;
  purpose: VisaPurpose;
  tripDays: number;
  travelStartDate: string;
  travelEndDate: string;
  overallScore: number;
  verdictLabel: string;
  pillarScores: {
    identity: number;
    employment: number;
    financial: number;
    travel: number;
  };
  documents: UploadedDossierDoc[];
  issues: AuditIssue[];
  checklist: ChecklistItem[];
  actionPlan: ActionPlanStep[];
  aiEnhanced: boolean;
  aiSummary?: string;
}

export interface AppSettings {
  agencyName: string;
  agencyAddress: string;
  agencyPhone: string;
  agencyEmail: string;
  geminiApiKey: string;
  defaultCurrencyRateEurToDzd: number;
}
