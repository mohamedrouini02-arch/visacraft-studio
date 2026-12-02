export type LineCalcMode =
  | "fixed"
  | "percent_of_base"
  | "count_x_rate"
  | "ss_auto"
  | "irg_auto";

export interface PayslipLineItem {
  id: string;
  code: string;
  label: string;
  kind: "earning" | "deduction";
  calcMode: LineCalcMode;
  /** Used as base (or count in count_x_rate). Leave null to auto-use Salaire de Base + IEP (for percent_of_base) or Salaire de Poste (for ss_auto). */
  nbrOuBase: number | null;
  /** Percentage (e.g., 10 for 10%) or rate per unit (e.g., 300 for Alloc Famil) */
  taux: number | null;
  /** Manual amount when calcMode === 'fixed' */
  manualAmount: number;
  /** Contributes to Salaire de Poste (SS base) */
  inSalaireDePoste: boolean;
  /** Taxable under IRG (added before SS deduction to form Salaire Imposable) */
  isTaxableIRG: boolean;
}

export interface PayslipInput {
  mode: "index" | "direct";
  pointIndiciaire: number;
  indiceBase: number;
  indiceEchelon: number;
  directSalaireDeBase: number;
  directIEP: number;
  ssRatePercent: number;
  irgMode: "algeria_2022" | "flat_percent" | "manual";
  irgFlatPercent: number;
  irgManualAmount: number;
  lines: PayslipLineItem[];
}

export interface ComputedPayslipLine extends PayslipLineItem {
  resolvedBase: number | null;
  gains: number | null;
  retenues: number | null;
}

