import { round2 } from "./payroll";

export interface PrimeInput {
  baseAmount: number;
  tauxPrimePercent: number;
  ssRatePercent: number;
  irgRatePercent: number;
  monthsInPeriod: number;
}

export interface PrimeResult {
  grossBonus: number;
  ssDeduction: number;
  irgBase: number;
  irgDeduction: number;
  netAPayer: number;
  netParMois: number;
}

export function calculatePrimeDeRendement(input: PrimeInput): PrimeResult {
  const grossBonus = round2(input.baseAmount * (input.tauxPrimePercent / 100));
  const ssDeduction = round2(grossBonus * (input.ssRatePercent / 100));
  const irgBase = round2(Math.max(0, grossBonus - ssDeduction));
  const irgDeduction = round2(irgBase * (input.irgRatePercent / 100));
  const netAPayer = round2(grossBonus - ssDeduction - irgDeduction);
  const months = Math.max(1, input.monthsInPeriod || 3);
  const netParMois = round2(netAPayer / months);

  return {
    grossBonus,
    ssDeduction,
    irgBase,
    irgDeduction,
    netAPayer,
    netParMois,
  };
}
