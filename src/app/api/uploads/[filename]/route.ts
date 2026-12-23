import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  if (!/^[A-Za-z0-9._-]+$/.test(filename)) return NextResponse.json({ error: "Invalid file" }, { status: 400 });
  const dataDir = process.env.DATA_DIR || path.join(process.cwd(),"data");
  const filePath = path.join(dataDir,"uploads",filename);
  if (!fs.existsSync(filePath)) return NextResponse.json({ error: "Image not found" }, { status: 404 });
  const buffer = fs.readFileSync(filePath);
  const ext = path.extname(filename).toLowerCase();
  const type = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".gif" ? "image/gif" : "image/jpeg";
  return new NextResponse(buffer, { headers: { "Content-Type": type, "Cache-Control": "public,max-age=31536000,immutable" } });
}
