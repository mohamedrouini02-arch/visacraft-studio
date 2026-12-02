import type { ClientProfile, MonthlyPayslipRecord, PrimeRecord } from "../types";
import type { BankTransactionRow } from "./banking";
import { calculatePayslip } from "./payroll";
import { calculatePrimeDeRendement } from "./prime";

export function frDateSortKey(ddmmyyyy: string): number {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ddmmyyyy.trim());
  if (!m) return 0;
  return Number(`${m[3]}${m[2]}${m[1]}`);
}

export function ensureClientMonthlyPayslips(client: ClientProfile): MonthlyPayslipRecord[] {
  if (client.monthlyPayslips && client.monthlyPayslips.length > 0) {
    return client.monthlyPayslips;
  }
  return [
    {
      id: "mp-default-1",
      month: "Octobre",
      year: "2026",
      payDate: "01/10/2026",
      daysWorked: 30,
      input: client.payslipInput,
    },
  ];
}

export function ensureClientPrimes(client: ClientProfile): PrimeRecord[] {
  if (client.primes && client.primes.length > 0) {
    return client.primes;
  }
  return [
    {
      id: "pr-default-1",
      title: "3ème Trimestre",
      year: "2026",
      payDate: "02/09/2026",
      daysWorked: 90,
      baseAmount: 100170,
      tauxPrimePercent: 30,
      ssRatePercent: 9,
      irgRatePercent: 10,
      monthsInPeriod: 3,
    },
  ];
}

/**
 * Connects Monthly Payslips + Primes directly to the client's CCP Statement:
 * - Updates existing linked '263 PAIE' transactions (or matches same payDate + PAIE)
 * - Appends missing '263 PAIE' salary/prime credits
 * - Keeps non-salary transactions (DAB, CASH, TAXE, VURG) intact and sorts chronologically
 */
export function syncPayslipsAndPrimesToCcp(client: ClientProfile): ClientProfile {
  const payslips = ensureClientMonthlyPayslips(client);
  const primes = ensureClientPrimes(client);
  const salaryRef = client.ccpReferenceSalary || "00003000 50";

  const nextRows: BankTransactionRow[] = client.ccpTransactions.map((r) => ({ ...r }));

  const upsertCredit = (sourceId: string, payDate: string, amount: number) => {
    const bySourceIdx = nextRows.findIndex((r) => r.sourceLinkedId === sourceId);
    if (bySourceIdx >= 0) {
      nextRows[bySourceIdx] = {
        ...nextRows[bySourceIdx],
        date: payDate,
        credit: amount,
      };
      return;
    }

    const byDateIdx = nextRows.findIndex(
      (r) =>
        r.date === payDate &&
        (r.code.trim() === "263" || r.designation.toUpperCase().includes("PAIE")) &&
        !r.sourceLinkedId
    );
    if (byDateIdx >= 0) {
      nextRows[byDateIdx] = {
        ...nextRows[byDateIdx],
        credit: amount,
        sourceLinkedId: sourceId,
      };
      return;
    }

    nextRows.push({
      id: `ccp-sync-${sourceId}`,
      date: payDate,
      code: "263",
      designation: "263 PAIE",
      reference: salaryRef,
      credit: amount,
      debit: 0,
      manualTax: 0,
      autoTax: true,
      sourceLinkedId: sourceId,
    });
  };

  for (const mp of payslips) {
    const net = calculatePayslip(mp.input).netAPayer;
    upsertCredit(mp.id, mp.payDate, net);
  }

  for (const pr of primes) {
    const net = calculatePrimeDeRendement({
      baseAmount: pr.baseAmount,
      tauxPrimePercent: pr.tauxPrimePercent,
      ssRatePercent: pr.ssRatePercent,
      irgRatePercent: pr.irgRatePercent,
      monthsInPeriod: pr.monthsInPeriod,
    }).netAPayer;
    upsertCredit(pr.id, pr.payDate, net);
  }

  // Sort chronologically while preserving relative order on identical dates
  const indexed = nextRows.map((row, originalIdx) => ({ row, originalIdx }));
  indexed.sort((a, b) => {
    const da = frDateSortKey(a.row.date);
    const db = frDateSortKey(b.row.date);
    if (da !== db) return da - db;
    return a.originalIdx - b.originalIdx;
  });

  return {
    ...client,
    monthlyPayslips: payslips,
    primes,
    ccpTransactions: indexed.map((x) => x.row),
    updatedAt: new Date().toISOString(),
  };
}
