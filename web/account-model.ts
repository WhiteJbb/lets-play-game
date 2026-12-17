import { useCallback, useEffect, useRef, useState } from "react";
import type { AccountResponse } from "../shared/account.ts";
import { renewRoomSession } from "./session.ts";
export function useAccount() {
  const [data, setData] = useState<AccountResponse>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++revision.current;
    try {
      const res = await fetch("/api/account", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as AccountResponse;
      if (id === revision.current) {
        setData(data);
        setError("");
      }
    } catch {
      if (id === revision.current) setError("계정 정보를 불러오지 못했어요.");
    }
  }, []);
  useEffect(() => {
    void refresh();
    const refreshVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", refreshVisible);
    return () =>
      document.removeEventListener("visibilitychange", refreshVisible);
  }, [refresh]);

  async function update(
    kind: "login" | "register" | "logout",
    values?: { username: string; password: string; inviteCode?: string },
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    revision.current++;
    try {
      const res = await fetch("/api/" + kind, {
        method: "POST",
        ...(values
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(values),
            }
          : {}),
      });
      const response = (await res.json()) as AccountResponse & {
        error?: string;
      };
      if (!res.ok) {
        setError(response.error ?? "계정 요청을 처리하지 못했어요.");
        return;
      }
      revision.current++;
      setData(response);
      renewRoomSession();
    } catch {
      setError("서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  return { data, error, busy, refresh, update, clearError: () => setError("") };
}
export type Account = ReturnType<typeof useAccount>;
