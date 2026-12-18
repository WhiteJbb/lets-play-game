import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "journey-outcomes.spec.ts",
  workers: 1,
  timeout: 90000,
  use: { actionTimeout: 7000 },
  reporter: [["list"]],
  outputDir: "proof/life-browser",
});
