"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Calculator,
  Landmark,
  Languages,
  Printer,
  Settings,
  Users,
} from "lucide-react";
import type {
  AppSettings,
  ClientProfile,
  SavedStamp,
  TranslationDocument,
} from "@/lib/types";
import { RADHWANE_SAMPLE_CLIENT } from "@/lib/seed/radhwane";
import { calculatePayslip } from "@/lib/calculations/payroll";
import { calculateBankStatement } from "@/lib/calculations/banking";
import { ensureClientMonthlyPayslips } from "@/lib/calculations/syncClientLedger";
import { formatSpacedNumber } from "@/lib/formatters/french";
import { PayslipsWorkspace } from "@/components/templates/PayslipsWorkspace";
import { ReleveCcpTemplate } from "@/components/templates/ReleveCcpTemplate";
import { TranslationsView } from "@/components/translations/TranslationsView";
import { ClientManagerView } from "@/components/clients/ClientManagerView";
import { SettingsView } from "@/components/settings/SettingsView";

type MainTab = "payslips" | "ccp" | "translations" | "clients" | "settings";

const LOCAL_CACHE_KEY = "visacraft_studio_store_v1";

interface LocalStoreSnapshot {
  clients: ClientProfile[];
  stamps: SavedStamp[];
  translations: TranslationDocument[];
  settings: AppSettings;
}

