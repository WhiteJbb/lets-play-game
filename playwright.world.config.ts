import { defineConfig } from "@playwright/test";

// Each live spec owns an isolated :memory: server and two actual browser seats.
export default defineConfig({
  testDir: "./tests",
  testMatch: ["world-cinematic.spec.ts", "world-city-experience.spec.ts"],
  workers: 1,
  outputDir: "./test-results",
  use: { actionTimeout: 10000 },
});
