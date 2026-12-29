import type { EndReason, TurnInput } from "@/features/call/call-input";

/** The search a finished call started, if any. */
export type Search = { runId: string | null; limited: boolean };

export type NewCall =
  | { kind: "ready"; callId: string; startQuestion: number; nextN: number }
  | ({ kind: "answered" } & Search)
  | { kind: "busy" | "failed" };

/** Covers a resume, where the server first reads answers it has not read yet. */
const TIMEOUT_MS = 20_000;

const send = (url: string, method: string, body: unknown) =>
  fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    // Lets the request finish if the user leaves the page.
    keepalive: true,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

export async function createCall(): Promise<NewCall> {
  try {
    const response = await send("/api/calls", "POST", {});
    if (response.status === 429) return { kind: "busy" };
    const reply = await response.json();
    if (!reply.ok) return { kind: "failed" };
    if (reply.data.searchReady) {
      const { runId, limited } = reply.data;
      return { kind: "answered", runId, limited };
    }
    return { kind: "ready", ...reply.data };
  } catch {
    return { kind: "failed" };
  }
}

/** Tried twice: the server counts the call as started from this. */
export async function saveInteraction(callId: string, sarvamInteractionId: string) {
  const save = () =>
    send(`/api/calls/${callId}`, "PATCH", { sarvamInteractionId }).then((response) => {
      if (response.status >= 500) throw new Error("Reference not saved");
    });
  await save().catch(() => save().catch(() => {}));
}

/** Throws when the line may not have been saved, so that it is sent again. */
export const postLine = (callId: string) => async (line: TurnInput) => {
  const response = await send(`/api/calls/${callId}/turns`, "POST", line);
  if (response.status >= 500) throw new Error("Line not saved");
};

/** Tried twice: the search starts from this. */
export async function endCall(callId: string, reason: EndReason): Promise<Search | null> {
  const end = async () => {
    const reply = await (await send(`/api/calls/${callId}/end`, "POST", { reason })).json();
    return reply.ok ? (reply.data as Search) : null;
  };
  return end().catch(() => end().catch(() => null));
}
