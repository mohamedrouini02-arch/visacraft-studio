"use client";

import React from "react";
import { Eye, SlidersHorizontal } from "lucide-react";

interface MobileWorkspaceSwitchProps {
  pane: "edit" | "preview";
  onChange: (pane: "edit" | "preview") => void;
  editLabel?: string;
  previewLabel?: string;
  summaryText?: string;
}

export function MobileWorkspaceSwitch({
  pane,
  onChange,
  editLabel = "Edit",
  previewLabel = "A4 Preview",
  summaryText,
}: MobileWorkspaceSwitchProps) {
  return (
    <div className="xl:hidden bg-white rounded-lg border border-stone-200 p-1.5 flex items-center justify-between gap-2 print:hidden">
      <div className="grid grid-cols-2 gap-1 flex-1 bg-stone-100 p-0.5 rounded-md border border-stone-200">
        <button
          type="button"
          onClick={() => onChange("edit")}
          className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded text-xs font-medium transition ${
            pane === "edit"
              ? "bg-white text-zinc-950 shadow-xs"
              : "text-zinc-500 hover:text-zinc-900"
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{editLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => onChange("preview")}
          className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded text-xs font-medium transition ${
            pane === "preview"
              ? "bg-white text-zinc-950 shadow-xs"
              : "text-zinc-500 hover:text-zinc-900"
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{previewLabel}</span>
        </button>
      </div>
      {summaryText && (
        <span className="text-[11px] font-mono tabular-nums font-semibold text-zinc-800 px-2 shrink-0">
          {summaryText}
        </span>
      )}
    </div>
  );
}
