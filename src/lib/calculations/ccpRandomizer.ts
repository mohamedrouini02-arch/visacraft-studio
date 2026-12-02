import type { ClientProfile, MonthlyPayslipRecord } from "../types";
import { type BankTransactionRow, estimateCcpTax } from "./banking";
import { calculatePayslip, round2 } from "./payroll";
import { calculatePrimeDeRendement } from "./prime";
import { ensureClientMonthlyPayslips, ensureClientPrimes, frDateSortKey } from "./syncClientLedger";

export type CcpRandomizerStyle =
  | "agency_example_v2"
  | "nouri_dab"
  | "elmilia_savings"
  | "radhwane_mixed";
export type CcpSpendProfile = "grow_savings" | "balanced" | "active_cash";

export interface CcpRandomizerOptions {
  style?: CcpRandomizerStyle;
  profile?: CcpSpendProfile;
  openingBalance?: number;
  seed?: number;
  ensureSixPayslips?: boolean;
}

const FR_MONTHS = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
] as const;

const CCP_SHORT_MONTHS = [
  "Jan",
  "Fev",
  "Mar",
  "Avr",
  "Mai",
  "Jun",
  "Jul",
  "Aou",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const ATM_REFS_NOURI = [
  "00003106 78",
  "00003107 78",
  "00003107 54",
  "00003108 54",
  "00003108 23",
  "00003800 82",
  "00003102 35",
  "00003130 74",
  "00003084 39",
];

const TAX_REFS_005 = [
  "00003102 67",
  "00003013 54",
  "00003102 82",
  "00003812 67",
  "00003800 67",
  "00003100 35",
  "00003106 98",
  "00003812 39",
  "00003067 39",
];

const COUNTER_REFS = [
  "00003107 89",
  "00000012 35",
  "00000018 45",
  "00000021 63",
];

const CPVUE_REFS = ["00003104 89", "00003107 89"];
const SPVIR_REFS = ["00123310 33", "00146143 33"];
const EXAMPLE2_DAB_REFS = ["00003806 93", "00003110 95", "00003812 36", "00003131 72"];

function createPrng(seed: number): () => number {
  let state = (seed >>> 0) || 1337;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function daysInMonth(year: number, month1To12: number): number {
  return new Date(year, month1To12, 0).getDate();
}

function formatFrDate(year: number, month1To12: number, day: number): string {
  const clamped = Math.max(1, Math.min(day, daysInMonth(year, month1To12)));
  return `${String(clamped).padStart(2, "0")}/${String(month1To12).padStart(2, "0")}/${year}`;
}

export function formatCcpIssuedDate(ddmmyyyy: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ddmmyyyy.trim());
  if (!m) return ddmmyyyy;
  const monthIdx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${m[1]} ${CCP_SHORT_MONTHS[monthIdx]} ${m[3]}`;
}

function monthNameToNumber(monthName: string): number {
  const normalized = monthName
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const list = FR_MONTHS.map((m) =>
    m.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  );
  const idx = list.indexOf(normalized);
  return idx >= 0 ? idx + 1 : 10;
}

function parseMonthYearFromPayslip(mp: MonthlyPayslipRecord): { year: number; month: number } {
  const m = /^\d{2}\/(\d{2})\/(\d{4})$/.exec(mp.payDate.trim());
  if (m) {
    return { year: Number(m[2]), month: Number(m[1]) };
  }
  const yr = Number(mp.year) || 2026;
  const mo = monthNameToNumber(mp.month);
  return { year: yr, month: mo };
}

/**
 * Ensures the client has at least 6 consecutive monthly payslips ending at their latest existing payslip.
 * Existing edited months are preserved untouched so user edits to any month never get overwritten.
 */
export function ensureSixConsecutiveMonthlyPayslips(client: ClientProfile): MonthlyPayslipRecord[] {
  const baseList = ensureClientMonthlyPayslips(client).slice();
  baseList.sort((a, b) => frDateSortKey(a.payDate) - frDateSortKey(b.payDate));

  if (baseList.length >= 6) {
    return baseList;
  }

  const anchor = baseList[baseList.length - 1];
  const { year: endYear, month: endMonth } = parseMonthYearFromPayslip(anchor);
  const existingByYm = new Map<string, MonthlyPayslipRecord>();
  for (const item of baseList) {
    const ym = parseMonthYearFromPayslip(item);
    existingByYm.set(`${ym.year}-${ym.month}`, item);
  }

  const out: MonthlyPayslipRecord[] = [];
  for (let offset = 5; offset >= 0; offset--) {
    let y = endYear;
    let m = endMonth - offset;
    while (m <= 0) {
      m += 12;
      y -= 1;
    }
    const key = `${y}-${m}`;
    const existing = existingByYm.get(key);
    if (existing) {
      out.push(existing);
    } else {
      const clonedInput = {
        ...anchor.input,
        lines: anchor.input.lines.map((l) => ({ ...l })),
      };
      out.push({
        id: `mp-auto-${y}-${String(m).padStart(2, "0")}`,
        month: FR_MONTHS[m - 1],
        year: String(y),
        payDate: formatFrDate(y, m, 2),
        daysWorked: anchor.daysWorked || 30,
        input: clonedInput,
      });
    }
  }

  return out;
}

/**
 * Generates a realistic 6-month Algérie Poste CCP statement grounded in the client's Payslips & Primes,
 * modeled on real transactions observed in Sources/Relevé CCP Nouri.pdf and Sources/Radhwane Damous.PDF.
 */
export function generateSixMonthCcpStatement(
  client: ClientProfile,
  options: CcpRandomizerOptions = {}
): ClientProfile {
  const {
    style = "agency_example_v2",
    profile = "balanced",
    seed = Math.floor(Date.now() % 2147483647),
    ensureSixPayslips = true,
  } = options;

  const rng = createPrng(seed);
  const allPayslips = ensureSixPayslips
    ? ensureSixConsecutiveMonthlyPayslips(client)
    : ensureClientMonthlyPayslips(client).slice().sort((a, b) => frDateSortKey(a.payDate) - frDateSortKey(b.payDate));

  // Focus the statement window on the latest 6 consecutive payslip months
  const windowPayslips = allPayslips.slice(-6);
  const salaryRef = client.ccpReferenceSalary || "00003026 98";
  const allPrimes = ensureClientPrimes(client);

  const firstYm = parseMonthYearFromPayslip(windowPayslips[0]);
  const lastYm = parseMonthYearFromPayslip(windowPayslips[windowPayslips.length - 1]);
  const minWindowKey = firstYm.year * 10000 + firstYm.month * 100 + 1;
  const maxWindowKey =
    lastYm.year * 10000 + lastYm.month * 100 + daysInMonth(lastYm.year, lastYm.month);

  const avgNetPay =
    windowPayslips.reduce((sum, mp) => sum + calculatePayslip(mp.input).netAPayer, 0) /
    Math.max(1, windowPayslips.length);

  const openingBalance =
    options.openingBalance !== undefined
      ? round2(Math.max(0, options.openingBalance))
      : client.ccpOpeningBalance > 0
      ? round2(client.ccpOpeningBalance)
      : round2(Math.max(25000, Math.round((avgNetPay * 1.35) / 100) * 100));

  const targetSpendRange: [number, number] =
    profile === "grow_savings"
      ? [0.64, 0.76]
      : profile === "active_cash"
      ? [0.87, 0.95]
      : [0.76, 0.86];

  const rows: BankTransactionRow[] = [];
  let runningBalance = openingBalance;
  const MIN_BALANCE_FLOOR = 800;

  const pushTx = (row: BankTransactionRow): boolean => {
    const effTax = estimateCcpTax(row);
    if (row.debit > 0) {
      const nextBal = round2(runningBalance + row.credit - row.debit - effTax);
      if (nextBal < MIN_BALANCE_FLOOR) {
        return false;
      }
      runningBalance = nextBal;
    } else {
      runningBalance = round2(runningBalance + row.credit);
    }
    rows.push(row);
    return true;
  };

  windowPayslips.forEach((mp, idx) => {
    const { year, month } = parseMonthYearFromPayslip(mp);
    const maxDay = daysInMonth(year, month);
    const netPay = calculatePayslip(mp.input).netAPayer;

    // Determine salary pay day
    const payDayMatch = /^(\d{2})\/\d{2}\/\d{4}$/.exec(mp.payDate.trim());
    const payDay = payDayMatch ? Number(payDayMatch[1]) : 2;
    const payDateStr = formatFrDate(year, month, payDay);

    // 1. Monthly linked PAIE credit
    pushTx({
      id: `ccp-sync-${mp.id}`,
      date: payDateStr,
      code: "263",
      designation: "263 PAIE",
      reference: salaryRef,
      credit: netPay,
      debit: 0,
      manualTax: 0,
      autoTax: true,
      sourceLinkedId: mp.id,
    });

    // Include any client Primes that land in this month
    const monthPrimes = allPrimes.filter((pr) => {
      const pm = /^\d{2}\/(\d{2})\/(\d{4})$/.exec(pr.payDate.trim());
      if (!pm) return false;
      return Number(pm[2]) === year && Number(pm[1]) === month;
    });

    let monthInflow = netPay;
    for (const pr of monthPrimes) {
      const prNet = calculatePrimeDeRendement({
        baseAmount: pr.baseAmount,
        tauxPrimePercent: pr.tauxPrimePercent,
        ssRatePercent: pr.ssRatePercent,
        irgRatePercent: pr.irgRatePercent,
        monthsInPeriod: pr.monthsInPeriod,
      }).netAPayer;
      pushTx({
        id: `ccp-sync-${pr.id}`,
        date: pr.payDate,
        code: "263",
        designation: "263 PAIE",
        reference: salaryRef,
        credit: prNet,
        debit: 0,
        manualTax: 0,
        autoTax: true,
        sourceLinkedId: pr.id,
      });
      monthInflow += prNet;
    }

    // 2. Plan realistic monthly withdrawals modeled on real Nouri / Radhwane statements
    const ratio =
      targetSpendRange[0] + rng() * (targetSpendRange[1] - targetSpendRange[0]);
    let remainingTargetSpend = Math.round((monthInflow * ratio) / 100) * 100;

    // Helper to clamp amount to 1000 DA steps if budget & balance allow
    const tryWithdraw = (
      day: number,
      mode: "DAB" | "DAB_500" | "CASH" | "CPVUE" | "SPVIR" | "TAXE_005" | "TAXE_205",
      desiredAmount: number,
      ref: string,
      tag: string
    ): boolean => {
      const dateStr = formatFrDate(year, month, Math.min(day, maxDay));
      if (mode === "TAXE_005" || mode === "TAXE_205") {
        const ok = pushTx({
          id: `gen-${idx}-${tag}-${dateStr.replace(/\//g, "")}`,
          date: dateStr,
          code: mode === "TAXE_005" ? "005" : "205",
          designation: mode === "TAXE_005" ? "005 TAXE" : "205 TAXE",
          reference: ref,
          credit: 0,
          debit: desiredAmount,
          manualTax: 0,
          autoTax: true,
        });
        if (ok) remainingTargetSpend = Math.max(0, remainingTargetSpend - desiredAmount);
        return ok;
      }

      if (mode === "DAB_500") {
        const ok = pushTx({
          id: `gen-${idx}-${tag}-${dateStr.replace(/\//g, "")}`,
          date: dateStr,
          code: "223",
          designation: "223 DAB",
          reference: ref,
          credit: 0,
          debit: 500,
          manualTax: 0,
          autoTax: true,
        });
        if (ok) remainingTargetSpend = Math.max(0, remainingTargetSpend - 500);
        return ok;
      }

      const maxAffordable = Math.floor((runningBalance - MIN_BALANCE_FLOOR - 220) / 1000) * 1000;
      const amt = Math.min(desiredAmount, maxAffordable);
      if (amt < 1000) return false;

      const metaMap = {
        CASH: { code: "223", designation: "223 CASH" },
        CPVUE: { code: "027", designation: "027 CPVUE" },
        SPVIR: { code: "200", designation: "200 SPVIR" },
        DAB: { code: "223", designation: "223 DAB" },
      }[mode];

      const ok = pushTx({
        id: `gen-${idx}-${tag}-${dateStr.replace(/\//g, "")}`,
        date: dateStr,
        code: metaMap.code,
        designation: metaMap.designation,
        reference: ref,
        credit: 0,
        debit: amt,
        manualTax: 0,
        autoTax: true,
      });
      if (ok) remainingTargetSpend = Math.max(0, remainingTargetSpend - amt);
      return ok;
    };

    const earlyDay = Math.min(maxDay - 3, Math.max(payDay + 1, randInt(rng, 4, 7)));
    const midDay = Math.min(maxDay - 2, Math.max(earlyDay + 2, randInt(rng, 8, 14)));
    const lateDay = Math.min(maxDay - 1, Math.max(midDay + 4, randInt(rng, 19, 27)));

    if (style === "agency_example_v2") {
      // Learned from Sources/Relevé CCP Example 2/3/4.pdf, Benkouar Houssam, Rouini & med ccp.xlsx:
      // 205 TAXE (00000005 67, 10 DA) + mix of 223 DAB / 223 CASH / 027 CPVUE / 200 SPVIR + 500 DA DABs
      const opDay1 = Math.min(earlyDay, payDay + randInt(rng, 1, 3));
      tryWithdraw(opDay1, "TAXE_205", 10, "00000005 67", "ex-t1");

      const primaryAmt = Math.max(
        10000,
        Math.min(40000, Math.round((remainingTargetSpend * (0.42 + rng() * 0.14)) / 1000) * 1000)
      );
      const useCpvueFirst = idx % 2 === 1 && rng() < 0.72;
      const useCashFirst = !useCpvueFirst && rng() < 0.55;
      tryWithdraw(
        opDay1,
        useCpvueFirst ? "CPVUE" : useCashFirst ? "CASH" : "DAB",
        primaryAmt,
        useCpvueFirst
          ? pick(rng, CPVUE_REFS)
          : useCashFirst
          ? pick(rng, COUNTER_REFS)
          : pick(rng, EXAMPLE2_DAB_REFS),
        "ex-op1"
      );

      // Periodic standalone 205 TAXE (10 DA) mid-month
      if (rng() < 0.75) {
        tryWithdraw(Math.max(opDay1 + 2, midDay - 2), "TAXE_205", 10, "00000005 67", "ex-t2");
      }

      // Optional 200 SPVIR (5k-16k) on select months OR mid-month 223 CASH / 027 CPVUE
      if (idx % 3 === 2 && remainingTargetSpend >= 8000) {
        const spvirAmt = Math.min(16000, Math.max(5000, Math.round((remainingTargetSpend * 0.35) / 1000) * 1000));
        tryWithdraw(midDay, "SPVIR", spvirAmt, pick(rng, SPVIR_REFS), "ex-spvir");
      } else if (remainingTargetSpend >= 15000) {
        const midAmt = Math.max(
          8000,
          Math.min(30000, Math.round((remainingTargetSpend * 0.48) / 1000) * 1000)
        );
        tryWithdraw(midDay, "TAXE_205", 10, "00000005 67", "ex-t3");
        tryWithdraw(
          midDay,
          rng() < 0.6 ? "CPVUE" : "DAB",
          midAmt,
          rng() < 0.6 ? pick(rng, CPVUE_REFS) : pick(rng, EXAMPLE2_DAB_REFS),
          "ex-op2"
        );
      }

      // Signature micro 500 DA DAB (00003806 93, 0 tax)
      if (runningBalance > 3000 && rng() < 0.85) {
        const d500Day = Math.min(maxDay - 1, midDay + randInt(rng, 2, 5));
        tryWithdraw(d500Day, "DAB_500", 500, "00003806 93", "ex-d500a");
      }

      // Late-month 223 DAB + optional second 500 DA DAB
      const lateAmt = Math.max(
        5000,
        Math.min(35000, Math.round(remainingTargetSpend / 1000) * 1000)
      );
      if (lateAmt >= 5000) {
        if (rng() < 0.7) {
          tryWithdraw(lateDay, "TAXE_205", 10, "00000005 67", "ex-t4");
        }
        tryWithdraw(lateDay, "DAB", lateAmt, pick(rng, EXAMPLE2_DAB_REFS), "ex-op3");
      }
      if (idx % 2 === 0 && runningBalance > 2000 && lateDay < maxDay) {
        tryWithdraw(Math.min(maxDay, lateDay + 1), "DAB_500", 500, "00003806 93", "ex-d500b");
      }
    } else if (style === "elmilia_savings") {
      // Learned from D:\Visa Files\Archive\ALGERIE POSTE -.pdf (El Milia clean single-pull savings pattern)
      const pullDay = Math.min(maxDay - 1, Math.max(payDay + 1, randInt(rng, 3, 5)));
      tryWithdraw(pullDay, "TAXE_205", 10, "00000015 15", "em-tax");
      const pullAmt = Math.max(
        10000,
        Math.min(60000, Math.round(remainingTargetSpend / 1000) * 1000)
      );
      const emRef = rng() < 0.7 ? "99999999 06" : "00003812 57";
      tryWithdraw(pullDay, "DAB", pullAmt, emRef, "em-dab");
    } else if (style === "nouri_dab") {
      // Optional SMS / card fee in first/second month (like Nouri's 200 DA / 350 DA / 15 DA)
      if (idx === 0 && rng() < 0.7) {
        tryWithdraw(payDay + 1, "TAXE_205", rng() < 0.5 ? 200 : 15, "99999999 22", "sms0");
      } else if (idx === 1 && rng() < 0.55) {
        tryWithdraw(Math.min(28, maxDay), "TAXE_205", 350, "99999999 25", "card1");
      }

      // Paired small DAB (2 500 + 1 500) on the same day, zero ATM tax, authentic to Nouri PDF
      const pairFirst = rng() < 0.5 ? 2500 : 1500;
      const pairSecond = pairFirst === 2500 ? 1500 : 2500;
      const pairDay = rng() < 0.5 ? earlyDay : midDay;
      const pairRef = pick(rng, ATM_REFS_NOURI);

      if (remainingTargetSpend >= 4500 && runningBalance > 6000) {
        pushTx({
          id: `gen-${idx}-pairA`,
          date: formatFrDate(year, month, pairDay),
          code: "223",
          designation: "223 DAB",
          reference: pairRef,
          credit: 0,
          debit: pairFirst,
          manualTax: 0,
          autoTax: true,
        }) && (remainingTargetSpend = Math.max(0, remainingTargetSpend - pairFirst));

        pushTx({
          id: `gen-${idx}-pairB`,
          date: formatFrDate(year, month, pairDay),
          code: "223",
          designation: "223 DAB",
          reference: pairRef,
          credit: 0,
          debit: pairSecond,
          manualTax: 0,
          autoTax: true,
        }) && (remainingTargetSpend = Math.max(0, remainingTargetSpend - pairSecond));
      }

      // Main early/mid DAB withdrawal (+ occasional 005 TAXE 10 DA on same day)
      const firstShare = Math.round((remainingTargetSpend * (0.42 + rng() * 0.14)) / 1000) * 1000;
      const firstAmt = Math.max(5000, Math.min(35000, firstShare));
      const mainEarlyDay = pairDay === earlyDay ? midDay : earlyDay;
      if (rng() < 0.78) {
        tryWithdraw(mainEarlyDay, "TAXE_005", 10, pick(rng, TAX_REFS_005), "tax-e");
      }
      tryWithdraw(mainEarlyDay, "DAB", firstAmt, pick(rng, ATM_REFS_NOURI), "dab-e");

      // Extra mid-late DAB if higher salary leaves substantial target spend
      if (remainingTargetSpend >= 22000) {
        const midPullDay = Math.min(lateDay - 3, mainEarlyDay + randInt(rng, 4, 7));
        const midPullAmt = Math.max(
          5000,
          Math.min(25000, Math.round((remainingTargetSpend * 0.48) / 1000) * 1000)
        );
        tryWithdraw(midPullDay, "DAB", midPullAmt, pick(rng, ATM_REFS_NOURI), "dab-m");
      }

      // Late-month DAB (+ occasional 005 TAXE 10 DA)
      const lateAmt = Math.max(
        4000,
        Math.min(30000, Math.round(remainingTargetSpend / 1000) * 1000)
      );
      if (lateAmt >= 4000) {
        if (rng() < 0.65) {
          tryWithdraw(lateDay, "TAXE_005", 10, pick(rng, TAX_REFS_005), "tax-l");
        }
        tryWithdraw(lateDay, "DAB", lateAmt, pick(rng, ATM_REFS_NOURI), "dab-l");
      }
    } else {
      // radhwane_mixed: Mixes 223 CASH counter pulls + 223 DAB + occasional 205 TAXE 10 DA
      if (idx % 2 === 0 && rng() < 0.75) {
        tryWithdraw(earlyDay, "TAXE_205", 10, "00000005 67", "rtax");
      }

      const cashAmt = Math.max(
        8000,
        Math.min(45000, Math.round((remainingTargetSpend * (0.45 + rng() * 0.15)) / 1000) * 1000)
      );
      tryWithdraw(earlyDay, "CASH", cashAmt, pick(rng, COUNTER_REFS), "rcash-e");

      // Small DAB top-up
      if (remainingTargetSpend >= 4000) {
        tryWithdraw(midDay, "DAB", pick(rng, [1000, 2000, 3000, 5000] as const), pick(rng, ATM_REFS_NOURI), "rdab-m");
      }

      // Second CASH or large DAB late month
      const secondAmt = Math.max(
        5000,
        Math.min(40000, Math.round(remainingTargetSpend / 1000) * 1000)
      );
      if (secondAmt >= 5000) {
        tryWithdraw(
          lateDay,
          rng() < 0.55 ? "CASH" : "DAB",
          secondAmt,
          rng() < 0.55 ? pick(rng, COUNTER_REFS) : pick(rng, ATM_REFS_NOURI),
          "rmix-l"
        );
      }
    }

    // Preserve prime window dates outside month boundary
    void minWindowKey;
    void maxWindowKey;
  });

  // Sort chronologically preserving same-date ordering (PAIE before debits, 005 TAXE before DAB)
  const indexed = rows.map((row, originalIdx) => ({ row, originalIdx }));
  indexed.sort((a, b) => {
    const da = frDateSortKey(a.row.date);
    const db = frDateSortKey(b.row.date);
    if (da !== db) return da - db;
    return a.originalIdx - b.originalIdx;
  });

  const periodStart = formatFrDate(firstYm.year, firstYm.month, 1);
  const lastDay = daysInMonth(lastYm.year, lastYm.month);
  const periodEnd = formatFrDate(lastYm.year, lastYm.month, lastDay);

  return {
    ...client,
    monthlyPayslips: allPayslips,
    primes: allPrimes,
    ccpOpeningBalance: openingBalance,
    ccpPeriodStart: periodStart,
    ccpPeriodEnd: periodEnd,
    ccpIssuedDate: formatCcpIssuedDate(periodEnd),
    ccpTransactions: indexed.map((item) => item.row),
    updatedAt: new Date().toISOString(),
  };
}
