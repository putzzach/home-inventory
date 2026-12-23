import { NextResponse } from "next/server";
import { z } from "zod";

export function jsonError(message: string, status = 400, code?: string) {
  return NextResponse.json({ error: message, ...(code ? { code } : {}) }, { status });
}

export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(400, result.error.issues[0]?.message || "Invalid input", "VALIDATION_ERROR");
  }
  return result.data;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export function handleApiError(error: unknown) {
  if (error instanceof ApiError) return jsonError(error.message, error.status, error.code);
  console.error(error);
  return jsonError("An unexpected server error occurred", 500, "INTERNAL_ERROR");
}
