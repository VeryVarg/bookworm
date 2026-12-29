import { describe, expect, test } from "vitest";
import { buildUpstreamUrl } from "../../src/features/call/signed-url";

const ids = { orgId: "org1", workspaceId: "ws1", appId: "app1", appVersion: "1" };

describe("buildUpstreamUrl", () => {
  test("builds Sarvam's link for our own app and drops unknown query fields", () => {
    const query = new URLSearchParams({ interaction_type: "call", extra: "x" });
    const url = buildUpstreamUrl({ org: "org1", ws: "ws1", app: "app1" }, query, ids);
    expect(url).toBe(
      "https://apps.sarvam.ai/api/app-runtime/orgs/org1/workspaces/ws1/apps/app1/url?interaction_type=call&version=1",
    );
  });

  test("names the agent version itself, whatever the browser asks for", () => {
    const query = new URLSearchParams({ interaction_type: "call", version: "9" });
    const url = buildUpstreamUrl({ org: "org1", ws: "ws1", app: "app1" }, query, ids);
    expect(url).toMatch(/interaction_type=call&version=1$/);
  });

  test("returns null when any ID is not ours", () => {
    const query = new URLSearchParams();
    expect(buildUpstreamUrl({ org: "other", ws: "ws1", app: "app1" }, query, ids)).toBeNull();
    expect(buildUpstreamUrl({ org: "org1", ws: "other", app: "app1" }, query, ids)).toBeNull();
    expect(buildUpstreamUrl({ org: "org1", ws: "ws1", app: "other" }, query, ids)).toBeNull();
  });
});
