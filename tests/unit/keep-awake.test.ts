import { describe, expect, test, vi } from "vitest";
import { keepAwake } from "@/app/(signed-in)/call/keep-awake";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A page that can be put away and brought back, and a phone that hands out screen locks. */
function phone(refuses = false) {
  const releases: ReturnType<typeof vi.fn>[] = [];
  const request = vi.fn(async () => {
    if (refuses) throw new DOMException("battery", "NotAllowedError");
    const release = vi.fn(async () => {});
    releases.push(release);
    return { release };
  });
  const listeners = new Set<() => void>();
  const page = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: (_: string, listener: () => void) => void listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => void listeners.delete(listener),
  };
  const show = (state: DocumentVisibilityState) => {
    page.visibilityState = state;
    listeners.forEach((listener) => listener());
  };
  return { device: { wakeLock: { request } }, page, request, releases, listeners, show };
}

describe("keeping the screen awake", () => {
  test("holds a screen lock until it is told to stop", async () => {
    const { device, page, request, releases, listeners } = phone();

    const stop = keepAwake(device, page);
    await settle();
    expect(request).toHaveBeenCalledWith("screen");
    expect(releases[0]).not.toHaveBeenCalled();

    stop();
    expect(releases[0]).toHaveBeenCalled();
    expect(listeners.size).toBe(0);
  });

  test("takes the lock again when the page comes back", async () => {
    const { device, page, request, show } = phone();

    keepAwake(device, page);
    await settle();
    show("hidden");
    show("visible");
    await settle();

    expect(request).toHaveBeenCalledTimes(2);
  });

  test("lets go of a lock that arrives after it was told to stop", async () => {
    const { device, page, releases } = phone();

    keepAwake(device, page)();
    await settle();

    expect(releases[0]).toHaveBeenCalled();
  });

  test("never leaves two locks held", async () => {
    const { device, page, releases, show } = phone();

    const stop = keepAwake(device, page);
    show("visible");
    await settle();
    stop();

    expect(releases).toHaveLength(2);
    releases.forEach((release) => expect(release).toHaveBeenCalled());
  });

  test("carries on when the phone refuses", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { device, page } = phone(true);

    const stop = keepAwake(device, page);
    await settle();

    expect(warn).toHaveBeenCalledWith("Screen may lock:", "NotAllowedError");
    expect(stop).not.toThrow();
    warn.mockRestore();
  });

  test("does nothing in a browser without screen locks", () => {
    const { page, listeners } = phone();

    const stop = keepAwake({}, page);

    expect(listeners.size).toBe(0);
    expect(stop).not.toThrow();
  });
});
