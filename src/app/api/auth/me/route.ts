import { NextResponse } from "next/server";
import { getActiveUser } from "@/lib/auth";

export async function GET() {
  return NextResponse.json({ user: await getActiveUser() });
}
