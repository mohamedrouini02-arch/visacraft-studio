"use client";

import React, { useState } from "react";
import { Download, Save, Upload } from "lucide-react";
import type { AppSettings, ClientProfile, SavedStamp, TranslationDocument } from "@/lib/types";

interface StoreSnapshot {
  clients: ClientProfile[];
  stamps: SavedStamp[];
  translations: TranslationDocument[];
  settings: AppSettings;
}

interface Props {
  settings: AppSettings;
  onSaveSettings: (s: AppSettings) => Promise<void>;
  currentSnapshot?: StoreSnapshot;
  onImportSnapshot?: (incoming: Partial<StoreSnapshot>) => Promise<void>;
}

const INPUT_CLS =
  "w-full mt-1 px-3 py-1.5 text-sm bg-white border border-stone-200 rounded-md focus:outline-none focus:border-zinc-500 transition";

export function SettingsView({
  settings,
  onSaveSettings,
  currentSnapshot,
  onImportSnapshot,
}: Props) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [savedMsg, setSavedMsg] = useState("");

  const handleSave = async () => {
    await onSaveSettings(draft);
    setSavedMsg("Settings saved");
    setTimeout(() => setSavedMsg(""), 2500);
  };

  const handleExportJson = () => {
    if (!currentSnapshot) return;
    const blob = new Blob([JSON.stringify(currentSnapshot, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `visacraft-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleImportJson = async (file: File) => {
    if (!onImportSnapshot) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt) as Partial<StoreSnapshot>;
      await onImportSnapshot(parsed);
      if (parsed.settings) setDraft(parsed.settings);
      setSavedMsg("Backup restored");
      setTimeout(() => setSavedMsg(""), 2800);
    } catch {
      alert("Invalid backup JSON file.");
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div className="bg-white rounded-lg border border-stone-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Agency &amp; API Configuration</h2>
            <p className="text-xs text-zinc-500">
              All PDF generation, payroll math, and stamp tools run locally in your browser.
            </p>
          </div>
          {savedMsg && <span className="text-xs font-medium text-emerald-700">{savedMsg}</span>}
        </div>

        <div className="p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="text-xs font-medium text-zinc-500">Agency Name</label>
              <input
                value={draft.agencyName}
                onChange={(e) => setDraft({ ...draft, agencyName: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-500">Agency Email</label>
              <input
                value={draft.agencyEmail}
                onChange={(e) => setDraft({ ...draft, agencyEmail: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-500">Agency Phone</label>
              <input
                value={draft.agencyPhone}
                onChange={(e) => setDraft({ ...draft, agencyPhone: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-500">EUR → DZD Reference Rate</label>
              <input
                type="number"
                value={draft.defaultCurrencyRateEurToDzd}
                onChange={(e) =>
                  setDraft({ ...draft, defaultCurrencyRateEurToDzd: Number(e.target.value) || 245 })
                }
                className={`${INPUT_CLS} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="pt-4 border-t border-stone-100 space-y-2">
            <label className="text-xs font-semibold text-zinc-700 block">
              Optional Gemini API Key (AI Auto-Translate)
            </label>
            <input
              type="password"
              placeholder="AIza..."
              value={draft.geminiApiKey}
              onChange={(e) => setDraft({ ...draft, geminiApiKey: e.target.value })}
              className="w-full px-3 py-1.5 text-sm border border-stone-200 rounded-md bg-stone-50 font-mono focus:outline-none focus:border-zinc-500"
            />
          </div>

          <div className="flex justify-end pt-1">
            <button
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition"
            >
              <Save className="w-3.5 h-3.5" /> Save Settings
            </button>
          </div>
        </div>
      </div>

      {currentSnapshot && (
        <div className="bg-white rounded-lg border border-stone-200 p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">Portable Dossier Backup</h3>
            <p className="text-xs text-zinc-500">
              Export or restore all clients, custom stamps, and saved translations as JSON.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-stone-200 bg-white hover:bg-stone-50 text-xs font-medium text-zinc-800"
            >
              <Download className="w-3.5 h-3.5" /> Export JSON
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-stone-200 bg-white hover:bg-stone-50 text-xs font-medium text-zinc-800 cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Restore JSON
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportJson(f);
                }}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
