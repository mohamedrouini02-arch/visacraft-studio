import type { ReplicaElement } from "../types";
import { formatSpacedNumber } from "../formatters/french";

/**
 * Evaluates spreadsheet-like formulas inside Custom Replica Templates.
 * Supports:
 *  - Named element references by element.name (e.g., =Base * 0.09, =SUM(Salary, Bonus) - Tax)
 *  - Numeric math (+, -, *, /, parentheses)
 *  - Functions: SUM(...), AVG(...), MIN(...), MAX(...), ROUND(x, d)
 */
export function evaluateReplicaFormula(
  formula: string,
  elements: ReplicaElement[]
): string {
  const trimmed = formula.trim();
  if (!trimmed.startsWith("=")) return trimmed;

  const exprRaw = trimmed.slice(1).trim();
  if (!exprRaw) return "";

  const valueMap = new Map<string, number>();
  for (const el of elements) {
    if (el.type === "formula") continue;
    const num = parseFlexibleNumber(el.text);
    if (el.name.trim()) {
      valueMap.set(el.name.trim().toLowerCase(), num);
    }
    valueMap.set(el.id.toLowerCase(), num);
  }

  try {
    const resolved = resolveExpression(exprRaw, valueMap);
    if (Number.isNaN(resolved) || !Number.isFinite(resolved)) return "#ERR";
    return formatSpacedNumber(resolved, false);
  } catch {
    return "#ERR";
  }
}

export function parseFlexibleNumber(text: string): number {
  const cleaned = text
    .replace(/[^\d,.\-]/g, "")
    .replace(/\s+/g, "");
  if (!cleaned) return 0;
  // Handle European comma decimal e.g. 52549,71 vs 52,549.71
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  let normalized = cleaned;
  if (lastComma > lastDot) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else {
    normalized = cleaned.replace(/,/g, "");
  }
  const parsed = parseFloat(normalized);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function resolveExpression(expr: string, valueMap: Map<string, number>): number {
  // Replace function calls SUM(...), AVG(...), MIN(...), MAX(...), ROUND(a,b)
  let work = expr;

  const fnRegex = /\b(SUM|AVG|MIN|MAX|ROUND)\(([^()]*)\)/gi;
  let guard = 0;
  while (fnRegex.test(work) && guard < 12) {
    guard++;
    work = work.replace(fnRegex, (_m, fnName: string, argsStr: string) => {
      const args = argsStr.split(",").map((a) => resolveExpression(a.trim(), valueMap));
      const fn = fnName.toUpperCase();
      if (fn === "SUM") return String(args.reduce((a, b) => a + b, 0));
      if (fn === "AVG") return String(args.length ? args.reduce((a, b) => a + b, 0) / args.length : 0);
      if (fn === "MIN") return String(Math.min(...args));
      if (fn === "MAX") return String(Math.max(...args));
      if (fn === "ROUND") {
        const val = args[0] ?? 0;
        const dec = args[1] ?? 2;
        const f = Math.pow(10, dec);
        return String(Math.round(val * f) / f);
      }
      return "0";
    });
  }

  // Replace identifiers with numeric values from valueMap
  work = work.replace(/[A-Za-z_][A-Za-z0-9_]*/g, (token) => {
    const val = valueMap.get(token.toLowerCase());
    return val !== undefined ? String(val) : "0";
  });

  // Safe arithmetic parser (numbers, + - * / ( ) spaces)
  if (!/^[\d.+\-*/()\s]+$/.test(work)) {
    throw new Error("Invalid formula expression");
  }
  const fn = new Function(`"use strict"; return (${work});`);
  return Number(fn());
}
