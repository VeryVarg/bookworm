import type { EndReason, TurnInput } from "@/features/call/call-input";

export type NewCall =
  | { kind: "ready"; callId: string; startQuestion: number; nextN: number }
  | { kind: "answered" | "busy" | "failed" };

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
    if (reply.data.searchReady) return { kind: "answered" };
    return { kind: "ready", ...reply.data };
  } catch {
    return { kind: "failed" };
  }
}

export const saveInteraction = (callId: string, sarvamInteractionId: string) =>
  send(`/api/calls/${callId}`, "PATCH", { sarvamInteractionId }).catch(() => {});

/** Throws when the line may not have been saved, so that it is sent again. */
export const postLine = (callId: string) => async (line: TurnInput) => {
  const response = await send(`/api/calls/${callId}/turns`, "POST", line);
  if (response.status >= 500) throw new Error("Line not saved");
};

export const endCall = (callId: string, reason: EndReason) =>
  send(`/api/calls/${callId}/end`, "POST", { reason }).catch(() => {});
