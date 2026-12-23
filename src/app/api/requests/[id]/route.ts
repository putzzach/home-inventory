import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getActiveUser } from "@/lib/auth";
import { ApiError, handleApiError, parseBody } from "@/lib/api";

const reviewSchema = z.object({
  action: z.enum(["approve", "decline"]),
  reminder: z.enum(["", "1d", "1w", "2w", "1m"]).optional().default(""),
});

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getActiveUser();
    if (!user) throw new ApiError(401, "Sign in to review requests", "UNAUTHENTICATED");
    const { id } = await params;
    const requestId = Number(id);
    const input = parseBody(reviewSchema, await request.json());
    const checkoutRequest = db.prepare("SELECT * FROM checkout_requests WHERE id=?").get(requestId) as {
      id:number; item_id:number; requester_id:string; status:string; due_at:string|null; expected_checkout_version:number;
    } | undefined;
    if (!checkoutRequest) throw new ApiError(404, "Request not found", "NOT_FOUND");
    const item = db.prepare("SELECT * FROM items WHERE id=?").get(checkoutRequest.item_id) as {
      id:number; owner_id:string; name:string; borrower_id:string|null; version:number;
    } | undefined;
    if (!item) throw new ApiError(404, "Item not found", "NOT_FOUND");
    if (item.owner_id !== user.id) throw new ApiError(403, "Only the item owner can review this request", "FORBIDDEN");
    if (checkoutRequest.status !== "pending") throw new ApiError(409, "This request is no longer pending", "STALE_REQUEST");

    if (input.action === "approve" && item.borrower_id) {
      throw new ApiError(409, "This item was checked out after the request was made. Review or refresh and create a new request.", "CHECKOUT_CONFLICT");
    }
    if (input.action === "approve" && checkoutRequest.expected_checkout_version !== item.version) {
      throw new ApiError(409, "The item changed after this request was made", "STALE_REQUEST");
    }

    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      if (input.action === "approve") {
        let dueAt = checkoutRequest.due_at;
        if (input.reminder) {
          const ms: Record<string, number> = { "1d":864e5,"1w":6048e5,"2w":12096e5,"1m":2592e6 };
          dueAt = new Date(Date.now() + ms[input.reminder]).toISOString();
        }
        db.prepare("UPDATE items SET borrower_id=?,checked_out_at=?,due_at=?,updated_at=?,version=version+1 WHERE id=?")
          .run(checkoutRequest.requester_id,now,dueAt,now,item.id);
        db.prepare("UPDATE checkout_requests SET status='approved',reviewed_at=? WHERE id=?").run(now,requestId);
        db.prepare("INSERT INTO notifications(user_id,type,message,item_id,request_id) VALUES (?,?,?,?,?)")
          .run(checkoutRequest.requester_id,"request_approved",`Your request for “${item.name}” was approved.`,item.id,requestId);
      } else {
        db.prepare("UPDATE checkout_requests SET status='declined',reviewed_at=? WHERE id=?").run(now,requestId);
        db.prepare("INSERT INTO notifications(user_id,type,message,item_id,request_id) VALUES (?,?,?,?,?)")
          .run(checkoutRequest.requester_id,"request_declined",`Your request for “${item.name}” was declined.`,item.id,requestId);
      }
    });
    tx();
    return NextResponse.json({ ok: true });
  } catch (error) { return handleApiError(error); }
}
