import type { ReadingStatus } from "@/features/library/library";
import type { Card } from "@/features/recommendations/deck";

export type Books = { genres: string[]; cards: Card[] };
export type CardChange = {
  saved?: boolean;
  notForMe?: boolean;
  status?: ReadingStatus;
  note?: string;
};

const TIMEOUT_MS = 20_000;

export async function fetchCards(runId: string): Promise<Books | null> {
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

export async function saveMark(workId: string, change: CardChange): Promise<boolean> {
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
