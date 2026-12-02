import { NextRequest, NextResponse } from "next/server";
import {
  normalizeAgencyDb,
  readAgencyDb,
  writeAgencyDb,
  type AgencyDatabase,
} from "@/lib/storage/store";
import type {
  AppSettings,
  ClientProfile,
  DossierAuditResult,
  ReplicaTemplate,
  SavedStamp,
  TranslationDocument,
} from "@/lib/types";

export async function GET() {
  const db = await readAgencyDb();
  return NextResponse.json(db);
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as
    | { action: "save_client"; client: ClientProfile }
    | { action: "delete_client"; id: string }
    | { action: "save_template"; template: ReplicaTemplate }
    | { action: "delete_template"; id: string }
    | { action: "save_stamp"; stamp: SavedStamp }
    | { action: "delete_stamp"; id: string }
    | { action: "save_translation"; translation: TranslationDocument }
    | { action: "delete_translation"; id: string }
    | { action: "save_audit"; audit: DossierAuditResult }
    | { action: "save_settings"; settings: AppSettings }
    | { action: "import_db"; db: Partial<AgencyDatabase> };

  const db = await readAgencyDb();

  if (body.action === "import_db" && body.db) {
    const normalized = normalizeAgencyDb(body.db);
    await writeAgencyDb(normalized);
    return NextResponse.json(normalized);
  }

  if (body.action === "save_client") {
    const idx = db.clients.findIndex((c) => c.id === body.client.id);
    if (idx >= 0) db.clients[idx] = body.client;
    else db.clients.unshift(body.client);
  } else if (body.action === "delete_client") {
    db.clients = db.clients.filter((c) => c.id !== body.id);
  } else if (body.action === "save_template") {
    const idx = db.templates.findIndex((t) => t.id === body.template.id);
    if (idx >= 0) db.templates[idx] = body.template;
    else db.templates.unshift(body.template);
  } else if (body.action === "delete_template") {
    db.templates = db.templates.filter((t) => t.id !== body.id);
  } else if (body.action === "save_stamp") {
    const idx = db.stamps.findIndex((s) => s.id === body.stamp.id);
    if (idx >= 0) db.stamps[idx] = body.stamp;
    else db.stamps.unshift(body.stamp);
  } else if (body.action === "delete_stamp") {
    db.stamps = db.stamps.filter((s) => s.id !== body.id);
  } else if (body.action === "save_translation") {
    const idx = db.translations.findIndex((t) => t.id === body.translation.id);
    if (idx >= 0) db.translations[idx] = body.translation;
    else db.translations.unshift(body.translation);
  } else if (body.action === "delete_translation") {
    db.translations = db.translations.filter((t) => t.id !== body.id);
  } else if (body.action === "save_audit") {
    db.audits = [body.audit, ...db.audits.filter((a) => a.id !== body.audit.id)].slice(0, 20);
  } else if (body.action === "save_settings") {
    db.settings = { ...db.settings, ...body.settings };
  }

  await writeAgencyDb(db);
  return NextResponse.json(db);
}
