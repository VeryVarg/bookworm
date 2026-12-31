import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST } from "@/app/api/events/route";
import { ANONYMOUS_PER_DAY } from "@/features/events/events";
import { closeDb, getDb } from "@/lib/database";

let userId: string | undefined;
vi.mock("@/lib/session", () => ({ getSession: async () => ({ userId }) }));

if (existsSync(".env")) process.loadEnvFile(".env");
const TEST_DB = `bookworm_test_${randomUUID().slice(0, 8)}`;
const events = async () => (await getDb()).collection("events");

const post = (body: unknown, contentType = "application/json") =>
  POST(
    new Request("http://localhost/api/events", {
      method: "POST",
      headers: { "content-type": contentType },
      body: JSON.stringify(body),
    }),
  );
const visitorId = "3f1c2b7e-9a44-4c1e-8d0a-5b6f7a8c9d0e";
const onCard = { workId: "OL1W", runId: "a".repeat(24) };
const saved = async () =>
  (await (await events()).find({}, { projection: { _id: 0 } }).toArray()).map(({ at, ...rest }) => {
    expect(at).toBeInstanceOf(Date);
    return rest;
  });

describe.skipIf(!process.env.MONGODB_URI)("POST /api/events", () => {
  beforeAll(() => void vi.stubEnv("MONGODB_DB", TEST_DB));

  beforeEach(async () => {
    userId = undefined;
    await (await events()).deleteMany({});
    const recommendations = (await getDb()).collection("recommendations");
    await recommendations.deleteMany({});
    await recommendations.insertMany(
      ["OL1W", "OL2W"].map((id) => ({ user_id: "reader-1", run_id: onCard.runId, ol_work_id: id })),
    );
  });

  test.each([
    ["a book never recommended", "reader-1", { ...onCard, workId: "a@b.com" }],
    ["a book from another search", "reader-1", { ...onCard, runId: "b".repeat(24) }],
    ["another reader's book", "reader-2", onCard],
  ])("refuses a card step about %s", async (_, reader, card) => {
    userId = reader;

    const response = await post({ name: "card_shown", ...card, position: 1 });

    expect(response.status).toBe(404);
    expect(await saved()).toEqual([]);
  });

  afterAll(async () => {
    await (await getDb()).dropDatabase();
    await closeDb();
    vi.unstubAllEnvs();
  });

  test("counts an email step once for a visitor who has not signed in", async () => {
    const first = await post({ name: "email_screen_shown", visitorId });
    await post({ name: "email_screen_shown", visitorId });

    expect(first.status).toBe(200);
    expect(await saved()).toEqual([
      { name: "email_screen_shown", user_id: null, data: { visitor_id: visitorId } },
    ]);
  });

  test("ties the visitor to the reader on sign-in", async () => {
    userId = "reader-1";
    await post({ name: "signed_in", visitorId });

    expect(await saved()).toEqual([
      { name: "signed_in", user_id: "reader-1", data: { visitor_id: visitorId } },
    ]);
  });

  test.each([
    [{ name: "signed_in", visitorId }],
    [{ name: "card_shown", ...onCard, position: 1 }],
    [{ name: "call_not_started", reason: "busy" }],
  ])("refuses %j without a sign-in", async (event) => {
    expect((await post(event)).status).toBe(401);
    expect(await saved()).toEqual([]);
  });

  test("keeps how a card action was first made, and counts it once", async () => {
    userId = "reader-1";
    const action = { name: "card_action", ...onCard, action: "not_for_me" };
    await post({ ...action, via: "swipe" });
    await post({ ...action, via: "button" });

    expect(await saved()).toEqual([
      {
        name: "card_action",
        user_id: "reader-1",
        data: { work_id: "OL1W", action: "not_for_me", run_id: onCard.runId, via: "swipe" },
      },
    ]);
  });

  test("counts each different action, card and reason separately", async () => {
    userId = "reader-1";
    await post({ name: "card_shown", ...onCard, position: 1 });
    await post({ name: "card_shown", ...onCard, workId: "OL2W", position: 2 });
    await post({ name: "details_action", ...onCard, action: "back" });
    await post({ name: "details_action", ...onCard, action: "save" });
    await post({ name: "call_not_started", reason: "mic_blocked" });
    await post({ name: "call_not_started", reason: "failed" });

    expect(await saved()).toHaveLength(6);
  });

  test("stops taking anonymous steps past the day's limit, and keeps taking readers'", async () => {
    const old = Array.from({ length: ANONYMOUS_PER_DAY }, () => ({
      name: "email_screen_shown",
      user_id: null,
      at: new Date(),
      data: { visitor_id: randomUUID() },
    }));
    await (await events()).insertMany(old);

    const anonymous = await post({ name: "email_entered", visitorId });
    userId = "reader-1";
    await post({ name: "signed_in", visitorId });

    expect(anonymous.status).toBe(200);
    expect(await (await events()).countDocuments({ name: "email_entered" })).toBe(0);
    expect(await (await events()).countDocuments({ name: "signed_in" })).toBe(1);
  });

  test("refuses a form posted from another site, and a body it does not know", async () => {
    expect((await post({ name: "email_entered", visitorId }, "text/plain")).status).toBe(415);
    expect((await post({ name: "email_entered", visitorId, email: "a@b.com" })).status).toBe(400);
    expect(await saved()).toEqual([]);
  });
});
