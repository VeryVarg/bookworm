import { isAboutOwnBook, recordTrackedEvent } from "@/features/events/events";
import { isBeforeSignIn, trackedEvent } from "@/features/events/tracked-event";
import { failure, ok } from "@/lib/api";
import { getDb } from "@/lib/database";
import { unexpected } from "@/lib/route";
import { getSession } from "@/lib/session";

/** The email steps are open to anyone, as they happen before sign-in. The rest need a session. */
export async function POST(request: Request): Promise<Response> {
  // A form on another site cannot send JSON.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return failure(415, "Send JSON");
  }
  const parsed = trackedEvent.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return failure(400, "That request was not understood");

  try {
    const { userId } = await getSession();
    if (!userId && !isBeforeSignIn(parsed.data)) return failure(401, "Sign in first");
    const db = await getDb();
    const reader = userId ?? null;
    if (!(await isAboutOwnBook(db, parsed.data, reader))) return failure(404, "Book not found");
    await recordTrackedEvent(db, parsed.data, reader, new Date());
    return ok({});
  } catch (error) {
    return unexpected("Counting a step", error);
  }
}
