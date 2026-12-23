import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getActiveUser } from "@/lib/auth";
import { handleApiError } from "@/lib/api";

export async function GET() {
  try {
    const user = await getActiveUser();
    if (!user) return NextResponse.json({ notifications: [], unreadCount: 0 }, { status: 401 });
    const notifications = db.prepare("SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100").all(user.id);
    const unread = db.prepare("SELECT COUNT(*) AS count FROM notifications WHERE user_id=? AND read_at IS NULL").get(user.id) as {count:number};
    return NextResponse.json({ notifications, unreadCount: unread.count });
  } catch (error) { return handleApiError(error); }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getActiveUser();
    if (!user) return NextResponse.json({ error: "Sign in" }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const now = new Date().toISOString();
    if (body.all) {
      db.prepare("UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL").run(now,user.id);
    } else if (typeof body.id === "number") {
      const result = db.prepare("UPDATE notifications SET read_at=? WHERE id=? AND user_id=?").run(now,body.id,user.id);
      if (result.changes === 0) return NextResponse.json({ error: "Notification not found" }, { status: 404 });
    } else {
      return NextResponse.json({ error: "Provide notification id or all" }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) { return handleApiError(error); }
}
