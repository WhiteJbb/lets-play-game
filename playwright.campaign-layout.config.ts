import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: [
    "campaign-layout.spec.ts",
    "campaign-ledger.spec.ts",
    "world-city-experience.spec.ts",
    "journey-decision-cards.spec.ts",
    "journey-rules.spec.ts",
    "journey-outcomes.spec.ts",
  ],
  workers: 1,
  timeout: 90000,
  use: {
    actionTimeout: 7000,
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
      args: ["--disable-gpu", "--disable-webgl"],
    },
  },
  outputDir: "proof/campaign-layout",
  reporter: [["list"]],
  webServer:
    process.env.CAMPAIGN_PRODUCTION_ONLY === "1"
      ? undefined
      : {
          command: "npm run preview:solo -- --port 4498",
          url: "http://127.0.0.1:4498/debug",
        },
});
