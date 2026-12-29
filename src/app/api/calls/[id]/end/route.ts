import { after } from "next/server";
import { endInput } from "@/features/call/call-input";
import { endCall, findOwnCall } from "@/features/call/calls";
import { recordCallEvent } from "@/features/events/events";
import { createRun } from "@/features/research/runs";
import { extractPending } from "@/features/signals/extract";
import { failure, ok } from "@/lib/api";
import { getDb } from "@/lib/database";
import { readSignedIn, unexpected } from "@/lib/route";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context): Promise<Response> {
  const input = await readSignedIn(request, endInput);
  if (input instanceof Response) return input;

  try {
    const db = await getDb();
    const call = await findOwnCall(db, (await context.params).id, input.userId);
    if (!call) return failure(404, "Call not found");

    const callId = String(call._id);
    const ended = await endCall(db, callId, input.body.reason, new Date());
    if (ended) after(() => extractPending(db, callId));
    if (ended && input.body.reason === "closing_line") {
      await recordCallEvent(db, "call_completed", input.userId, callId);
    }
    // A dropped call can still be carried on, so its search waits.
    if (input.body.reason === "connection_lost") return ok({ runId: null, limited: false });
    return ok(await createRun(db, input.userId, callId, new Date()));
  } catch (error) {
    return unexpected("Ending a call", error);
  }
}
