import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { getActiveUser } from "@/lib/auth";

const allowed = new Set(["image/jpeg","image/png","image/webp","image/gif"]);

export async function POST(request: NextRequest) {
  const user = await getActiveUser();
  if (!user) return NextResponse.json({ error: "Sign in to upload" }, { status: 401 });
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No image file provided" }, { status: 400 });
  if (!allowed.has(file.type)) return NextResponse.json({ error: "Only JPEG, PNG, WebP, or GIF images are allowed" }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Image must be 5 MB or smaller" }, { status: 400 });
  const dataDir = process.env.DATA_DIR || path.join(process.cwd(),"data");
  const uploadDir = path.join(dataDir,"uploads");
  fs.mkdirSync(uploadDir,{recursive:true});
  const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "gif";
  const filename = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}.${extension}`;
  fs.writeFileSync(path.join(uploadDir,filename),Buffer.from(await file.arrayBuffer()));
  return NextResponse.json({ imagePath: `/api/uploads/${filename}` }, { status: 201 });
}
