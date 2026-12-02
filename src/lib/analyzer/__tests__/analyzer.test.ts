import { describe, expect, it } from "vitest";
import { runDossierAudit } from "@/lib/analyzer/auditEngine";
import { RADHWANE_SAMPLE_CLIENT, RADHWANE_SAMPLE_DOSSIER_DOCS } from "@/lib/seed/radhwane";
import { dateToCivilFrenchWords } from "@/lib/formatters/french";
import { evaluateReplicaFormula } from "@/lib/replication/formulaEvaluator";
import type { ReplicaElement } from "@/lib/types";

describe("Dossier Analyzer & Success Planner", () => {
  it("flags expired leave, Arabic-only docs, spelling typos, and 300k VURG spike in Radhwane sample", () => {
    const audit = runDossierAudit({
      docs: RADHWANE_SAMPLE_DOSSIER_DOCS,
      client: RADHWANE_SAMPLE_CLIENT,
      destination: "schengen_france",
      purpose: "tourism",
      travelStartDate: "2026-12-15",
      travelEndDate: "2026-12-28",
      tripDays: 14,
      referenceDateIso: "2026-11-29T00:00:00Z",
    });

    const ids = audit.issues.map((i) => i.id);
    expect(ids).toContain("iss-ar-translation");
    expect(ids).toContain("iss-leave-expired");
    expect(ids).toContain("iss-spelling-mismatch");
    expect(ids).toContain("iss-unusual-deposit");
    expect(ids).toContain("iss-no-insurance");
    expect(audit.actionPlan.length).toBeGreaterThanOrEqual(4);
    expect(audit.overallScore).toBeGreaterThan(20);
    expect(audit.overallScore).toBeLessThan(85);
  });
});

describe("French Civil Words & Formula Evaluator", () => {
  it("converts dates to dotted French civil register format", () => {
    expect(dateToCivilFrenchWords("2024-10-17")).toBe(
      "Dix.Sept.Octobre..Deux.Mil.Vingt.Quatre"
    );
    expect(dateToCivilFrenchWords("2016-01-31")).toBe(
      "Trente.Et.Un.Janvier..Deux.Mil.Seize"
    );
  });

  it("evaluates spreadsheet formulas across custom replica elements", () => {
    const elements: ReplicaElement[] = [
      {
        id: "1",
        type: "text",
        name: "salary",
        xPct: 0,
        yPct: 0,
        wPct: 10,
        hPct: 5,
        text: "72 841.00",
        fontSizePt: 11,
        fontFamily: "mono",
        fontWeight: "normal",
        color: "#000",
        align: "right",
        dir: "ltr",
        bgMask: true,
        bgMaskColor: "#fff",
      },
      {
        id: "2",
        type: "text",
        name: "bonus",
        xPct: 0,
        yPct: 10,
        wPct: 10,
        hPct: 5,
        text: "4 000,00",
        fontSizePt: 11,
        fontFamily: "mono",
        fontWeight: "normal",
        color: "#000",
        align: "right",
        dir: "ltr",
        bgMask: true,
        bgMaskColor: "#fff",
      },
    ];

    expect(evaluateReplicaFormula("=SUM(salary, bonus)", elements)).toBe("76 841.00");
    expect(evaluateReplicaFormula("=ROUND(salary * 0.09, 2)", elements)).toBe("6 555.69");
  });
});
