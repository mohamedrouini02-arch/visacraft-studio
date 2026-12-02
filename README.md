# VisaCraft Studio

Precision document workspace for Algerian consular dossiers, connecting **Bulletins de Paie**, **Primes de Rendement**, **Algérie Poste CCP Statements**, and **Certified Translations & Stamps** inside unified client profiles.

## Features

- **Payslips & Primes Calculator**: Full Algerian IRG Barème 2022+ & 9% SS automatic computation, 6-month multi-sheet scheduling, vector A4 PDF export, and automatic live sync into the client's CCP ledger.
- **Algérie Poste CCP Vector Studio**: 1:1 Courier vector A4 PDF & SVG layout matching authentic Algérie Poste statements (`263 PAIE`, `223 DAB`, `223 CASH`, `027 CPVUE`, `200 SPVIR`, `205/005 TAXE`) with 6-month realistic transaction generation and dynamic-date textured postal stamps (`BORDJ-EL-BARI`, `JIJEL`, `BORDJ-ALI`, `EL MILIA`).
- **Certified Translations Desk**: Standalone A4 translator editor with pre-loaded sworn translator stamp sets (`Master YASSAD Rabeh`, `Maître LATRECHE`, `Me ARAB Youcef`), stamp cropper, and PDF export.
- **Serverless-Ready Persistence**: Works locally with `data/agency-store.json` and automatically persists changes in the browser (`localStorage`) + `/tmp` on Vercel serverless deployments, plus JSON backup export/restore in **Settings**.

## Local Development

```bash
npm install
npm run dev
```

Run tests and production verification:

```bash
npm test
npx tsc --noEmit
npm run build
```

## Deploy to Vercel

1. Push this repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com/new) (Framework Preset: **Next.js**).
3. Deploy — all stamp assets, PDF vector exporters, and client persistence work out of the box with zero required environment variables (optionally add a Gemini API key in Settings for AI-assisted translation).
