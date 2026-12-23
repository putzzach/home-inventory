import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { DEMO_SESSION_COOKIE } from "@/lib/auth";
import { DEMO_USER_IDS, DEMO_USERS } from "@/lib/constants";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const result = z.object({ userId: z.enum(DEMO_USER_IDS) }).safeParse(body);
  if (!result.success) return NextResponse.json({ error: "Choose one of the demo users" }, { status: 400 });
  const user = DEMO_USERS.find((item) => item.id === result.data.userId)!;
  const response = NextResponse.json({ user });
  response.cookies.set(DEMO_SESSION_COOKIE, user.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}