export default function HomePage() {
  const [tab, setTab] = useState<MainTab>("payslips");
  const [clients, setClients] = useState<ClientProfile[]>([RADHWANE_SAMPLE_CLIENT]);
  const [activeClientId, setActiveClientId] = useState<string>(RADHWANE_SAMPLE_CLIENT.id);
  const [stamps, setStamps] = useState<SavedStamp[]>([]);
  const [translations, setTranslations] = useState<TranslationDocument[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    agencyName: "VisaCraft Consular Desk",
    agencyAddress: "Alger / El Milia",
    agencyPhone: "+213 550 00 00 00",
    agencyEmail: "contact@visacraft-agency.dz",
    geminiApiKey: "",
    defaultCurrencyRateEurToDzd: 245,
  });

  const persistLocalSnapshot = (snap: LocalStoreSnapshot) => {
    try {
      window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(snap));
    } catch {
      // ignore quota errors
    }
  };

  useEffect(() => {
    let localSnap: Partial<LocalStoreSnapshot> | null = null;
    try {
      const raw = window.localStorage.getItem(LOCAL_CACHE_KEY);
      if (raw) localSnap = JSON.parse(raw) as Partial<LocalStoreSnapshot>;
    } catch {
      // ignore
    }

    fetch("/api/store")
      .then((r) => r.json())
      .then((serverData) => {
        const mergedClients =
          localSnap?.clients && localSnap.clients.length > 0
            ? localSnap.clients
            : Array.isArray(serverData.clients) && serverData.clients.length > 0
            ? serverData.clients
            : [RADHWANE_SAMPLE_CLIENT];

        const serverStamps: SavedStamp[] = Array.isArray(serverData.stamps) ? serverData.stamps : [];
        const localStamps: SavedStamp[] = Array.isArray(localSnap?.stamps) ? localSnap.stamps : [];
        const stampMap = new Map<string, SavedStamp>();
        for (const s of serverStamps) stampMap.set(s.id, s);
        for (const s of localStamps) stampMap.set(s.id, s);
        const mergedStamps = Array.from(stampMap.values());

        const mergedTranslations =
          localSnap?.translations && localSnap.translations.length > 0
            ? localSnap.translations
            : Array.isArray(serverData.translations)
            ? serverData.translations
            : [];

        const mergedSettings = {
          ...(serverData.settings ?? {}),
          ...(localSnap?.settings ?? {}),
        } as AppSettings;

        setClients(mergedClients);
        setActiveClientId((prev) =>
          mergedClients.some((c: ClientProfile) => c.id === prev) ? prev : mergedClients[0].id
        );
        setStamps(mergedStamps);
        setTranslations(mergedTranslations);
        if (mergedSettings.agencyName) setSettings(mergedSettings);
      })
      .catch(() => {
        if (localSnap?.clients?.length) {
          setClients(localSnap.clients);
          setActiveClientId(localSnap.clients[0].id);
        }
        if (localSnap?.stamps?.length) setStamps(localSnap.stamps);
        if (localSnap?.translations?.length) setTranslations(localSnap.translations);
        if (localSnap?.settings) setSettings(localSnap.settings);
      });
  }, []);

  const activeClient = clients.find((c) => c.id === activeClientId) ?? clients[0];

  const clientStats = useMemo(() => {
    const months = ensureClientMonthlyPayslips(activeClient);
    const latest = months[months.length - 1];
    const latestNet = calculatePayslip(latest ? latest.input : activeClient.payslipInput).netAPayer;
    const ccp = calculateBankStatement(activeClient.ccpOpeningBalance, activeClient.ccpTransactions);
    return {
      monthCount: months.length,
      latestNet,
      ccpClosing: ccp.closingBalance,
    };
  }, [activeClient]);

  const syncWithServer = async (
    payload: Record<string, unknown>,
    nextSnap: LocalStoreSnapshot
  ) => {
    persistLocalSnapshot(nextSnap);
    try {
      await fetch("/api/store", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      // Browser localStorage already preserves user state cleanly
    }
  };

  const handleSaveClient = async (client: ClientProfile) => {
    const nextClients = clients.some((c) => c.id === client.id)
      ? clients.map((c) => (c.id === client.id ? client : c))
      : [client, ...clients];
    setClients(nextClients);
    await syncWithServer(
      { action: "save_client", client },
      { clients: nextClients, stamps, translations, settings }
    );
  };

  const handleDeleteClient = async (id: string) => {
    const remaining = clients.filter((c) => c.id !== id);
    setClients(remaining);
    if (activeClientId === id && remaining[0]) setActiveClientId(remaining[0].id);
    await syncWithServer(
      { action: "delete_client", id },
      { clients: remaining, stamps, translations, settings }
    );
  };

  const handleSaveStamp = async (stamp: SavedStamp) => {
    const nextStamps = stamps.some((s) => s.id === stamp.id)
      ? stamps.map((s) => (s.id === stamp.id ? stamp : s))
      : [stamp, ...stamps];
    setStamps(nextStamps);
    await syncWithServer(
      { action: "save_stamp", stamp },
      { clients, stamps: nextStamps, translations, settings }
    );
  };

  const handleDeleteStamp = async (id: string) => {
    const nextStamps = stamps.filter((s) => s.id !== id);
    setStamps(nextStamps);
    await syncWithServer(
      { action: "delete_stamp", id },
      { clients, stamps: nextStamps, translations, settings }
    );
  };

  const handleSaveTranslation = async (translation: TranslationDocument) => {
    const nextTranslations = translations.some((t) => t.id === translation.id)
      ? translations.map((t) => (t.id === translation.id ? translation : t))
      : [translation, ...translations];
    setTranslations(nextTranslations);
    await syncWithServer(
      { action: "save_translation", translation },
      { clients, stamps, translations: nextTranslations, settings }
    );
  };

  const handleSaveSettings = async (s: AppSettings) => {
    setSettings(s);
    await syncWithServer(
      { action: "save_settings", settings: s },
      { clients, stamps, translations, settings: s }
    );
  };

  const handleImportSnapshot = async (incoming: Partial<LocalStoreSnapshot>) => {
    const nextClients = incoming.clients?.length ? incoming.clients : clients;
    const nextStamps = incoming.stamps?.length ? incoming.stamps : stamps;
    const nextTranslations = incoming.translations ?? translations;
    const nextSettings = incoming.settings ?? settings;
    setClients(nextClients);
    if (nextClients[0]) setActiveClientId(nextClients[0].id);
    setStamps(nextStamps);
    setTranslations(nextTranslations);
    setSettings(nextSettings);
    await syncWithServer(
      {
        action: "import_db",
        db: {
          clients: nextClients,
          stamps: nextStamps,
          translations: nextTranslations,
          settings: nextSettings,
        },
      },
      {
        clients: nextClients,
        stamps: nextStamps,
        translations: nextTranslations,
        settings: nextSettings,
      }
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f5f4]">
      {/* Clean Editorial Header */}
      <header className="bg-white border-b border-stone-200 sticky top-0 z-40 print:hidden">
        <div className="max-w-[1480px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-md bg-zinc-900 text-white flex items-center justify-center text-xs font-bold tracking-tight">
                VC
              </div>
              <span className="font-semibold text-sm tracking-tight text-zinc-900">
                VisaCraft
              </span>
            </div>

            <nav className="flex items-center gap-1 h-14">
              {[
                { id: "payslips", label: "Payslips", icon: Calculator },
                { id: "ccp", label: "CCP Statement", icon: Landmark },
                { id: "translations", label: "Translations", icon: Languages },
                { id: "clients", label: "Clients", icon: Users },
              ].map((item) => {
                const Icon = item.icon;
                const isActive = tab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setTab(item.id as MainTab)}
                    className={`relative h-14 inline-flex items-center gap-1.5 px-3 text-[13px] whitespace-nowrap transition ${
                      isActive
                        ? "text-zinc-950 font-semibold border-b-2 border-zinc-900"
                        : "text-zinc-500 hover:text-zinc-900 font-medium border-b-2 border-transparent"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden lg:flex items-center gap-2 bg-stone-50 border border-stone-200 rounded-md px-2.5 py-1 text-xs">
              <span className="text-zinc-400 font-medium">Dossier</span>
              <select
                value={activeClientId}
                onChange={(e) => setActiveClientId(e.target.value)}
                className="bg-transparent text-zinc-900 font-semibold focus:outline-none cursor-pointer"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.lastName} {c.firstName}
                  </option>
                ))}
              </select>
              <span className="text-stone-300">|</span>
              <span
                className="text-zinc-700 font-mono tabular-nums font-medium"
                title="Connected CCP Closing Balance"
              >
                {formatSpacedNumber(clientStats.ccpClosing, true)} DA
              </span>
            </div>

            {tab !== "clients" && tab !== "settings" && (
              <button
                onClick={() => window.print()}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white hover:bg-stone-50 text-zinc-700 text-xs font-medium border border-stone-200 transition"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
            )}

            <button
              onClick={() => setTab("settings")}
              title="Settings & Backup"
              className={`p-1.5 rounded-md border transition ${
                tab === "settings"
                  ? "bg-zinc-900 border-zinc-900 text-white"
                  : "bg-white border-stone-200 text-zinc-500 hover:text-zinc-900 hover:bg-stone-50"
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Content */}
      <main className="flex-1 max-w-[1480px] w-full mx-auto px-4 sm:px-6 py-5 print:p-0 print:max-w-none">
        {tab === "payslips" && (
          <PayslipsWorkspace
            client={activeClient}
            savedStamps={stamps}
            onSaveClient={handleSaveClient}
            onJumpToCcp={() => setTab("ccp")}
          />
        )}

        {tab === "ccp" && (
          <ReleveCcpTemplate
            client={activeClient}
            savedStamps={stamps}
            onSaveClient={handleSaveClient}
            onJumpToPayslips={() => setTab("payslips")}
          />
        )}

        {tab === "translations" && (
          <TranslationsView
            client={activeClient}
            stamps={stamps}
            translations={translations}
            hasGeminiKey={Boolean(settings.geminiApiKey)}
            onSaveStamp={handleSaveStamp}
            onDeleteStamp={handleDeleteStamp}
            onSaveTranslation={handleSaveTranslation}
          />
        )}

        {tab === "clients" && (
          <ClientManagerView
            clients={clients}
            activeClientId={activeClientId}
            onSelectClient={setActiveClientId}
            onSaveClient={handleSaveClient}
            onDeleteClient={handleDeleteClient}
          />
        )}

        {tab === "settings" && (
          <SettingsView
            settings={settings}
            onSaveSettings={handleSaveSettings}
            currentSnapshot={{ clients, stamps, translations, settings }}
            onImportSnapshot={handleImportSnapshot}
          />
        )}
      </main>
    </div>
  );
}
