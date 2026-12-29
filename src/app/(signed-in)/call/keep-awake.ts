/** The parts of the browser this needs, so that a test can stand in for it. */
type Lock = Readonly<{ release: () => Promise<void> }>;
export type Device = Readonly<{ wakeLock?: { request: (type: "screen") => Promise<Lock> } }>;
type Watch = (type: "visibilitychange", listener: () => void) => void;
export type Page = Readonly<{
  visibilityState: DocumentVisibilityState;
  addEventListener: Watch;
  removeEventListener: Watch;
}>;

/**
 * Stops the phone locking itself until the returned function is called. The browser drops the
 * lock whenever the page is hidden, so it is taken again each time the page comes back.
 */
export function keepAwake(
  device: Device | undefined = globalThis.navigator,
  page: Page | undefined = globalThis.document,
): () => void {
  const wakeLock = device?.wakeLock;
  if (!wakeLock || !page) return () => {};
  let held: Lock | null = null;
  let isStopped = false;

  const take = async () => {
    if (page.visibilityState === "hidden") return;
    try {
      const lock = await wakeLock.request("screen");
      if (isStopped) return void lock.release();
      void held?.release();
      held = lock;
    } catch (error) {
      // A phone saving battery may refuse. The work goes on; the screen may just lock.
      console.warn("Screen may lock:", error instanceof Error ? error.name : "unknown");
    }
  };
  page.addEventListener("visibilitychange", take);
  void take();
  return () => {
    isStopped = true;
    page.removeEventListener("visibilitychange", take);
    void held?.release();
  };
}
