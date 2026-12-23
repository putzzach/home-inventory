import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getActiveUser } from "@/lib/auth";
import { DEMO_USER_IDS, DEMO_USERS } from "@/lib/constants";
import { ApiError, handleApiError, parseBody } from "@/lib/api";

const reminderSchema = z.enum(["", "1d", "1w", "2w", "1m"]).default("");
const checkoutSchema = z.object({ action: z.enum(["request","force","assign","return"]), borrowerId: z.enum(DEMO_USER_IDS).optional(), reminder: reminderSchema });

function reminderDate(reminder: string) {
  if (!reminder) return null;
  const now = new Date();
  const days = reminder === "1d" ? 1 : reminder === "1w" ? 7 : reminder === "2w" ? 14 : 30;
  now.setDate(now.getDate() + days);
  return now.toISOString();
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getActiveUser();
    if (!user) throw new ApiError(401, "Sign in to manage this item", "UNAUTHENTICATED");
    const { id } = await params;
    const itemId = Number(id);
    const input = parseBody(checkoutSchema, await request.json());
    const item = db.prepare("SELECT * FROM items WHERE id=?").get(itemId) as {id:number; owner_id:string; borrower_id:string|null; name:string; version:number}|undefined;
    if (!item) throw new ApiError(404, "Item not found", "NOT_FOUND");
    const notify = db.prepare("INSERT INTO notifications(user_id,type,message,item_id,request_id) VALUES (?,?,?,?,?)");
    const now = new Date().toISOString();

    if (input.action === "request") {
      if (item.owner_id === user.id) throw new ApiError(409, "Owners cannot request their own item", "OWNER_REQUEST");
      if (item.borrower_id === user.id) throw new ApiError(409, "You already have this item checked out", "ALREADY_CHECKED_OUT");
      const existing = db.prepare("SELECT id FROM checkout_requests WHERE item_id=? AND requester_id=? AND status='pending'").get(itemId,user.id);
      if (existing) throw new ApiError(409, "A pending request already exists", "DUPLICATE_REQUEST");
      const tx = db.transaction(() => {
        const result = db.prepare("INSERT INTO checkout_requests(item_id,requester_id,status,expected_checkout_version,due_at) VALUES (?,?,?,?,?)")
          .run(itemId,user.id,"pending",item.version,input.reminder ? reminderDate(input.reminder) : null);
        notify.run(item.owner_id,"checkout_request",`${user.name} requested “${item.name}”.`,itemId,result.lastInsertRowid);
      });
      tx();
      return NextResponse.json({ ok: true });
    }

    if (input.action === "force") {
      if (item.owner_id === user.id) throw new ApiError(409, "Use owner assignment for your own item", "OWNER_ASSIGNMENT");
      const due = reminderDate(input.reminder);
      const tx = db.transaction(() => {
        db.prepare("UPDATE items SET borrower_id=?,checked_out_at=?,due_at=?,updated_at=?,version=version+1 WHERE id=?")
          .run(user.id,now,due,now,itemId);
        notify.run(item.owner_id,"force_checkout",`${user.name} force-checked out “${item.name}”.`,itemId,null);
      });
      tx();
      return NextResponse.json({ ok: true });
    }

    if (input.action === "assign") {
      if (item.owner_id !== user.id) throw new ApiError(403, "Only the owner can assign a checkout", "FORBIDDEN");
      if (!input.borrowerId) throw new ApiError(400, "Choose a borrower");
      if (!DEMO_USERS.some((candidate) => candidate.id === input.borrowerId)) throw new ApiError(400, "Invalid borrower");
      const due = reminderDate(input.reminder);
      db.prepare("UPDATE items SET borrower_id=?,checked_out_at=?,due_at=?,updated_at=?,version=version+1 WHERE id=?")
        .run(input.borrowerId,now,due,now,itemId);
      notify.run(input.borrowerId,"checkout_assigned",`${user.name} assigned “${item.name}” to you.`,itemId,null);
      return NextResponse.json({ ok: true });
    }

    if (input.action === "return") {
      if (item.owner_id !== user.id && item.borrower_id !== user.id) throw new ApiError(403, "Only the borrower or owner can return this item", "FORBIDDEN");
      if (!item.borrower_id) throw new ApiError(409, "This item is already available", "NOT_CHECKED_OUT");
      const tx = db.transaction(() => {
        db.prepare("UPDATE items SET borrower_id=NULL,checked_out_at=NULL,due_at=NULL,updated_at=?,version=version+1 WHERE id=?").run(now,itemId);
        notify.run(item.owner_id,"item_returned",`${user.name} returned “${item.name}”.`,itemId,null);
      });
      tx();
      return NextResponse.json({ ok: true });
    }
    throw new ApiError(400, "Invalid checkout action");
  } catch (error) { return handleApiError(error); }
}
