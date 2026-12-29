import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST } from "@/app/api/session/route";
import { POLICY_VERSION } from "@/features/auth/consent";
import { closeDb, getDb } from "@/lib/database";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
  }),
}));

if (existsSync(".env")) process.loadEnvFile(".env");
// A database of our own, so real users are never touched.
const TEST_DB = `bookworm_test_${randomUUID().slice(0, 8)}`;

const post = (body: unknown, contentType = "application/json") =>
  POST(
    new Request("http://localhost/api/session", {
      method: "POST",
      headers: { "content-type": contentType },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const users = async () => (await getDb()).collection("users");
const valid = { email: "reader@example.com", consent: true, adult: true };

describe.skipIf(!process.env.MONGODB_URI)("POST /api/session", () => {
  beforeAll(() => {
    vi.stubEnv("MONGODB_DB", TEST_DB);
  });
  beforeEach(async () => {
    jar.clear();
    await (await users()).deleteMany({});
  });
  afterAll(async () => {
    await (await getDb()).dropDatabase();
    await closeDb();
    vi.unstubAllEnvs();
  });

  test("saves a new user with consent details and signs them in", async () => {
    const response = await post(valid);
    const body = await response.json();
    const saved = await (await users()).findOne({ email: "reader@example.com" });

    expect(response.status).toBe(200);
    expect(body).toEqual({ ok: true, data: { userId: String(saved?._id) } });
    expect(saved).toMatchObject({ adult_confirmed: true, policy_version: POLICY_VERSION });
    expect(saved?.consent_at).toBeInstanceOf(Date);
    expect(saved?.created_at).toBeInstanceOf(Date);
    expect(jar.has("bookworm_session")).toBe(true);
  });

  test("opens the same user for a known email, keeping the first sign-up date", async () => {
    const first = await (await post(valid)).json();
    const before = await (await users()).findOne({});
    const second = await (await post({ ...valid, email: " READER@example.com" })).json();
    const after = await (await users()).findOne({});

    expect(second.data.userId).toBe(first.data.userId);
    expect(await (await users()).countDocuments()).toBe(1);
    expect(after?.created_at).toEqual(before?.created_at);
  });

  test.each([
    [{ ...valid, email: "nope" }],
    [{ ...valid, consent: false }],
    ["{not json"],
  ])("refuses %j and saves nothing", async (body) => {
    const response = await post(body);

    expect(response.status).toBe(400);
    expect((await response.json()).ok).toBe(false);
    expect(await (await users()).countDocuments()).toBe(0);
    expect(jar.size).toBe(0);
  });

  test("records no consent while the app cannot sign anyone in", async () => {
    vi.stubEnv("SESSION_SECRET", "");
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await post(valid);
    vi.unstubAllEnvs();
    vi.stubEnv("MONGODB_DB", TEST_DB);

    expect(response.status).toBe(500);
    expect(await (await users()).countDocuments()).toBe(0);
  });

  test("refuses a form posted from another site as plain text", async () => {
    const response = await post(valid, "text/plain");

    expect(response.status).toBe(415);
    expect(await (await users()).countDocuments()).toBe(0);
  });
});
