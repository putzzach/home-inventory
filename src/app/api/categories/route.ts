import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getActiveUser } from "@/lib/auth";
import { ApiError, handleApiError, parseBody } from "@/lib/api";
import { addCategory, removeCategory } from "@/lib/categories";

const categorySchema = z.object({
  name: z.string().trim().min(1, "Enter a category name").max(40, "Category names are limited to 40 characters"),
});

export async function GET() {
  try {
    const user = await getActiveUser();
    if (!user) throw new ApiError(401, "Sign in to view categories", "UNAUTHENTICATED");

    const categories = db.prepare(`
      SELECT c.name, COUNT(i.id) AS item_count
      FROM categories c
      LEFT JOIN items i ON i.category COLLATE NOCASE = c.name
      GROUP BY c.name
      ORDER BY c.name COLLATE NOCASE
    `).all();
    return NextResponse.json({ categories });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getActiveUser();
    if (!user) throw new ApiError(401, "Sign in to manage categories", "UNAUTHENTICATED");
    const input = parseBody(categorySchema, await request.json());
    addCategory(input.name);
    return NextResponse.json({ category: { name: input.name, item_count: 0 } }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getActiveUser();
    if (!user) throw new ApiError(401, "Sign in to manage categories", "UNAUTHENTICATED");
    const body = await request.json().catch(() => null);
    const input = parseBody(categorySchema, body);
    removeCategory(input.name);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
