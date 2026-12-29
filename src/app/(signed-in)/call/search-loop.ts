/** Drives the search from the phone: one server step per request, two genres at a time. */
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
const LOOK_TIMEOUT_MS = 20_000;
/** The server works on at most this many genres of one search at a time. */
const AT_ONCE = 2;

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

/** What is known of the search before any step is asked for: null until it is planned. */
async function lookAt(runId: string): Promise<SearchStatus | null> {
  try {
    const signal = AbortSignal.timeout(LOOK_TIMEOUT_MS);
    const reply = await (await fetch(`/api/research/${runId}`, { signal })).json();
    return reply.ok && reply.data.genres.length ? reply.data : null;
  } catch {
    return null;
  }
}

type Reply = SearchStatus | "busy" | "failed" | "stopped";

/** One request for a step. One broken by a locked phone is sent again once it is back. */
async function askForStep(
  runId: string,
  retry: boolean,
  stopped: () => boolean,
  page: Page | undefined,
): Promise<Reply> {
  while (!stopped()) {
    const watch = watchPage(page);
    try {
      const response = await step(runId, retry);
      if (response.status === 409) return "busy";
      const reply = await response.json();
      return reply.ok ? (reply.data as SearchStatus) : "failed";
    } catch {
      if (!watch.wasAway()) return "failed";
      await watch.back();
    } finally {
      watch.stop();
    }
  }
  return "stopped";
}

/** The status as it will be once the server has put failed genres back in line. */
const asRetried = (status: SearchStatus): SearchStatus => ({
  done: false,
  genres: status.genres.map((g) => (g.canRetry ? { ...g, status: "waiting" } : g)),
});

/** One request until the search is planned, then one more for each genre nobody has. */
function requestsWanted(status: SearchStatus | null, out: number, most: number) {
  const free = status?.genres.filter((genre) => genre.status === "waiting").length ?? 0;
  return Math.min(most, Math.max(1, out + free));
}

/** The requests now out, each answered once. */
function requests(runId: string, stopped: () => boolean, page: Page | undefined) {
  const out = new Map<number, Promise<{ id: number; reply: Reply }>>();
  let sent = 0;
  return {
    count: () => out.size,
    send(retry: boolean) {
      const id = sent++;
      out.set(id, askForStep(runId, retry, stopped, page).then((reply) => ({ id, reply })));
    },
    async next() {
      const { id, reply } = await Promise.race(out.values());
      out.delete(id);
      return reply;
    },
    /** Stops listening to those still out. */
    forget: () => out.clear(),
  };
}

const finishedGenres = (status: SearchStatus) =>
  status.genres.filter((genre) => genre.status !== "waiting" && genre.status !== "running").length;

export async function runSearch(
  runId: string,
  retry: boolean,
  onStatus: (status: SearchStatus) => void,
  stopped: () => boolean,
  page: Page | undefined = globalThis.document,
): Promise<"done" | "failed" | "stopped"> {
  if (stopped()) return "stopped";
  let status = await lookAt(runId);
  if (status && retry) status = asRetried(status);
  if (status && !stopped()) onStatus(status);

  const out = requests(runId, stopped, page);
  let askRetry = retry;
  // A genre that failed gets one more try without being asked. The server caps the tries.
  let hasRetried = retry;
  /** Lowered when a request fails, so that it is not replaced. */
  let most = AT_ONCE;
  /** The server has nothing for another request until one of those out comes back. */
  let isFull = false;

  while (!stopped()) {
    // Worked out before sending: the status does not change as requests go out.
    const wanted = requestsWanted(status, out.count(), isFull ? out.count() : most);
    while (out.count() < wanted) out.send(askRetry);
    askRetry = false;
    const reply = await out.next();
    if (reply === "stopped" || stopped()) break;
    if (reply === "failed") {
      most = out.count();
      if (most === 0) return "failed";
      continue;
    }
    isFull = reply === "busy" && out.count() > 0;
    if (reply === "busy" && !isFull) await new Promise((done) => setTimeout(done, BUSY_WAIT_MS));
    // A refusal says nothing of what has finished meanwhile, so look.
    const news = reply === "busy" ? await lookAt(runId) : reply;
    // Answers can overtake each other: one with less finished than is known is out of date.
    if (!news || (status && finishedGenres(news) < finishedGenres(status))) continue;
    status = news;
    onStatus(status);
    if (!status.done) continue;
    if (hasRetried || !status.genres.some((genre) => genre.canRetry)) return "done";
    // Replies to requests sent before the retry would be out of date.
    out.forget();
    status = asRetried(status);
    hasRetried = askRetry = true;
    most = AT_ONCE;
    isFull = false;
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
