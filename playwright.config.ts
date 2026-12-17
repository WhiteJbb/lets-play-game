import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 90000,
  use: {
    actionTimeout: 5000,
    baseURL: "http://127.0.0.1:4317",
    reducedMotion: "reduce",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: "npm start",
    env: { PORT: "4317", HOST: "127.0.0.1", DB_PATH: ":memory:" },
    url: "http://127.0.0.1:4317/health",
  },
});
