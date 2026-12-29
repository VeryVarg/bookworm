/** Drives the search from the phone, one server step per request. */
export type GenreProgress = {
  name: string;
  status: "waiting" | "running" | "ready" | "empty" | "failed";
  books: number;
  canRetry?: boolean;
};
export type SearchStatus = { genres: GenreProgress[]; done: boolean };

/** A step may take the server's full 300 seconds. */
const STEP_TIMEOUT_MS = 310_000;
const BUSY_WAIT_MS = 5_000;

const step = (runId: string, retry: boolean) =>
  fetch(`/api/research/${runId}/next`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ retry }),
    signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
  });

export async function runSearch(
  runId: string,
  retry: boolean,
  onStatus: (status: SearchStatus) => void,
  stopped: () => boolean,
): Promise<"done" | "failed" | "stopped"> {
  let retrying = retry;
  // A genre that failed gets one more try without being asked. The server caps the tries.
  let hasRetried = retry;
  while (!stopped()) {
    try {
      const response = await step(runId, retrying);
      if (response.status === 409) {
        await new Promise((resolve) => setTimeout(resolve, BUSY_WAIT_MS));
        continue;
      }
      const reply = await response.json();
      if (!reply.ok) return "failed";
      onStatus(reply.data);
      const data = reply.data as SearchStatus;
      const retryNow = data.done && !hasRetried && data.genres.some((genre) => genre.canRetry);
      if (data.done && !retryNow) return "done";
      retrying = retryNow;
      hasRetried ||= retryNow;
    } catch {
      return "failed";
    }
  }
  return "stopped";
}

type Candidates = Readonly<{
  /** No call has been made since the screen opened. */
  idle: boolean;
  found: string | null | undefined;
  unfinished: string | null;
  dismissed: string | null;
}>;

/** The search the call screen should be showing, if any. */
export function runToShow({ idle, found, unfinished, dismissed }: Candidates) {
  const runId = found ?? (idle ? unfinished : null);
  return runId && runId !== dismissed ? runId : null;
}
