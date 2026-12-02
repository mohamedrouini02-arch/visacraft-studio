import { describe, expect, it } from "vitest";
import {
  calculateAlgerianIRG,
  calculatePayslip,
  createDefaultRadhwaneLines,
} from "../payroll";
import { calculatePrimeDeRendement } from "../prime";
import { calculateBankStatement, estimateCcpTax } from "../banking";
import { syncPayslipsAndPrimesToCcp } from "../syncClientLedger";
import {
  ensureSixConsecutiveMonthlyPayslips,
  generateSixMonthCcpStatement,
} from "../ccpRandomizer";
import { RADHWANE_SAMPLE_CLIENT } from "@/lib/seed/radhwane";
import { parseDateToStampParts } from "@/lib/templates/ccpStampEngine";
import { NOURI_CCP_PRESET, paginateCcpVectorLines } from "@/lib/templates/ccpVectorTemplate";

describe("Algerian Payslip Calculation Engine", () => {
  it("computes Radhwane Damous Avril 2026 payslip to the exact centime", () => {
    const result = calculatePayslip({
      mode: "index",
      pointIndiciaire: 45,
      indiceBase: 618,
      indiceEchelon: 124,
      directSalaireDeBase: 27810,
      directIEP: 5580,
      ssRatePercent: 9,
      irgMode: "algeria_2022",
      irgFlatPercent: 10,
      irgManualAmount: 0,
      lines: createDefaultRadhwaneLines(7000),
    });

    expect(result.salaireDeBase).toBe(27810);
    expect(result.iep).toBe(5580);
    expect(result.basePlusIep).toBe(33390);
    expect(result.salaireDePoste).toBe(72841);
    expect(result.retenueSS).toBe(6555.69);
    expect(result.salaireImposable).toBe(68285.31);
    expect(result.retenueIRG).toBe(10735.6);
    expect(result.totalGains).toBe(76841);
    expect(result.totalRetenues).toBe(24291.29);
    expect(result.netAPayer).toBe(52549.71);
  });

  it("computes Mai 2026 (no pret social) and Juillet 2026 (8000 pret social)", () => {
    const mai = calculatePayslip({
      mode: "direct",
      pointIndiciaire: 45,
      indiceBase: 618,
      indiceEchelon: 124,
      directSalaireDeBase: 27810,
      directIEP: 5580,
      ssRatePercent: 9,
      irgMode: "algeria_2022",
      irgFlatPercent: 10,
      irgManualAmount: 0,
      lines: createDefaultRadhwaneLines(0),
    });
    expect(mai.totalRetenues).toBe(17291.29);
    expect(mai.netAPayer).toBe(59549.71);

    const juillet = calculatePayslip({
      mode: "direct",
      pointIndiciaire: 45,
      indiceBase: 618,
      indiceEchelon: 124,
      directSalaireDeBase: 27810,
      directIEP: 5580,
      ssRatePercent: 9,
      irgMode: "algeria_2022",
      irgFlatPercent: 10,
      irgManualAmount: 0,
      lines: createDefaultRadhwaneLines(8000),
    });
    expect(juillet.totalRetenues).toBe(25291.29);
    expect(juillet.netAPayer).toBe(51549.71);
  });

  it("exempts salaries <= 30,000 DA from IRG", () => {
    expect(calculateAlgerianIRG(29500)).toBe(0);
    expect(calculateAlgerianIRG(30000)).toBe(0);
  });
});

describe("Prime de Rendement Engine", () => {
  it("computes 3ème Trimestre 2026 Prime de Rendement accurately", () => {
    const prime = calculatePrimeDeRendement({
      baseAmount: 100170,
      tauxPrimePercent: 30,
      ssRatePercent: 9,
      irgRatePercent: 10,
      monthsInPeriod: 3,
    });

    expect(prime.grossBonus).toBe(30051);
    expect(prime.ssDeduction).toBe(2704.59);
    expect(prime.irgBase).toBe(27346.41);
    expect(prime.irgDeduction).toBe(2734.64);
    expect(prime.netAPayer).toBe(24611.77);
    expect(prime.netParMois).toBe(8203.92);
  });
});

