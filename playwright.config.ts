import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";
const testInvite = (process.env.HANPAN_TEST_INVITE ??=
  randomBytes(32).toString("base64url"));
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
  webServer: [
    {
      command: "npm start",
      env: {
        PORT: "4317",
        HOST: "127.0.0.1",
        DB_PATH: ":memory:",
        SIGNUP_INVITE_CODE: testInvite,
      },
      url: "http://127.0.0.1:4317/health",
    },
    {
      command: "npm run preview:solo -- --port 4318",
      url: "http://127.0.0.1:4318/debug",
    },
  ],
});
