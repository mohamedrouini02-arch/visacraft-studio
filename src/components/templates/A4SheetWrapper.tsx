"use client";

import React from "react";

interface A4SheetWrapperProps {
  children: React.ReactNode;
  className?: string;
  id?: string;
}

export function A4SheetWrapper({ children, className = "", id }: A4SheetWrapperProps) {
  return (
    <div
      id={id}
      className={`a4-sheet mx-auto bg-white text-neutral-900 shadow-xl ring-1 ring-slate-900/10 print:shadow-none print:ring-0 ${className}`}
      style={{
        width: "210mm",
        minHeight: "297mm",
        boxSizing: "border-box",
      }}
    >
      {children}
    </div>
  );
}
