import { latestRun } from "@/features/research/runs";
import { failure, ok } from "@/lib/api";
import { getDb } from "@/lib/database";
import { unexpected } from "@/lib/route";
import { getSession } from "@/lib/session";

export async function GET(): Promise<Response> {
  try {
    const { userId } = await getSession();
    if (!userId) return failure(401, "Sign in first");
    const run = await latestRun(await getDb(), userId);
    return ok({ runId: run ? String(run._id) : null });
  } catch (error) {
    return unexpected("Finding the last search", error);
  }
}
