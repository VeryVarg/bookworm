import { cardsFor } from "@/features/recommendations/cards";
import { findOwnRun } from "@/features/research/runs";
import { failure, ok } from "@/lib/api";
import { getDb } from "@/lib/database";
import { unexpected } from "@/lib/route";
import { getSession } from "@/lib/session";

export async function GET(request: Request): Promise<Response> {
  try {
    const { userId } = await getSession();
    if (!userId) return failure(401, "Sign in first");
    const db = await getDb();
    const runId = new URL(request.url).searchParams.get("runId") ?? "";
    const run = await findOwnRun(db, runId, userId);
    if (!run) return failure(404, "Search not found");
    return ok(await cardsFor(db, userId, run));
  } catch (error) {
    return unexpected("Reading the books", error);
  }
}
