import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type {
  AppSettings,
  ClientProfile,
  DossierAuditResult,
  ReplicaTemplate,
  SavedStamp,
  TranslationDocument,
} from "../types";
import { NOURI_SAMPLE_CLIENT, RADHWANE_SAMPLE_CLIENT } from "../seed/radhwane";

export interface AgencyDatabase {
  settings: AppSettings;
  clients: ClientProfile[];
  templates: ReplicaTemplate[];
  stamps: SavedStamp[];
  translations: TranslationDocument[];
  audits: DossierAuditResult[];
}

const DATA_DIR = path.join(process.cwd(), "data");
const LOCAL_STORE_PATH = path.join(DATA_DIR, "agency-store.json");
const TMP_STORE_PATH = path.join(os.tmpdir(), "visacraft-agency-store.json");
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

export const DEFAULT_TRANSLATOR_STAMPS: SavedStamp[] = [
  {
    id: "builtin-tr-yassad-round",
    name: "YASSAD Rabeh — Sceau Rond",
    category: "translator",
    imageDataUrl: "/stamps/translator/yassad-round.png",
    aspectRatio: 1,
    defaultWidthPct: 20,
    createdAt: "2026-12-01T12:00:00Z",
  },
  {
    id: "builtin-tr-yassad-name",
    name: "YASSAD Rabeh — Cachet Traducteur",
    category: "translator",
    imageDataUrl: "/stamps/translator/yassad-name.png",
    aspectRatio: 1.76,
    defaultWidthPct: 33,
    createdAt: "2026-12-01T12:00:00Z",
  },
  {
    id: "builtin-tr-droit-blue",
    name: "Droit de Timbre Trésor (Bleu)",
    category: "official",
    imageDataUrl: "/stamps/translator/droit-timbre-blue.png",
    aspectRatio: 3.3,
    defaultWidthPct: 24,
    createdAt: "2026-12-01T12:00:00Z",
  },
  {
    id: "builtin-tr-latreche",
    name: "Maître LATRECHE — Traducteur + Signature",
    category: "signature",
    imageDataUrl: "/stamps/translator/latreche-translator.png",
    aspectRatio: 2.38,
    defaultWidthPct: 38,
    createdAt: "2026-12-01T12:00:00Z",
  },
  {
    id: "builtin-tr-conforme",
    name: "Traduction Conforme (Rouge)",
    category: "official",
    imageDataUrl: "/stamps/translator/traduction-conforme.png",
    aspectRatio: 1.07,
    defaultWidthPct: 21,
    createdAt: "2026-12-01T12:00:00Z",
  },
  {
    id: "builtin-tr-etranger",
    name: "Valable à l'Étranger (Rouge)",
    category: "official",
    imageDataUrl: "/stamps/translator/valable-etranger.png",
    aspectRatio: 1.25,
    defaultWidthPct: 20,
    createdAt: "2026-12-01T12:00:00Z",
  },
  {
    id: "builtin-tr-arab-de",
    name: "Me ARAB Youcef — Traducteur (DE/FR/AR)",
    category: "translator",
    imageDataUrl: "/stamps/translator/arab-youcef-de.png",
    aspectRatio: 1.54,
    defaultWidthPct: 38,
    createdAt: "2026-12-01T12:00:00Z",
  },
  {
    id: "builtin-tr-droit-red",
    name: "Droit de Timbre Payé sur État (Rouge)",
    category: "official",
    imageDataUrl: "/stamps/translator/droit-timbre-red.png",
    aspectRatio: 1.24,
    defaultWidthPct: 19,
    createdAt: "2026-12-01T12:00:00Z",
  },
];

