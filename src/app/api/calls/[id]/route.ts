import { interactionInput } from "@/features/call/call-input";
import { callsOf, findOwnCall } from "@/features/call/calls";
import { failure, ok } from "@/lib/api";
import { getDb } from "@/lib/database";
import { readSignedIn, unexpected } from "@/lib/route";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context): Promise<Response> {
  const input = await readSignedIn(request, interactionInput);
  if (input instanceof Response) return input;

  try {
    const db = await getDb();
    const call = await findOwnCall(db, (await context.params).id, input.userId);
    if (!call) return failure(403, "Not your call");
    await callsOf(db).updateOne(
      { _id: call._id },
      { $addToSet: { sarvam_interaction_ids: input.body.sarvamInteractionId } },
    );
    return ok({});
  } catch (error) {
    return unexpected("Saving the call reference", error);
  }
}
