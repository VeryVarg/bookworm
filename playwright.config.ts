import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile(".env");

/** Its own database, so a run never touches a real reader's data. */
process.env.MONGODB_DB = "bookworm_e2e";

const PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  outputDir: "test-results",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The Chrome already on the machine, so no browser is downloaded.
    channel: "chrome",
    viewport: { width: 375, height: 667 },
    isMobile: true,
    hasTouch: true,
    permissions: ["microphone"],
    launchOptions: {
      args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
    },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: { MONGODB_DB: "bookworm_e2e" },
  },
});
