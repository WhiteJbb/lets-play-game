import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { openDatabase } from "./database.ts";
import type { BootstrapResult } from "./database.ts";
import {
  defaultAdminName,
  hashPassword,
  usernamePattern,
  validPassword,
} from "./passwords.ts";

class BootstrapError extends Error {}

async function readPassword(fromStdin: boolean) {
  if (fromStdin) {
    if (process.stdin.isTTY)
      throw new BootstrapError(
        "--stdin에는 비밀 파일 또는 파이프로 전달해 주세요.",
      );
    const buffers: Buffer[] = [];
    let length = 0;
    for await (const raw of process.stdin) {
      const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      length += chunk.length;
      if (length > 130)
        throw new BootstrapError("비밀번호는 최대 128바이트까지 가능해요.");
      buffers.push(chunk);
    }
    return new TextDecoder("utf-8", { fatal: true })
      .decode(Buffer.concat(buffers))
      .replace(/\r?\n$/, "");
  }
  if (!process.stdin.isTTY)
    throw new BootstrapError(
      "터미널에서 실행하거나 비밀번호를 --stdin으로 전달해 주세요.",
    );
  const mute = new Writable({
    write(_chunk, _encoding, done) {
      done();
    },
  });
  const rl = createInterface({
    input: process.stdin,
    output: mute,
    terminal: true,
  });
  const abort = new AbortController();
  const cancel = () => abort.abort();
  rl.once("SIGINT", cancel);
  rl.once("close", cancel);
  const prompt = async (label: string) => {
    process.stderr.write(label);
    try {
      return await rl.question("", { signal: abort.signal });
    } finally {
      process.stderr.write("\n");
    }
  };
  try {
    const first = await prompt("관리자 비밀번호 (입력값 표시 안 함): ");
    if (!validPassword(first))
      throw new BootstrapError(
        "비밀번호는 12자 이상, 128바이트 이하여야 해요.",
      );
    const confirmation = await prompt("비밀번호 다시 입력: ");
    if (first !== confirmation)
      throw new BootstrapError("입력한 두 비밀번호가 달라요.");
    return first;
  } finally {
    rl.close();
  }
}

function report(status: BootstrapResult, username: string) {
  switch (status) {
    case "created":
      console.log("관리자 계정을 초기화했어요: " + username);
      break;
    case "already":
      console.log(
        "이 관리자 계정이 이미 있어요. 기존 비밀번호는 변경하지 않았어요.",
      );
      break;
    case "occupied":
      throw new BootstrapError(
        "이 아이디를 일반 계정으로 사용 중이에요. ADMIN_USERNAME으로 다른 아이디를 지정해 주세요.",
      );
    case "another-admin":
      throw new BootstrapError(
        "이미 다른 관리자 계정이 있어요. 이 명령은 기존 관리자를 변경하지 않아요.",
      );
  }
}

async function main() {
  const args = process.argv.slice(2);
  const fromStdin = args.length === 1 && args[0] === "--stdin";
  if (args.length && !fromStdin)
    throw new BootstrapError(
      "비밀번호를 인수로 받지 않아요. 기본 숨김 입력 또는 --stdin을 사용해 주세요.",
    );
  const username = (process.env.ADMIN_USERNAME ?? defaultAdminName)
    .trim()
    .toLowerCase();
  if (!usernamePattern.test(username))
    throw new BootstrapError(
      "ADMIN_USERNAME은 영문·숫자·밑줄 조합 3~20자로 설정해 주세요.",
    );
  const db = openDatabase(process.env.DB_PATH ?? "./data/hanpan.sqlite");
  try {
    const state = db.adminStatus(username);
    if (state !== "available") {
      report(state, username);
      return;
    }
    const password = await readPassword(fromStdin);
    if (!validPassword(password) || /[\r\n\0]/.test(password))
      throw new BootstrapError(
        "비밀번호는 줄바꿈 없이 12자 이상, 128바이트 이하여야 해요.",
      );
    const secret = await hashPassword(password);
    report(db.bootstrapAdmin(username, secret), username);
  } finally {
    db.close();
  }
}

void main().catch((error: unknown) => {
  // Only print our controlled messages; never print parser data or a stack.
  const safe =
    error instanceof BootstrapError
      ? error.message
      : "관리자 계정을 초기화하지 못했어요. DB 경로와 파일 권한을 확인해 주세요.";
  console.error(safe);
  process.exitCode = 1;
});
