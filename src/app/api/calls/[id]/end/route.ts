import { after } from "next/server";
import { endInput } from "@/features/call/call-input";
import { endCall, findOwnCall } from "@/features/call/calls";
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
    // The search that returns a run ID is build step 3.
    return ok({ runId: null });
  } catch (error) {
    return unexpected("Ending a call", error);
  }
}
