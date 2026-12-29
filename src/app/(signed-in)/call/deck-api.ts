import type { ReadingStatus } from "@/features/library/library";
import type { LibraryBook } from "@/features/library/shelves";
import type { Card } from "@/features/recommendations/deck";

export type Books = { genres: string[]; cards: Card[] };
export type CardChange = {
  saved?: boolean;
  notForMe?: boolean;
  status?: ReadingStatus;
  note?: string;
};

const TIMEOUT_MS = 20_000;

/** Settles once every save sent so far has been answered. */
let saving: Promise<unknown> = Promise.resolve();

export async function fetchCards(runId: string): Promise<Books | null> {
  await saving;
  try {
    const response = await fetch(`/api/recommendations?runId=${encodeURIComponent(runId)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const reply = await response.json();
    return reply.ok ? reply.data : null;
  } catch {
    return null;
  }
}

export function saveMark(workId: string, change: CardChange): Promise<boolean> {
  const sent = sendMark(workId, change);
  saving = Promise.all([saving, sent]);
  return sent;
}

/** Never rejects: a save that fails answers false. */
async function sendMark(workId: string, change: CardChange): Promise<boolean> {
  try {
    const response = await fetch("/api/library", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workId, ...change }),
      // Lets the request finish if the user leaves the page.
      keepalive: true,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function fetchLibrary(): Promise<LibraryBook[] | null> {
  // A heart tapped just before opening My books would otherwise be missing from the list.
  await saving;
  try {
    const response = await fetch("/api/library", { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const reply = await response.json();
    return reply.ok ? reply.data.books : null;
  } catch {
    return null;
  }
}
