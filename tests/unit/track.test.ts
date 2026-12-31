import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const load = () => import("@/features/events/track");

function phone(reply: () => Promise<Response> = async () => Response.json({ ok: true })) {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
  const fetchMock = vi.fn<typeof fetch>(reply);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const bodies = (fetchMock: ReturnType<typeof phone>) =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
const settled = () => new Promise((done) => setTimeout(done, 0));
const blocked = { name: "call_not_started", reason: "mic_blocked" } as const;

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe("reporting a step", () => {
  test("sends it as JSON that survives leaving the page", async () => {
    const fetchMock = phone();
    const { track } = await load();

    track(blocked);

    expect(fetchMock).toHaveBeenCalledWith("/api/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(blocked),
      keepalive: true,
    });
  });

  test("sends the same step once, however often it is reported", async () => {
    const fetchMock = phone();
    const { track } = await load();

    track(blocked);
    track(blocked);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["the connection is down", async () => Promise.reject(new Error("offline"))],
    ["the server refuses it", async () => new Response(null, { status: 500 })],
  ])("can send it again when %s", async (_, reply) => {
    const fetchMock = phone(reply);
    const { track } = await load();

    track(blocked);
    await settled();
    track(blocked);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("gives one visitor the same ID on every step", async () => {
    const fetchMock = phone();
    const { trackStep } = await load();

    trackStep("email_screen_shown");
    trackStep("email_entered");

    const [first, second] = bodies(fetchMock);
    expect(first.visitorId).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toEqual({ name: "email_entered", visitorId: first.visitorId });
  });

  test("never gets in the reader's way when the phone blocks storage", async () => {
    const fetchMock = phone();
    const refuse = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse });
    const { trackStep } = await load();

    expect(() => trackStep("email_screen_shown")).not.toThrow();
    trackStep("email_entered");

    const [first, second] = bodies(fetchMock);
    expect(second.visitorId).toBe(first.visitorId);
  });
});
