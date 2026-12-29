import { describe, expect, test, vi } from "vitest";
import { readAppSettings } from "@/lib/settings";
import { getSession } from "@/lib/session";

const { cookies } = vi.hoisted(() => ({ cookies: vi.fn(async () => ({ get() {}, set() {} })) }));
vi.mock("next/headers", () => ({ cookies }));

const env = {
  MONGODB_URI: "mongodb://localhost",
  SESSION_SECRET: "x".repeat(32),
};

describe("readAppSettings", () => {
  test("returns the settings when all are present", () => {
    expect(readAppSettings(env)).toEqual({
      ok: true,
      value: {
        mongoUri: env.MONGODB_URI,
        sessionSecret: env.SESSION_SECRET,
      },
    });
  });

  test("names every missing setting", () => {
    expect(readAppSettings({})).toEqual({
      ok: false,
      missing: ["MONGODB_URI", "SESSION_SECRET"],
    });
  });

  test("treats a short session secret as missing", () => {
    const result = readAppSettings({ ...env, SESSION_SECRET: "short" });
    expect(result).toEqual({ ok: false, missing: ["SESSION_SECRET"] });
  });
});

// Reading cookies first is what tells the build not to prepare a signed-in page in advance.
test("reads the cookies before it complains about a missing secret", async () => {
  vi.stubEnv("SESSION_SECRET", "");

  await expect(getSession()).rejects.toThrow("SESSION_SECRET is not set");

  expect(cookies).toHaveBeenCalled();
  vi.unstubAllEnvs();
});
