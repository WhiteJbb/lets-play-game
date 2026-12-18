import { useCallback, useEffect, useRef, useState } from "react";
import type { AccountResponse } from "../shared/account.ts";
import { renewRoomSession } from "./session.ts";
function deadline(ms: number) {
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), ms);
  return { signal: abort.signal, clear: () => window.clearTimeout(timer) };
}
export function useAccount() {
  const [data, setData] = useState<AccountResponse>();
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++revision.current;
    setChecking(true);
    const request = deadline(8000);
    try {
      const res = await fetch("/api/account", {
        cache: "no-store",
        signal: request.signal,
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as AccountResponse;
      if (id === revision.current) {
        setData(data);
        setError("");
      }
    } catch {
      if (id === revision.current)
        setError("계정을 불러올 수 없어요. 다시 시도해 주세요.");
    } finally {
      request.clear();
      if (id === revision.current) setChecking(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const refreshVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", refreshVisible);
    // Other tabs share the HTTP-only cookie, not the socket handshake.
    const changed = (e: StorageEvent) => {
      if (e.key !== "table:account-change") return;
      renewRoomSession();
      void refresh();
    };
    window.addEventListener("table:session-ended", refresh);
    window.addEventListener("storage", changed);
    return () => {
      document.removeEventListener("visibilitychange", refreshVisible);
      window.removeEventListener("table:session-ended", refresh);
      window.removeEventListener("storage", changed);
    };
  }, [refresh]);

  async function update(
    kind: "login" | "register" | "logout",
    values?: { username: string; password: string; inviteCode?: string },
  ) {
    if (busy) return;
    setBusy(true);
    setChecking(false);
    setError("");
    revision.current++;
    const request = deadline(12000);
    try {
      const res = await fetch("/api/" + kind, {
        method: "POST",
        signal: request.signal,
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
      setChecking(false);
      setData(response);
      renewRoomSession();
      localStorage.setItem("table:account-change", String(Date.now()));
    } catch {
      setError("연결할 수 없어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      request.clear();
      setBusy(false);
    }
  }
  const applyAvatar = useCallback((avatar: string | null) => {
    // Updating an avatar must not reconnect the room or reassign its host.
    revision.current++;
    setChecking(false);
    setData((value) => (value?.profile ? { ...value, avatar } : value));
  }, []);
  const applyDisplayName = useCallback((displayName: string) => {
    revision.current++; setChecking(false);
    setData(value => value?.profile ? {...value, profile: {...value.profile, displayName}} : value);
  }, []);
  return {
    applyDisplayName,
    data,
    error,
    busy,
    checking,
    refresh,
    update,
    applyAvatar,
    clearError: () => setError(""),
  };
}
export type Account = ReturnType<typeof useAccount>;
