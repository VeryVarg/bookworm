/** Counts a step of the reader's journey. A lost count never gets in the reader's way. */
import type { Step, TrackedEvent } from "./tracked-event";

const VISITOR_KEY = "bookworm.visitor";
/** What this page has sent, so a redraw or a keystroke does not send it again. */
const sent = new Set<string>();
let visitor: string | null = null;

/** One random ID for this browser, so the steps before sign-in can be joined up. */
function visitorId(): string {
  if (visitor) return visitor;
  try {
    visitor = localStorage.getItem(VISITOR_KEY);
    if (!visitor) localStorage.setItem(VISITOR_KEY, (visitor = crypto.randomUUID()));
  } catch {
    // Storage is blocked, so the ID lasts only as long as the page.
    visitor ??= crypto.randomUUID();
  }
  return visitor;
}

export function track(event: TrackedEvent): void {
  const body = JSON.stringify(event);
  if (sent.has(body)) return;
  sent.add(body);
  // Forgotten if it did not arrive, so that the next report of it is sent.
  const forget = () => void sent.delete(body);
  void fetch("/api/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
  })
    .then((response) => void (response.ok || forget()))
    .catch(forget);
}

export function trackStep(name: Step): void {
  // Missing on a page served without HTTPS, such as a phone testing over the local network.
  if (!crypto.randomUUID) return;
  track({ name, visitorId: visitorId() });
}
