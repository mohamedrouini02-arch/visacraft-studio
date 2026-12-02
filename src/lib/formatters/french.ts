const UNITS = [
  "",
  "Un",
  "Deux",
  "Trois",
  "Quatre",
  "Cinq",
  "Six",
  "Sept",
  "Huit",
  "Neuf",
  "Dix",
  "Onze",
  "Douze",
  "Treize",
  "Quatorze",
  "Quinze",
  "Seize",
  "Dix-Sept",
  "Dix-Huit",
  "Dix-Neuf",
];

const TENS = [
  "",
  "Dix",
  "Vingt",
  "Trente",
  "Quarante",
  "Cinquante",
  "Soixante",
  "Soixante-Dix",
  "Quatre-Vingt",
  "Quatre-Vingt-Dix",
];

const MONTHS_FR = [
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
];

export function numberToFrenchWords(n: number): string {
  if (n === 0) return "Zéro";
  if (n < 20) return UNITS[n];
  if (n < 70) {
    const ten = Math.floor(n / 10);
    const rem = n % 10;
    if (rem === 0) return TENS[ten];
    if (rem === 1) return `${TENS[ten]} Et Un`;
    return `${TENS[ten]} ${UNITS[rem]}`;
  }
  if (n < 80) {
    const rem = n - 60;
    if (rem === 11) return "Soixante Et Onze";
    return `Soixante ${numberToFrenchWords(rem)}`;
  }
  if (n < 100) {
    const rem = n - 80;
    if (rem === 0) return "Quatre-Vingts";
    return `Quatre-Vingt ${numberToFrenchWords(rem)}`;
  }
  if (n < 1000) {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    const prefix = h === 1 ? "Cent" : `${UNITS[h]} Cent`;
    return rem === 0 ? prefix : `${prefix} ${numberToFrenchWords(rem)}`;
  }
  if (n < 10000) {
    const th = Math.floor(n / 1000);
    const rem = n % 1000;
    const prefix = th === 1 ? "Mil" : `${UNITS[th]} Mil`;
    return rem === 0 ? prefix : `${prefix} ${numberToFrenchWords(rem)}`;
  }
  return String(n);
}

/**
 * Converts YYYY-MM-DD or DD/MM/YYYY into official Algerian Acte de Naissance dotted French words:
 * e.g. "2024-10-17" -> "Dix.Sept.Octobre..Deux.Mil.Vingt.Quatre"
 */
export function dateToCivilFrenchWords(dateStr: string): string {
  let day = 1;
  let month = 1;
  let year = 2000;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const frMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateStr.trim());

  if (isoMatch) {
    year = parseInt(isoMatch[1], 10);
    month = parseInt(isoMatch[2], 10);
    day = parseInt(isoMatch[3], 10);
  } else if (frMatch) {
    day = parseInt(frMatch[1], 10);
    month = parseInt(frMatch[2], 10);
    year = parseInt(frMatch[3], 10);
  } else {
    return dateStr;
  }

  const dayWords =
    day === 1 ? "Premier" : numberToFrenchWords(day).replace(/[\s-]+/g, ".");
  const monthWord = MONTHS_FR[(month - 1 + 12) % 12] || "Janvier";
  const yearWords = numberToFrenchWords(year).replace(/[\s-]+/g, ".");

  return `${dayWords}.${monthWord}..${yearWords}`;
}

export function formatSpacedNumber(val: number | null | undefined, useComma = false): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "";
  const fixed = val.toFixed(2);
  const [intPart, decPart] = fixed.split(".");
  const sign = intPart.startsWith("-") ? "-" : "";
  const digits = intPart.replace("-", "");
  const spaced = digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${sign}${spaced}${useComma ? "," : "."}${decPart}`;
}

export function formatIsoToFrenchDate(isoOrFr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoOrFr.trim());
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return isoOrFr;
}

export function daysBetweenDates(startIso: string, endIso: string): number {
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 0;
  return Math.max(0, Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1);
}
