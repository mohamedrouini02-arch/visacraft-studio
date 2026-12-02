import { round2 } from "./payroll";

export interface BankTransactionRow {
  id: string;
  date: string;
  code: string;
  designation: string;
  reference: string;
  credit: number;
  debit: number;
  manualTax: number;
  autoTax: boolean;
  /** Links this row to a MonthlyPayslipRecord or PrimeRecord inside the same client profile */
  sourceLinkedId?: string;
}

export interface ComputedBankRow extends BankTransactionRow {
  effectiveTax: number;
  runningBalance: number;
  isUnusualSpike: boolean;
}

export interface BankStatementSummary {
  openingBalance: number;
  closingBalance: number;
  totalCredits: number;
  totalDebits: number;
  totalTaxes: number;
  netChange: number;
  salaryCreditCount: number;
  salaryCreditTotal: number;
  cashOutRatio: number;
  unusualSpikes: ComputedBankRow[];
  rows: ComputedBankRow[];
}

/**
 * Computes official Algérie Poste CCP tax fees observed across real statements:
 * - 205 TAXE / 005 TAXE: 0 in TAXE column (fee sits in DEBIT column)
 * - 223 CASH & 027 CPVUE (counter / demand check): 18 + (2 per 1000 DA) up to 15,000 DA; 18 + (3 per 1000 DA) above 15,000 DA
 * - 200 SPVIR (CCP transfer): 12 DA up to 10,000 DA; 15 DA above 10,000 DA
 * - 223 DAB (ATM): 0 DA for <= 2,500 DA; 30 DA for internal ATM > 2,500 DA; 35 DA for interbank/99999999
 * - 263 PAIE / 057 VURG / 066 VO credits: 0 DA
 */
export function estimateCcpTax(row: Pick<BankTransactionRow, "code" | "designation" | "reference" | "debit" | "manualTax" | "autoTax">): number {
  if (!row.autoTax) {
    return round2(row.manualTax);
  }
  const code = row.code.trim().toUpperCase();
  const desig = row.designation.trim().toUpperCase();
  const debit = row.debit || 0;

  if (code === "205" || code === "005" || desig.includes("TAXE")) {
    return row.manualTax > 0 ? round2(row.manualTax) : 0;
  }

  if ((desig.includes("CASH") || desig.includes("CPVUE") || code === "027") && debit > 0) {
    const thousands = debit / 1000;
    const ratePerThousand = debit <= 15000 ? 2 : 3;
    return round2(18 + thousands * ratePerThousand);
  }

  if ((desig.includes("SPVIR") || code === "200") && debit > 0) {
    return debit <= 10000 ? 12 : 15;
  }

  if (desig.includes("DAB") && debit > 0) {
    if (debit <= 2500) return 0;
    if (row.reference.startsWith("99999999")) return 35;
    return 30;
  }

  return round2(row.manualTax);
}

export function calculateBankStatement(
  openingBalance: number,
  transactions: BankTransactionRow[]
): BankStatementSummary {
  let balance = round2(openingBalance);
  let totalCredits = 0;
  let totalDebits = 0;
  let totalTaxes = 0;
  let salaryCreditCount = 0;
  let salaryCreditTotal = 0;

  const salaryCredits = transactions
    .filter((t) => {
      const u = t.designation.toUpperCase();
      return t.credit > 0 && (u.includes("PAIE") || t.code.trim() === "263" || u.includes("SALAIRE"));
    })
    .map((t) => t.credit)
    .sort((a, b) => a - b);

  const allCredits = transactions.map((t) => t.credit).filter((c) => c > 0).sort((a, b) => a - b);
  const referencePool = salaryCredits.length > 0 ? salaryCredits : allCredits;
  const medianCredit =
    referencePool.length === 0
      ? 0
      : referencePool.length % 2 === 1
      ? referencePool[Math.floor(referencePool.length / 2)]
      : (referencePool[referencePool.length / 2 - 1] + referencePool[referencePool.length / 2]) / 2;

  const computedRows: ComputedBankRow[] = transactions.map((row) => {
    const credit = round2(row.credit || 0);
    const debit = round2(row.debit || 0);
    const effectiveTax = estimateCcpTax(row);

    balance = round2(balance + credit - debit - effectiveTax);
    totalCredits = round2(totalCredits + credit);
    totalDebits = round2(totalDebits + debit);
    totalTaxes = round2(totalTaxes + effectiveTax);

    const upperDesig = row.designation.toUpperCase();
    if (credit > 0 && (upperDesig.includes("PAIE") || row.code.trim() === "263" || upperDesig.includes("SALAIRE"))) {
      salaryCreditCount += 1;
      salaryCreditTotal = round2(salaryCreditTotal + credit);
    }

    const isUnusualSpike =
      credit > 0 &&
      medianCredit > 0 &&
      credit >= medianCredit * 2.5 &&
      !upperDesig.includes("PAIE");

    return {
      ...row,
      credit,
      debit,
      effectiveTax,
      runningBalance: balance,
      isUnusualSpike,
    };
  });

  const cashOutRatio = totalCredits > 0 ? round2(((totalDebits + totalTaxes) / totalCredits) * 100) : 0;

  return {
    openingBalance: round2(openingBalance),
    closingBalance: balance,
    totalCredits,
    totalDebits,
    totalTaxes,
    netChange: round2(balance - openingBalance),
    salaryCreditCount,
    salaryCreditTotal,
    cashOutRatio,
    unusualSpikes: computedRows.filter((r) => r.isUnusualSpike),
    rows: computedRows,
  };
}
