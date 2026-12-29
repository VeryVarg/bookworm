import type { Db } from "mongodb";
import { z } from "zod";
import { recordBookEvent } from "@/features/events/events";
import { libraryBooks, markBook, STATUSES, type BookChange } from "@/features/library/library";
import { failure, ok } from "@/lib/api";
import { ensureIndex, getDb } from "@/lib/database";
import { readSignedIn, unexpected } from "@/lib/route";
import { getSession } from "@/lib/session";

const MAX_NOTE = 2000;

const input = z
  .object({
    workId: z.string().min(1).max(40),
    saved: z.boolean().optional(),
    notForMe: z.boolean().optional(),
    status: z.enum(STATUSES).optional(),
    note: z.string().max(MAX_NOTE).optional(),
  })
  .refine(({ workId: _, ...change }) => Object.values(change).some((value) => value !== undefined));

type Input = z.infer<typeof input>;

const toChange = ({ saved, notForMe, status, note }: Input): BookChange => ({
  ...(saved !== undefined && { saved }),
  ...(notForMe !== undefined && { not_for_me: notForMe }),
  ...(status !== undefined && { status }),
  ...(note !== undefined && { note }),
});

/** Only a book that was recommended to this reader can be marked. */
async function wasRecommended(db: Db, userId: string, workId: string) {
  await ensureIndex(db, "recommendations", { user_id: 1, ol_work_id: 1 });
  const filter = { user_id: userId, ol_work_id: workId };
  return (await db.collection("recommendations").countDocuments(filter, { limit: 1 })) > 0;
}

/** The measures of PRD section 15. A note is not counted. */
async function record(db: Db, userId: string, { workId: work_id, saved, notForMe, status }: Input) {
  if (saved) await recordBookEvent(db, "book_saved", userId, { work_id });
  if (notForMe) await recordBookEvent(db, "card_swiped", userId, { work_id, direction: "left" });
  if (status) await recordBookEvent(db, "status_changed", userId, { work_id, status });
}

export async function GET(): Promise<Response> {
  const { userId } = await getSession();
  if (!userId) return failure(401, "Sign in first");

  try {
    return ok({ books: await libraryBooks(await getDb(), userId) });
  } catch (error) {
    return unexpected("Listing books", error);
  }
}

export async function POST(request: Request): Promise<Response> {
  const read = await readSignedIn(request, input);
  if (read instanceof Response) return read;

  try {
    const db = await getDb();
    const { userId, body } = read;
    if (!(await wasRecommended(db, userId, body.workId))) return failure(404, "Book not found");
    await markBook(db, userId, body.workId, toChange(body), new Date());
    await record(db, userId, body);
    return ok({});
  } catch (error) {
    return unexpected("Saving a book", error);
  }
}
