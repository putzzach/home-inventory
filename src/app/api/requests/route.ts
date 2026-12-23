import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getActiveUser } from "@/lib/auth";
import { handleApiError } from "@/lib/api";

export async function GET() {
  try {
    const user = await getActiveUser();
    if (!user) return NextResponse.json({ requests: [] }, { status: 401 });
    const rows = db.prepare(`
      SELECT r.*, i.name AS item_name, i.owner_id, requester.name AS requester_name
      FROM checkout_requests r
      JOIN items i ON i.id=r.item_id
      JOIN users requester ON requester.id=r.requester_id
      WHERE r.status='pending' AND (i.owner_id=? OR r.requester_id=?)
      ORDER BY r.created_at DESC
    `).all(user.id,user.id);
    return NextResponse.json({ requests: rows });
  } catch (error) { return handleApiError(error); }
}
