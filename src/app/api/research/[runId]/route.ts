import { findOwnRun, statusOf } from "@/features/research/runs";
import { failure, ok } from "@/lib/api";
import { getDb } from "@/lib/database";
import { unexpected } from "@/lib/route";
import { getSession } from "@/lib/session";

type Context = { params: Promise<{ runId: string }> };

export async function GET(_request: Request, context: Context): Promise<Response> {
  try {
    const { userId } = await getSession();
    if (!userId) return failure(401, "Sign in first");
    const db = await getDb();
    const run = await findOwnRun(db, (await context.params).runId, userId);
    if (!run) return failure(404, "Search not found");
    return ok(await statusOf(db, String(run._id)));
  } catch (error) {
    return unexpected("Reading a search", error);
  }
}
