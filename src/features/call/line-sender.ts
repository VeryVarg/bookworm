import type { TurnInput } from "./call-input";

/**
 * Numbers the lines of a call and sends them one after another, so the server
 * always has Bookworm's question before the answer to it.
 */
const RETRY_AFTER_MS = 1500;
const pause = () => new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));

export function createLineSender(firstN: number, post: (line: TurnInput) => Promise<unknown>) {
  let n = firstN;
  let queue: Promise<unknown> = Promise.resolve();

  return {
    send(speaker: TurnInput["speaker"], text: string) {
      if (!text.trim()) return;
      const line = { n: n++, speaker, text };
      // One more try; a line still lost is filled in from Sarvam's transcript later.
      const again = () => pause().then(() => post(line)).catch(() => {});
      queue = queue.then(() => post(line).catch(again));
    },
    done: () => queue,
  };
}
