import { z } from "zod";
import { startCall } from "@/features/call/calls";
import { createRun } from "@/features/research/runs";
import { readUnfinished } from "@/features/signals/extract";
import { failure, ok } from "@/lib/api";
import { getDb } from "@/lib/database";
import { readSignedIn, unexpected } from "@/lib/route";

export async function POST(request: Request): Promise<Response> {
  const input = await readSignedIn(request, z.object({}));
  if (input instanceof Response) return input;

  try {
    const db = await getDb();
    await readUnfinished(db, input.userId);
    const result = await startCall(db, input.userId, new Date());
    if (result.kind === "busy") return failure(429, "Bookworm is busy, try again in a minute");
    if (result.kind === "answered") {
      const run = await createRun(db, input.userId, result.callId, new Date());
      return ok({ searchReady: true, ...run });
    }
    const { callId, startQuestion, nextN } = result;
    return ok({ callId, startQuestion, nextN });
  } catch (error) {
    return unexpected("Starting a call", error);
  }
}