describe("Algérie Poste CCP Statement Engine", () => {
  it("calculates exact Algérie Poste CASH and DAB withdrawal taxes", () => {
    expect(
      estimateCcpTax({
        code: "223",
        designation: "223 CASH",
        reference: "00003107 89",
        debit: 50000,
        manualTax: 0,
        autoTax: true,
      })
    ).toBe(168);

    expect(
      estimateCcpTax({
        code: "223",
        designation: "223 CASH",
        reference: "00003107 89",
        debit: 4000,
        manualTax: 0,
        autoTax: true,
      })
    ).toBe(26);

    expect(
      estimateCcpTax({
        code: "223",
        designation: "223 CASH",
        reference: "00003107 89",
        debit: 10000,
        manualTax: 0,
        autoTax: true,
      })
    ).toBe(38);

    expect(
      estimateCcpTax({
        code: "223",
        designation: "223 DAB",
        reference: "00003110 95",
        debit: 30000,
        manualTax: 0,
        autoTax: true,
      })
    ).toBe(30);

    expect(
      estimateCcpTax({
        code: "223",
        designation: "223 DAB",
        reference: "99999999 06",
        debit: 50000,
        manualTax: 0,
        autoTax: true,
      })
    ).toBe(35);
  });

  it("computes running balances across transactions and detects unusual deposits", () => {
    const summary = calculateBankStatement(-300.64, [
      {
        id: "1",
        date: "01/04/2026",
        code: "263",
        designation: "263 PAIE",
        reference: "00003000 50:",
        credit: 52549.71,
        debit: 0,
        manualTax: 0,
        autoTax: true,
      },
      {
        id: "2",
        date: "02/04/2026",
        code: "223",
        designation: "223 CASH",
        reference: "00003107 89:",
        credit: 0,
        debit: 50000,
        manualTax: 0,
        autoTax: true,
      },
      {
        id: "3",
        date: "03/04/2026",
        code: "205",
        designation: "205 TAXE",
        reference: "00000005 67:",
        credit: 0,
        debit: 10,
        manualTax: 0,
        autoTax: true,
      },
      {
        id: "4",
        date: "10/05/2026",
        code: "057",
        designation: "057 VURG",
        reference: "00003116 73:",
        credit: 300000,
        debit: 0,
        manualTax: 0,
        autoTax: true,
      },
    ]);

    expect(summary.rows[0].runningBalance).toBe(52249.07);
    expect(summary.rows[1].effectiveTax).toBe(168);
    expect(summary.rows[1].runningBalance).toBe(2081.07);
    expect(summary.rows[2].runningBalance).toBe(2071.07);
    expect(summary.unusualSpikes.length).toBe(1);
    expect(summary.unusualSpikes[0].credit).toBe(300000);
  });

  it("reproduces every running balance in Sources/Relevé CCP Nouri.pdf to the exact centime", () => {
    const summary = calculateBankStatement(
      NOURI_CCP_PRESET.openingBalance,
      NOURI_CCP_PRESET.transactions
    );
    expect(summary.rows[0].runningBalance).toBe(236740.95);
    expect(summary.rows[28].runningBalance).toBe(350853.73); // End of Page 1 (20/10/2023)
    expect(summary.closingBalance).toBe(444501.09); // End of Page 2 (21/12/2023)

    const pages = paginateCcpVectorLines(summary.rows);
    expect(pages.length).toBe(2);
    expect(pages[0].length).toBe(50);
    expect(pages[1].length).toBe(50);
  });

  it("syncs edited Payslip net pay directly into the linked client CCP statement", () => {
    const edited = structuredClone(RADHWANE_SAMPLE_CLIENT);
    // Change Mai 2026 days/loan to add a 5000 DA prêt social deduction (59549.71 -> 54549.71)
    const mai = edited.monthlyPayslips!.find((m) => m.id === "mp-rad-mai")!;
    mai.input.lines.push({
      id: "l-test-pret",
      code: "303",
      label: "Ret prêt sociale",
      kind: "deduction",
      calcMode: "fixed",
      nbrOuBase: null,
      taux: null,
      manualAmount: 5000,
      inSalaireDePoste: false,
      isTaxableIRG: false,
    });

    const synced = syncPayslipsAndPrimesToCcp(edited);
    const maiCcpRow = synced.ccpTransactions.find((r) => r.sourceLinkedId === "mp-rad-mai");
    expect(maiCcpRow?.credit).toBe(54549.71);
  });

  it("parses French/ISO/Algérie Poste export dates for dynamic stamp wheels", () => {
    expect(parseDateToStampParts("07 Jan 2024")).toEqual({
      day: "07",
      month: "01",
      year: "2024",
      ddMm: "07-01",
    });
    expect(parseDateToStampParts("28 Oct 2026")).toEqual({
      day: "28",
      month: "10",
      year: "2026",
      ddMm: "28-10",
    });
    expect(parseDateToStampParts("30/11/2026")).toEqual({
      day: "30",
      month: "11",
      year: "2026",
      ddMm: "30-11",
    });
    expect(parseDateToStampParts("2026-12-05")).toEqual({
      day: "05",
      month: "12",
      year: "2026",
      ddMm: "05-12",
    });
  });

  it("auto-fills 6 consecutive payslips and generates a balanced 6-month randomized CCP statement", () => {
    // Reduce to 1 payslip first to verify auto-expansion to 6 consecutive months
    const singleMonthClient = structuredClone(RADHWANE_SAMPLE_CLIENT);
    singleMonthClient.monthlyPayslips = [RADHWANE_SAMPLE_CLIENT.monthlyPayslips![0]];
    const expanded = ensureSixConsecutiveMonthlyPayslips(singleMonthClient);
    expect(expanded.length).toBe(6);

    const generatedNouri = generateSixMonthCcpStatement(singleMonthClient, {
      style: "nouri_dab",
      profile: "grow_savings",
      openingBalance: 100000,
      seed: 424242,
      ensureSixPayslips: true,
    });

    const summary = calculateBankStatement(
      generatedNouri.ccpOpeningBalance,
      generatedNouri.ccpTransactions
    );
    expect(generatedNouri.monthlyPayslips?.length).toBe(6);
    expect(summary.rows.every((r) => r.runningBalance >= 800)).toBe(true);
    expect(
      generatedNouri.ccpTransactions.filter((t) => t.sourceLinkedId?.startsWith("mp-")).length
    ).toBe(6);
    expect(
      generatedNouri.ccpTransactions.some((t) => t.designation === "223 DAB")
    ).toBe(true);
    expect(summary.closingBalance).toBeGreaterThan(generatedNouri.ccpOpeningBalance);

    // Radhwane mixed CASH + DAB pattern with deterministic seed
    const generatedMixed = generateSixMonthCcpStatement(RADHWANE_SAMPLE_CLIENT, {
      style: "radhwane_mixed",
      profile: "balanced",
      openingBalance: 50000,
      seed: 777,
    });
    const mixedSummary = calculateBankStatement(
      generatedMixed.ccpOpeningBalance,
      generatedMixed.ccpTransactions
    );
    expect(mixedSummary.rows.every((r) => r.runningBalance >= 800)).toBe(true);
    expect(
      generatedMixed.ccpTransactions.some((t) => t.designation === "223 CASH")
    ).toBe(true);
    expect(mixedSummary.totalTaxes).toBeGreaterThan(0);

    // Learned Example 2/3/4 pattern: CPVUE + SPVIR + 500 DA DAB + 205 TAXE
    const generatedEx2 = generateSixMonthCcpStatement(RADHWANE_SAMPLE_CLIENT, {
      style: "agency_example_v2",
      profile: "grow_savings",
      openingBalance: 180000,
      seed: 202604,
    });
    const ex2Summary = calculateBankStatement(
      generatedEx2.ccpOpeningBalance,
      generatedEx2.ccpTransactions
    );
    expect(ex2Summary.rows.every((r) => r.runningBalance >= 800)).toBe(true);
    expect(
      generatedEx2.ccpTransactions.some((t) => t.designation === "205 TAXE")
    ).toBe(true);
    expect(
      generatedEx2.ccpTransactions.some(
        (t) => t.designation === "027 CPVUE" || t.designation === "223 CASH"
      )
    ).toBe(true);
    expect(
      generatedEx2.ccpTransactions.some((t) => t.designation === "223 DAB" && t.debit === 500)
    ).toBe(true);

    // Learned El Milia single-pull savings pattern
    const generatedElmilia = generateSixMonthCcpStatement(RADHWANE_SAMPLE_CLIENT, {
      style: "elmilia_savings",
      profile: "grow_savings",
      openingBalance: 250000,
      seed: 909,
    });
    const elmiliaSummary = calculateBankStatement(
      generatedElmilia.ccpOpeningBalance,
      generatedElmilia.ccpTransactions
    );
    expect(elmiliaSummary.rows.every((r) => r.runningBalance >= 800)).toBe(true);
    expect(elmiliaSummary.closingBalance).toBeGreaterThan(250000);
  });

  it("computes exact Algérie Poste taxes for 027 CPVUE, 200 SPVIR, and micro 500 DA DAB", () => {
    expect(
      estimateCcpTax({
        code: "027",
        designation: "027 CPVUE",
        reference: "00003104 89",
        debit: 20000,
        manualTax: 0,
        autoTax: true,
      })
    ).toBe(78);
    expect(
      estimateCcpTax({
        code: "027",
        designation: "027 CPVUE",
        reference: "00003104 89",
        debit: 30000,
        manualTax: 0,
        autoTax: true,
      })
    ).toBe(108);
    expect(
      estimateCcpTax({
        code: "027",
        designation: "027 CPVUE",
        reference: "00003107 89",
        debit: 200000,
        manualTax: 0,
        autoTax: true,
      })
    ).toBe(618);
    expect(
      estimateCcpTax({
        code: "200",
        designation: "200 SPVIR",
        reference: "00123310 33",
        debit: 16000,
        manualTax: 0,
        autoTax: true,
      })
    ).toBe(15);
    expect(
      estimateCcpTax({
        code: "200",
        designation: "200 SPVIR",
        reference: "00146143 33",
        debit: 5000,
        manualTax: 0,
        autoTax: true,
      })
    ).toBe(12);
    expect(
      estimateCcpTax({
        code: "223",
        designation: "223 DAB",
        reference: "00003806 93",
        debit: 500,
        manualTax: 0,
        autoTax: true,
      })
    ).toBe(0);
  });
});
