import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "old-maid*.spec.ts",
  workers: 1,
  timeout: 180000,
  use: {
    actionTimeout: 10000,
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
      args: ["--no-sandbox", "--disable-webgl", "--disable-gpu"],
    },
  },
});
