import { z } from "zod";
import { advanceRun } from "@/features/research/pipeline";
import { findOwnRun, statusOf } from "@/features/research/runs";
import { failure, ok } from "@/lib/api";
import { getDb } from "@/lib/database";
import { readSignedIn, unexpected } from "@/lib/route";

/** A step searches and reads for many books, so it gets the host's full time. */
export const maxDuration = 300;

type Context = { params: Promise<{ runId: string }> };

export async function POST(request: Request, context: Context): Promise<Response> {
  const input = await readSignedIn(request, z.object({ retry: z.boolean().optional() }));
  if (input instanceof Response) return input;

  try {
    const db = await getDb();
    const run = await findOwnRun(db, (await context.params).runId, input.userId);
    if (!run) return failure(404, "Search not found");
    const worked = await advanceRun(db, run, input.body.retry === true);
    if (!worked) return failure(409, "Still searching");
    return ok(await statusOf(db, String(run._id)));
  } catch (error) {
    return unexpected("Searching", error);
  }
}
