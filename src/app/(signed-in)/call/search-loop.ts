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

/** The parts of the page this needs, so that a test can stand in for it. */
type Page = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

/** Notes whether the page was put away, as by a locked phone, while a request ran. */
function watchPage(page: Page | undefined) {
  let wasAway = page?.visibilityState === "hidden";
  let onBack = () => {};
  const note = () => {
    if (page?.visibilityState === "hidden") wasAway = true;
    else onBack();
  };
  page?.addEventListener("visibilitychange", note);
  return {
    wasAway: () => wasAway,
    back: () =>
      new Promise<void>((resolve) => {
        if (page?.visibilityState !== "hidden") return resolve();
        onBack = resolve;
      }),
    stop: () => page?.removeEventListener("visibilitychange", note),
  };
}

export async function runSearch(
  runId: string,
  retry: boolean,
  onStatus: (status: SearchStatus) => void,
  stopped: () => boolean,
  page: Page | undefined = globalThis.document,
): Promise<"done" | "failed" | "stopped"> {
  let retrying = retry;
  // A genre that failed gets one more try without being asked. The server caps the tries.
  let hasRetried = retry;
  while (!stopped()) {
    const watch = watchPage(page);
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
      // A locked phone breaks the request. Once the user is back, carry on.
      if (!watch.wasAway()) return "failed";
      await watch.back();
    } finally {
      watch.stop();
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
