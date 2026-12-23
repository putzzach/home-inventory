import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getActiveUser } from "@/lib/auth";
import { ApiError, handleApiError, parseBody } from "@/lib/api";

const itemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(40),
  location: z.string().trim().max(120).optional().or(z.literal("")),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  imagePath: z.string().trim().max(500).optional().or(z.literal("")),
});

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getActiveUser();
    if (!user) throw new ApiError(401, "Sign in to edit items", "UNAUTHENTICATED");
    const { id } = await params;
    const itemId = Number(id);
    if (!Number.isInteger(itemId)) throw new ApiError(400, "Invalid item ID");
    const item = db.prepare("SELECT * FROM items WHERE id=?").get(itemId) as { owner_id: string } | undefined;
    if (!item) throw new ApiError(404, "Item not found", "NOT_FOUND");
    if (item.owner_id !== user.id) throw new ApiError(403, "Only the owner can edit this item", "FORBIDDEN");
    const input = parseBody(itemSchema, await request.json());
    const updateItem = db.transaction(() => {
      const category = db.prepare("SELECT name FROM categories WHERE name = ? COLLATE NOCASE").get(input.category) as { name:string } | undefined;
      if (!category) throw new ApiError(400, "Choose an existing category", "INVALID_CATEGORY");
      db.prepare(`
        UPDATE items SET name=@name,category=@category,location=@location,description=@description,image_path=@imagePath,
        updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),version=version+1
        WHERE id=@id
      `).run({
        id: itemId, name: input.name, category: category.name,
        location: input.location || null, description: input.description || null, imagePath: input.imagePath || null,
      });
    });
    updateItem.immediate();
    return NextResponse.json({ ok: true });
  } catch (error) { return handleApiError(error); }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getActiveUser();
    if (!user) throw new ApiError(401, "Sign in to delete items", "UNAUTHENTICATED");
    const { id } = await params;
    const itemId = Number(id);
    const item = db.prepare("SELECT * FROM items WHERE id=?").get(itemId) as { owner_id: string; borrower_id: string | null } | undefined;
    if (!item) throw new ApiError(404, "Item not found", "NOT_FOUND");
    if (item.owner_id !== user.id) throw new ApiError(403, "Only the owner can remove this item", "FORBIDDEN");
    if (item.borrower_id) throw new ApiError(409, "Clear the checkout before deleting this item", "CHECKOUT_ACTIVE");
    const deleteTx = db.transaction(() => {
      db.prepare("DELETE FROM notifications WHERE item_id=?").run(itemId);
      db.prepare("DELETE FROM checkout_requests WHERE item_id=?").run(itemId);
      db.prepare("DELETE FROM items WHERE id=?").run(itemId);
    });
    deleteTx();
    return NextResponse.json({ ok: true });
  } catch (error) { return handleApiError(error); }
}
