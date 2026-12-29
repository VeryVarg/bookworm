import { after } from "next/server";
import { turnInput } from "@/features/call/call-input";
import { callsOf, findOwnCall } from "@/features/call/calls";
import { addTurn } from "@/features/call/turns";
import { extractPending } from "@/features/signals/extract";
import { failure, ok } from "@/lib/api";
import { getDb } from "@/lib/database";
import { readSignedIn, unexpected } from "@/lib/route";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context): Promise<Response> {
  const input = await readSignedIn(request, turnInput);
  if (input instanceof Response) return input;

  try {
    const db = await getDb();
    const call = await findOwnCall(db, (await context.params).id, input.userId);
    if (!call) return failure(403, "Not your call");
    // Each user line costs a model call, so a finished call takes no more.
    if (call.status !== "live") return failure(409, "This call is over");

    const callId = String(call._id);
    if (!(await addTurn(db, callId, input.body))) return failure(409, "Line already saved");
    await callsOf(db).updateOne({ _id: call._id }, { $set: { last_line_at: new Date() } });
    // The phone does not wait for the model.
    if (input.body.speaker === "user") after(() => extractPending(db, callId, input.body.n));
    return ok({});
  } catch (error) {
    return unexpected("Saving a line", error);
  }
}
