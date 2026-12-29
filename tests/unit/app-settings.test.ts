import { describe, expect, test } from "vitest";
import { readAppSettings } from "@/lib/settings";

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