export function createInitialDb(): AgencyDatabase {
  const now = new Date().toISOString();
  return {
    settings: {
      agencyName: "VisaCraft Consular Desk",
      agencyAddress: "Rue des Frères Bouadou, Alger / El Milia",
      agencyPhone: "+213 550 00 00 00",
      agencyEmail: "contact@visacraft-agency.dz",
      geminiApiKey: "",
      defaultCurrencyRateEurToDzd: 245,
    },
    clients: [RADHWANE_SAMPLE_CLIENT, NOURI_SAMPLE_CLIENT],
    templates: [
      { id: "tpl-bulletin-paie", title: "Bulletin de Paie (Calcul Automatique)", category: "financial", kind: "bulletin_paie", updatedAt: now },
      { id: "tpl-prime-rendement", title: "Prime de Rendement Trimestrielle", category: "financial", kind: "prime_rendement", updatedAt: now },
      { id: "tpl-releve-ccp", title: "Relevé des Opérations CCP (Algérie Poste)", category: "financial", kind: "releve_ccp", updatedAt: now },
    ],
    stamps: DEFAULT_TRANSLATOR_STAMPS,
    translations: [],
    audits: [],
  };
}

export function normalizeAgencyDb(parsed: Partial<AgencyDatabase>): AgencyDatabase {
  const initial = createInitialDb();

  let clients =
    parsed.clients && parsed.clients.length > 0 ? parsed.clients : initial.clients;

  clients = clients.map((c) => {
    if (c.id === RADHWANE_SAMPLE_CLIENT.id && (!c.monthlyPayslips || c.monthlyPayslips.length === 0)) {
      return {
        ...RADHWANE_SAMPLE_CLIENT,
        ...c,
        monthlyPayslips: RADHWANE_SAMPLE_CLIENT.monthlyPayslips,
        primes: RADHWANE_SAMPLE_CLIENT.primes,
        ccpTransactions:
          c.ccpTransactions.length < 30 ? RADHWANE_SAMPLE_CLIENT.ccpTransactions : c.ccpTransactions,
      };
    }
    return c;
  });

  if (!clients.some((c) => c.id === NOURI_SAMPLE_CLIENT.id)) {
    clients = [...clients, NOURI_SAMPLE_CLIENT];
  }

  const existingStamps = parsed.stamps ?? [];
  const hasBuiltins = existingStamps.some((s) => s.id.startsWith("builtin-tr-"));
  const mergedStamps = hasBuiltins
    ? existingStamps
    : [...DEFAULT_TRANSLATOR_STAMPS, ...existingStamps];

  return {
    settings: { ...initial.settings, ...(parsed.settings ?? {}) },
    clients,
    templates: parsed.templates && parsed.templates.length > 0 ? parsed.templates : initial.templates,
    stamps: mergedStamps,
    translations: parsed.translations ?? [],
    audits: parsed.audits ?? [],
  };
}

export async function readAgencyDb(): Promise<AgencyDatabase> {
  const candidates = IS_SERVERLESS ? [TMP_STORE_PATH, LOCAL_STORE_PATH] : [LOCAL_STORE_PATH];
  for (const filePath of candidates) {
    try {
      const raw = await fs.readFile(filePath, "utf-8");
      const parsed = JSON.parse(raw) as Partial<AgencyDatabase>;
      return normalizeAgencyDb(parsed);
    } catch {
      // Try next fallback
    }
  }
  const initial = createInitialDb();
  await writeAgencyDb(initial);
  return initial;
}

export async function writeAgencyDb(db: AgencyDatabase): Promise<void> {
  const payload = JSON.stringify(db, null, 2);
  if (IS_SERVERLESS) {
    try {
      await fs.writeFile(TMP_STORE_PATH, payload, "utf-8");
    } catch {
      // Serverless ephemeral storage fallback: browser localStorage persists client state
    }
    return;
  }
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(LOCAL_STORE_PATH, payload, "utf-8");
  } catch {
    // Graceful fallback if filesystem is read-only
    try {
      await fs.writeFile(TMP_STORE_PATH, payload, "utf-8");
    } catch {
      // ignore
    }
  }
}
