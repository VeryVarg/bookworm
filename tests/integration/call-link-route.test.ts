import { sealData } from "iron-session";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "@/app/api/sarvam/orgs/[org]/workspaces/[ws]/apps/[app]/url/route";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
  }),
}));

let hasLiveCall = true;
vi.mock("@/lib/database", () => ({ getDb: async () => ({}) }));
vi.mock("@/features/call/calls", () => ({ hasLiveCall: async () => hasLiveCall }));

const SECRET = "s".repeat(32);
const context = { params: Promise.resolve({ org: "o", ws: "w", app: "a" }) };
const request = () => new Request("http://localhost/api?interaction_type=call");

beforeEach(() => {
  hasLiveCall = true;
  jar.clear();
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.stubEnv("MONGODB_URI", "mongodb://unused");
  vi.stubEnv("SARVAM_VOICE_API_KEY", "voice-key");
  vi.stubEnv("SARVAM_ORG_ID", "o");
  vi.stubEnv("SARVAM_WORKSPACE_ID", "w");
  vi.stubEnv("SARVAM_APP_ID", "a");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("GET voice call link", () => {
  test("refuses a visitor who has not signed in, without calling Sarvam", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);

    const response = await GET(request(), context);

    expect(response.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  test("refuses a user with no call in progress, without calling Sarvam", async () => {
    hasLiveCall = false;
    jar.set("bookworm_session", await sealData({ userId: "u1" }, { password: SECRET }));
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);

    const response = await GET(request(), context);

    expect(response.status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  test("passes Sarvam's reply through for a signed-in user", async () => {
    jar.set("bookworm_session", await sealData({ userId: "u1" }, { password: SECRET }));
    const reply = { url: "wss://example", reference_id: "r1" };
    const upstream = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(reply));
    vi.stubGlobal("fetch", upstream);

    const response = await GET(request(), context);

    expect(await response.json()).toEqual(reply);
    expect(upstream.mock.calls[0]?.[1]?.headers).toEqual({ "X-API-Key": "voice-key" });
  });

  test("does not pass Sarvam's error text on to the phone", async () => {
    jar.set("bookworm_session", await sealData({ userId: "u1" }, { password: SECRET }));
    vi.stubGlobal("fetch", vi.fn(async () => new Response("secret detail", { status: 401 })));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await GET(request(), context);

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ ok: false, error: "Could not reach the voice service" });
  });

  test("keeps the busy signal when all lines are taken", async () => {
    jar.set("bookworm_session", await sealData({ userId: "u1" }, { password: SECRET }));
    vi.stubGlobal("fetch", vi.fn(async () => new Response("full", { status: 429 })));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await GET(request(), context);

    expect(response.status).toBe(429);
  });

  test("answers 502 when Sarvam cannot be reached", async () => {
    jar.set("bookworm_session", await sealData({ userId: "u1" }, { password: SECRET }));
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await GET(request(), context);

    expect(response.status).toBe(502);
  });
});
