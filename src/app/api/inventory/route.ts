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

export async function GET(request: NextRequest) {
  try {
    await getActiveUser();
    const search = request.nextUrl.searchParams.get("search")?.trim() || "";
    const category = request.nextUrl.searchParams.get("category") || "";
    const availability = request.nextUrl.searchParams.get("availability") || "";
    const location = request.nextUrl.searchParams.get("location") || "";
    const sort = request.nextUrl.searchParams.get("sort") || "recent";
    const mine = request.nextUrl.searchParams.get("mine") === "1";
    const borrowed = request.nextUrl.searchParams.get("borrowed") === "1";
    const user = await getActiveUser();
    if (!user) throw new ApiError(401, "Sign in to view inventory", "UNAUTHENTICATED");

    const conditions: string[] = [];
    const params: Record<string, unknown> = {};
    if (mine) { conditions.push("i.owner_id = @mine"); params.mine = user.id; }
    if (borrowed) { conditions.push("i.borrower_id = @borrower"); params.borrower = user.id; }
    if (search) { conditions.push("(i.name LIKE @search OR i.description LIKE @search OR i.category LIKE @search OR i.location LIKE @search OR u.name LIKE @search)"); params.search = `%${search}%`; }
    if (category) { conditions.push("i.category COLLATE NOCASE = @category"); params.category = category; }
    if (location) { conditions.push("i.location LIKE @location"); params.location = `%${location}%`; }
    if (availability === "available") conditions.push("i.borrower_id IS NULL");
    if (availability === "checked-out") conditions.push("i.borrower_id IS NOT NULL");
    const orderBy = sort === "name" ? "i.name ASC" : sort === "category" ? "i.category ASC, i.name ASC" : sort === "owner" ? "owner.name ASC, i.name ASC" : "i.created_at DESC";
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = db.prepare(`
      SELECT i.*, owner.name AS owner_name, borrower.name AS borrower_name
      FROM items i
      JOIN users owner ON owner.id = i.owner_id
      LEFT JOIN users borrower ON borrower.id = i.borrower_id
      LEFT JOIN users u ON u.id = owner.id
      ${where}
      ORDER BY ${orderBy}
    `).all(params);
    return NextResponse.json({ items: rows });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getActiveUser();
    if (!user) throw new ApiError(401, "Sign in to add an item", "UNAUTHENTICATED");
    const body = await request.json();
    const input = parseBody(itemSchema, body);
    const createItem = db.transaction(() => {
      const category = db.prepare("SELECT name FROM categories WHERE name = ? COLLATE NOCASE").get(input.category) as { name:string } | undefined;
      if (!category) throw new ApiError(400, "Choose an existing category", "INVALID_CATEGORY");
      return db.prepare(`
        INSERT INTO items(owner_id,name,category,location,description,image_path)
        VALUES (@ownerId,@name,@category,@location,@description,@imagePath)
      `).run({
        ownerId: user.id,
        name: input.name,
        category: category.name,
        location: input.location || null,
        description: input.description || null,
        imagePath: input.imagePath || null,
      });
    });
    const result = createItem.immediate();
    const item = db.prepare("SELECT i.*, owner.name AS owner_name FROM items i JOIN users owner ON owner.id=i.owner_id WHERE i.id=?").get(result.lastInsertRowid);
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
