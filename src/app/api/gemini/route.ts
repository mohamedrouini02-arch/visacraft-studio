import { NextRequest, NextResponse } from "next/server";
import { readAgencyDb } from "@/lib/storage/store";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      mode: "replicate" | "audit" | "translate";
      imageBase64?: string;
      mimeType?: string;
      promptContext?: string;
      targetLang?: string;
      apiKeyOverride?: string;
    };

    const db = await readAgencyDb();
    const apiKey = body.apiKeyOverride?.trim() || db.settings.geminiApiKey?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "No Gemini API key configured. Add it in Settings or use the built-in local OCR & template engine." },
        { status: 400 }
      );
    }

    const parts: Array<Record<string, unknown>> = [];

    if (body.mode === "replicate") {
      parts.push({
        text: `You are a precision document layout replicator for a travel & visa agency.
Analyze this uploaded document image and return ONLY valid JSON (no markdown fences) with:
{
  "detectedKind": "bulletin_paie | prime_rendement | releve_ccp | attestation_solde | acte_naissance | acte_mariage | fiche_familiale | attestation_travail | titre_conge | custom_replica",
  "title": "short document title",
  "elements": [
    {
      "id": "el-1",
      "type": "text | formula",
      "name": "machine_field_name",
      "xPct": 0-100,
      "yPct": 0-100,
      "wPct": 5-95,
      "hPct": 2-20,
      "text": "exact transcribed text",
      "formula": "optional =expression if calculated",
      "fontSizePt": 8-18,
      "fontFamily": "serif | sans | mono | arabic",
      "fontWeight": "normal | bold",
      "color": "#111827",
      "align": "left | center | right",
      "dir": "ltr | rtl",
      "bgMask": true,
      "bgMaskColor": "#ffffff"
    }
  ]
}
Transcribe all visible headers, labels, fields, table rows, and numeric values accurately at their exact percentage coordinates.`,
      });
    } else if (body.mode === "translate") {
      parts.push({
        text: `You are a certified sworn translator for official government, employment, banking, and civil status visa documents.
Translate this uploaded document accurately into ${body.targetLang || "French"} and return ONLY valid JSON (no markdown fences):
{
  "headerCountry": "top country header translated",
  "headerMinistry": "ministry / institution translated",
  "headerSubtitle": "department / sub-header translated",
  "referenceLine": "document reference number line",
  "documentTitle": "main document title translated",
  "bodyParagraphs": ["paragraph 1", "paragraph 2", "..."],
  "footerPlaceDate": "place and date line translated",
  "translatorCertificationLine": "certified translation mention"
}
Preserve all names, dates, numbers, and legal references accurately. Additional text context: ${body.promptContext ?? ""}`,
      });
    } else {
      parts.push({
        text: `You are an expert senior consular visa consultant for an Algerian & international travel agency.
Review this client's visa dossier context and give a concise, practical JSON response (no markdown fences):
{
  "executiveSummary": "2-3 sentences evaluating the dossier's approval chances and top risks",
  "extraTips": ["actionable tip 1", "actionable tip 2", "actionable tip 3"],
  "suggestedCoverLetterPoints": ["point 1", "point 2"]
}
Context: ${body.promptContext ?? ""}`,
      });
    }

    if (body.imageBase64) {
      const cleanBase64 = body.imageBase64.replace(/^data:[^;]+;base64,/, "");
      parts.push({
        inline_data: {
          mime_type: body.mimeType || "image/png",
          data: cleanBase64,
        },
      });
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { temperature: 0.1 },
        }),
      }
    );

    if (!res.ok) {
      const errTxt = await res.text();
      return NextResponse.json({ error: `Gemini API error: ${errTxt}` }, { status: 502 });
    }

    const data = await res.json();
    const textOut: string =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
    const jsonClean = textOut.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(jsonClean);
    return NextResponse.json({ ok: true, result: parsed });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to run Gemini analysis" },
      { status: 500 }
    );
  }
}
