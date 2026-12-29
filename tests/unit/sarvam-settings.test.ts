import { describe, expect, test } from "vitest";
import { readSarvamSettings } from "../../src/lib/settings";

const env = {
  SARVAM_VOICE_API_KEY: "k",
  SARVAM_ORG_ID: "o",
  SARVAM_WORKSPACE_ID: "w",
  SARVAM_APP_ID: "a",
};
const version = (extra: Record<string, string>) => {
  const read = readSarvamSettings({ ...env, ...extra });
  return read.ok ? read.value.appVersion : null;
};

describe("readSarvamSettings", () => {
  test("asks for version 1 of the agent unless told otherwise", () => {
    expect(version({})).toBe("1");
    expect(version({ SARVAM_APP_VERSION: "" })).toBe("1");
  });

  test("takes the version the owner sets", () => {
    expect(version({ SARVAM_APP_VERSION: "3" })).toBe("3");
  });
});
