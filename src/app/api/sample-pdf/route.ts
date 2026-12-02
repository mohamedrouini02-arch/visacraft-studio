import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  try {
    const fileParam = req.nextUrl.searchParams.get("file");
    const targetName =
      fileParam === "nouri" ? "Relevé CCP Nouri.pdf" : "Radhwane Damous.PDF";
    const pdfPath = path.join(process.cwd(), "Sources", targetName);
    const buffer = await fs.readFile(pdfPath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${targetName}"`,
      },
    });
  } catch {
    return NextResponse.json({ error: "Sample PDF not found in Sources/" }, { status: 404 });
  }
}
