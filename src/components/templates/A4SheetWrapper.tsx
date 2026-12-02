"use client";

import React, { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";

interface A4SheetWrapperProps {
  children: React.ReactNode;
  className?: string;
  id?: string;
}

export function A4SheetWrapper({ children, className = "", id }: A4SheetWrapperProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState<number>(1);
  const [scaledHeight, setScaledHeight] = useState<number | null>(null);
  const [isFitMode, setIsFitMode] = useState<boolean>(true);
  const [needsScaling, setNeedsScaling] = useState<boolean>(false);

  useEffect(() => {
    const outer = outerRef.current;
    const sheet = sheetRef.current;
    if (!outer || !sheet) return;

    const recalc = () => {
      const availableW = outer.clientWidth;
      const sheetW = sheet.offsetWidth;
      const sheetH = sheet.offsetHeight;
      if (!availableW || !sheetW || !sheetH) return;

      const tight = sheetW > availableW + 4;
      setNeedsScaling(tight);

      if (tight && isFitMode) {
        const nextScale = Math.min(1, availableW / sheetW);
        setScale(nextScale);
        setScaledHeight(Math.ceil(sheetH * nextScale));
      } else {
        setScale(1);
        setScaledHeight(null);
      }
    };

    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(outer);
    ro.observe(sheet);
    return () => ro.disconnect();
  }, [isFitMode]);

  return (
    <div className="w-full space-y-2">
      {needsScaling && (
        <div className="flex items-center justify-between px-1 print:hidden">
          <span className="text-[11px] font-mono tabular-nums text-zinc-500">
            A4 Preview · {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setIsFitMode((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-stone-200 bg-white hover:bg-stone-50 text-[11px] font-medium text-zinc-700"
          >
            {isFitMode ? (
              <>
                <Maximize2 className="w-3 h-3" /> 100% Pan
              </>
            ) : (
              <>
                <Minimize2 className="w-3 h-3" /> Fit Width
              </>
            )}
          </button>
        </div>
      )}

      <div
        ref={outerRef}
        className={`a4-scale-outer w-full ${
          needsScaling && !isFitMode ? "overflow-x-auto pb-2" : "overflow-hidden"
        }`}
        style={scaledHeight ? { height: `${scaledHeight}px` } : undefined}
      >
        <div
          ref={sheetRef}
          id={id}
          className={`a4-sheet ${
            scale < 1 ? "mx-0" : "mx-auto"
          } bg-white text-neutral-900 shadow-xl ring-1 ring-slate-900/10 print:shadow-none print:ring-0 ${className}`}
          style={{
            width: "210mm",
            minHeight: "297mm",
            boxSizing: "border-box",
            transform: scale < 1 ? `scale(${scale})` : undefined,
            transformOrigin: "top left",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
