import type { z } from "zod";
import { failure } from "./api";
import { getSession } from "./session";

/**
 * The checks every signed-in write shares: JSON only (a form on another site cannot
 * send it), a session, and a body that matches the schema.
 */
export async function readSignedIn<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<{ userId: string; body: T } | Response> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return failure(415, "Send JSON");
  }
  const { userId } = await getSession();
  if (!userId) return failure(401, "Sign in first");

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return failure(400, "That request was not understood");
  return { userId, body: parsed.data };
}

/** Logs the kind of error only, so nothing the user said is written out. */
export function unexpected(what: string, error: unknown): Response {
  console.error(`${what} failed:`, error instanceof Error ? error.name : "unknown");
  return failure(500, "Something went wrong. Please try again.");
}
