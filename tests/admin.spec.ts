import { memberName } from "./fixtures/nickname.ts";
import { expect, test } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import { createApp } from "../server/app.ts";

test("admin initialized at the terminal logs in and hosts while signup is closed", async ({
  page,
}) => {
  const folder = mkdtempSync(join(tmpdir(), "hanpan-admin-smoke-"));
  const path = join(folder, "smoke.sqlite");
  const password = "synthetic UI test passphrase";
  const cli = spawnSync(process.execPath, ["server/admin.ts", "--stdin"], {
    input: password + "\n",
    encoding: "utf8",
    env: { ...process.env, DB_PATH: path, ADMIN_USERNAME: "admin" },
    timeout: 7000,
  });
  expect(cli.status).toBe(0);
  const runtime = createApp({
    dbPath: path,
    signupInviteCode: "",
    allowInsecure: false,
  });
  try {
    runtime.app.use(express.static("dist"));
    runtime.server.listen(0, "127.0.0.1");
    await once(runtime.server, "listening");
    const addr = runtime.server.address();
    if (!addr || typeof addr !== "object")
      throw new Error("Server did not bind");
    await page.goto("http://127.0.0.1:" + addr.port);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("button", { name: "회원가입" }),
    ).toBeDisabled();
    await dialog.getByLabel("아이디").fill("admin");
    await dialog.getByLabel("비밀번호").fill(password);
    await dialog.getByRole("button", { name: "로그인하기" }).click();
    await expect(
      dialog.getByText("@admin · 관리자", { exact: true }),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "계정 창 닫기" }).click();
    await page
      .getByRole("button", { name: "요트 다이스 2–6인", exact: true })
      .click();
    await memberName(page, "호스트");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(page.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await expect(
      page.getByText("@admin · 관리자", { exact: true }),
    ).toHaveCount(0);
  } finally {
    await runtime.stop();
    rmSync(folder, { recursive: true, force: true });
  }
});