export interface PayslipResult {
  salaireDeBase: number;
  iep: number;
  basePlusIep: number;
  salaireDePoste: number;
  retenueSS: number;
  salaireImposable: number;
  retenueIRG: number;
  totalGains: number;
  totalRetenues: number;
  netAPayer: number;
  lines: ComputedPayslipLine[];
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Algerian IRG (2022+ Finance Law progressive scale)
 * Brackets (monthly DZD):
 *   0 - 20,000: 0%
 *   20,001 - 40,000: 23%
 *   40,001 - 80,000: 27%
 *   80,001 - 160,000: 30%
 *   160,001 - 320,000: 33%
 *   > 320,000: 35%
 * Abatement: 40%, floored at 1,000 DA and capped at 1,500 DA.
 * Salaries <= 30,000 DA are exempt; 30,000 < R < 35,000 get sliding relief.
 */
export function calculateAlgerianIRG(salaireImposable: number): number {
  if (salaireImposable <= 30000) return 0;

  // Truncate to nearest 10 DA as applied by Algerian payroll software
  const base = Math.floor(salaireImposable / 10) * 10;

  let gross = 0;
  if (base > 20000) {
    gross += Math.min(base - 20000, 20000) * 0.23;
  }
  if (base > 40000) {
    gross += Math.min(base - 40000, 40000) * 0.27;
  }
  if (base > 80000) {
    gross += Math.min(base - 80000, 80000) * 0.3;
  }
  if (base > 160000) {
    gross += Math.min(base - 160000, 160000) * 0.33;
  }
  if (base > 320000) {
    gross += (base - 320000) * 0.35;
  }

  const abatement = Math.min(1500, Math.max(1000, gross * 0.4));
  let net = Math.max(0, gross - abatement);

  if (base > 30000 && base < 35000) {
    net = Math.max(0, net * (137 / 51) - 27925 / 8);
  }

  return round2(net);
}

export function calculatePayslip(input: PayslipInput): PayslipResult {
  const salaireDeBase =
    input.mode === "index"
      ? round2(input.indiceBase * input.pointIndiciaire)
      : round2(input.directSalaireDeBase);

  const iep =
    input.mode === "index"
      ? round2(input.indiceEchelon * input.pointIndiciaire)
      : round2(input.directIEP);

  const basePlusIep = round2(salaireDeBase + iep);

  // Pass 1: compute all non-SS, non-IRG lines
  const pass1Amounts = new Map<string, { resolvedBase: number | null; amount: number }>();

  let salaireDePoste = 0;
  let taxableGross = 0;

  for (const line of input.lines) {
    if (line.calcMode === "ss_auto" || line.calcMode === "irg_auto") continue;

    let amount = 0;
    let resolvedBase: number | null = line.nbrOuBase;

    if (line.code === "001" && line.calcMode === "fixed" && line.manualAmount === 0 && salaireDeBase > 0) {
      amount = salaireDeBase;
    } else if (line.code === "001" && line.calcMode === "fixed") {
      // Allow code 001 to reflect computed salaireDeBase when driven by index mode
      amount = input.mode === "index" ? salaireDeBase : round2(line.manualAmount);
    } else if (line.code === "101" && line.calcMode === "fixed") {
      amount = input.mode === "index" ? iep : round2(line.manualAmount);
    } else if (line.calcMode === "percent_of_base") {
      const base = line.nbrOuBase !== null ? line.nbrOuBase : basePlusIep;
      resolvedBase = base;
      amount = round2(base * ((line.taux ?? 0) / 100));
    } else if (line.calcMode === "count_x_rate") {
      const count = line.nbrOuBase ?? 0;
      const rate = line.taux ?? 0;
      resolvedBase = count;
      amount = round2(count * rate);
    } else {
      amount = round2(line.manualAmount);
    }

    pass1Amounts.set(line.id, { resolvedBase, amount });

    if (line.kind === "earning") {
      if (line.inSalaireDePoste) {
        salaireDePoste = round2(salaireDePoste + amount);
      }
      if (line.isTaxableIRG) {
        taxableGross = round2(taxableGross + amount);
      }
    }
  }

  // Pass 2: SS & IRG
  const retenueSS = round2(salaireDePoste * (input.ssRatePercent / 100));
  const salaireImposable = round2(Math.max(0, taxableGross - retenueSS));

  let retenueIRG = 0;
  if (input.irgMode === "algeria_2022") {
    retenueIRG = calculateAlgerianIRG(salaireImposable);
  } else if (input.irgMode === "flat_percent") {
    retenueIRG = round2(salaireImposable * (input.irgFlatPercent / 100));
  } else {
    retenueIRG = round2(input.irgManualAmount);
  }

  let totalGains = 0;
  let totalRetenues = 0;

  const computedLines: ComputedPayslipLine[] = input.lines.map((line) => {
    if (line.calcMode === "ss_auto") {
      totalRetenues = round2(totalRetenues + retenueSS);
      return {
        ...line,
        resolvedBase: salaireDePoste,
        taux: input.ssRatePercent,
        gains: null,
        retenues: retenueSS,
      };
    }
    if (line.calcMode === "irg_auto") {
      totalRetenues = round2(totalRetenues + retenueIRG);
      return {
        ...line,
        resolvedBase: salaireImposable,
        gains: null,
        retenues: retenueIRG,
      };
    }

    const computed = pass1Amounts.get(line.id) ?? { resolvedBase: null, amount: 0 };
    if (line.kind === "earning") {
      totalGains = round2(totalGains + computed.amount);
      return {
        ...line,
        resolvedBase: computed.resolvedBase,
        gains: computed.amount,
        retenues: null,
      };
    } else {
      totalRetenues = round2(totalRetenues + computed.amount);
      return {
        ...line,
        resolvedBase: computed.resolvedBase,
        gains: null,
        retenues: computed.amount,
      };
    }
  });

  const netAPayer = round2(totalGains - totalRetenues);

  return {
    salaireDeBase,
    iep,
    basePlusIep,
    salaireDePoste,
    retenueSS,
    salaireImposable,
    retenueIRG,
    totalGains,
    totalRetenues,
    netAPayer,
    lines: computedLines,
  };
}

export function createDefaultRadhwaneLines(pretSocial = 7000): PayslipLineItem[] {
  const lines: PayslipLineItem[] = [
    {
      id: "l-001",
      code: "001",
      label: "Salaire de Base",
      kind: "earning",
      calcMode: "fixed",
      nbrOuBase: null,
      taux: null,
      manualAmount: 27810,
      inSalaireDePoste: true,
      isTaxableIRG: true,
    },
    {
      id: "l-101",
      code: "101",
      label: "I E P",
      kind: "earning",
      calcMode: "fixed",
      nbrOuBase: null,
      taux: null,
      manualAmount: 5580,
      inSalaireDePoste: true,
      isTaxableIRG: true,
    },
    {
      id: "l-106",
      code: "106",
      label: "IND ETABLISSEMENT",
      kind: "earning",
      calcMode: "percent_of_base",
      nbrOuBase: null,
      taux: 10,
      manualAmount: 0,
      inSalaireDePoste: true,
      isTaxableIRG: true,
    },
    {
      id: "l-204",
      code: "204",
      label: "IND.RISQ.DANGER",
      kind: "earning",
      calcMode: "percent_of_base",
      nbrOuBase: null,
      taux: 55,
      manualAmount: 0,
      inSalaireDePoste: true,
      isTaxableIRG: true,
    },
    {
      id: "l-230",
      code: "230",
      label: "IND.FONCTION",
      kind: "earning",
      calcMode: "percent_of_base",
      nbrOuBase: null,
      taux: 10,
      manualAmount: 0,
      inSalaireDePoste: true,
      isTaxableIRG: true,
    },
    {
      id: "l-242",
      code: "242",
      label: "I.F.C",
      kind: "earning",
      calcMode: "fixed",
      nbrOuBase: null,
      taux: null,
      manualAmount: 3100,
      inSalaireDePoste: true,
      isTaxableIRG: true,
    },
    {
      id: "l-260",
      code: "260",
      label: "IND ASTREINTE",
      kind: "earning",
      calcMode: "percent_of_base",
      nbrOuBase: null,
      taux: 15,
      manualAmount: 0,
      inSalaireDePoste: true,
      isTaxableIRG: true,
    },
    {
      id: "l-270",
      code: "270",
      label: "I.R.E",
      kind: "earning",
      calcMode: "fixed",
      nbrOuBase: null,
      taux: null,
      manualAmount: 2000,
      inSalaireDePoste: false,
      isTaxableIRG: true,
    },
    {
      id: "l-299",
      code: "299",
      label: "IND. INTERVENTION",
      kind: "earning",
      calcMode: "fixed",
      nbrOuBase: null,
      taux: null,
      manualAmount: 6300,
      inSalaireDePoste: true,
      isTaxableIRG: true,
    },
  ];

  if (pretSocial > 0) {
    lines.push({
      id: "l-303",
      code: "303",
      label: "Ret prêt sociale",
      kind: "deduction",
      calcMode: "fixed",
      nbrOuBase: null,
      taux: null,
      manualAmount: pretSocial,
      inSalaireDePoste: false,
      isTaxableIRG: false,
    });
  }

  lines.push(
    {
      id: "l-402",
      code: "402",
      label: "SALAIR UNIQUE",
      kind: "earning",
      calcMode: "fixed",
      nbrOuBase: null,
      taux: null,
      manualAmount: 800,
      inSalaireDePoste: false,
      isTaxableIRG: false,
    },
    {
      id: "l-610",
      code: "610",
      label: "Retenue SS",
      kind: "deduction",
      calcMode: "ss_auto",
      nbrOuBase: null,
      taux: 9,
      manualAmount: 0,
      inSalaireDePoste: false,
      isTaxableIRG: false,
    },
    {
      id: "l-980",
      code: "980",
      label: "Retenue IRG",
      kind: "deduction",
      calcMode: "irg_auto",
      nbrOuBase: null,
      taux: null,
      manualAmount: 0,
      inSalaireDePoste: false,
      isTaxableIRG: false,
    },
    {
      id: "l-990",
      code: "990",
      label: "ALLOC. FAMIL.",
      kind: "earning",
      calcMode: "count_x_rate",
      nbrOuBase: 4,
      taux: 300,
      manualAmount: 0,
      inSalaireDePoste: false,
      isTaxableIRG: false,
    }
  );

  return lines;
}
