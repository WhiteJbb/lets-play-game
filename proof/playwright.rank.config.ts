import { defineConfig } from "@playwright/test";
/** Tests start their own isolated servers/DBs. No shared dev-server port. */
export default defineConfig({
  testDir: "../tests",
  workers: 1,
  outputDir: "../test-results",
  timeout: 90000,
  use: {
    actionTimeout: 10000,
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
      args: [
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--disable-webgl",
      ],
    },
  },
});
