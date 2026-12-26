import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveUser } from "@/lib/auth";
import { ApiError, handleApiError, parseBody } from "@/lib/api";
import { addItemComment, listItemComments } from "@/lib/item-comments";

const commentSchema = z.object({
  body: z.string().trim().min(1, "Write a comment before posting").max(1000, "Comments are limited to 1,000 characters"),
});

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getActiveUser();
    if (!user) throw new ApiError(401, "Sign in to view item comments", "UNAUTHENTICATED");
    const { id } = await params;
    const itemId = Number(id);
    if (!Number.isInteger(itemId) || itemId < 1) throw new ApiError(400, "Invalid item ID");
    return NextResponse.json({ comments: listItemComments(itemId) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getActiveUser();
    if (!user) throw new ApiError(401, "Sign in to comment", "UNAUTHENTICATED");
    const { id } = await params;
    const itemId = Number(id);
    if (!Number.isInteger(itemId) || itemId < 1) throw new ApiError(400, "Invalid item ID");
    const input = parseBody(commentSchema, await request.json());
    const comment = addItemComment(itemId, user, input.body);
    return NextResponse.json({ comment }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
