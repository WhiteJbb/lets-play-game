import { useEffect, useState } from "react";
import type { Id } from "../shared/games.ts";
import type { RankDivision, RankMode } from "../shared/rank.ts";

export type RankQuery = {
  game?: Id;
  division: RankDivision;
  mode: RankMode | "all";
  seasonId?: string;
  seats?: number;
  page?: number;
};

export function rankQuery(selected: RankQuery) {
  const known = new URLSearchParams();
  for (const [key, value] of Object.entries(selected))
    if (value !== undefined) known.set(key, String(value));
  return known.toString();
}

type Load<T> =
  | { key: string; phase: "loading" }
  | { key: string; phase: "ready"; data: T }
  | { key: string; phase: "error"; status: number };

export function useRankRead<T>(path: string | undefined) {
  const [revision, revise] = useState(0);
  const key = (path ?? "") + "\n" + revision;
  const [state, setState] = useState<Load<T>>({ key, phase: "loading" });
  useEffect(() => {
    if (!path) return;
    let live = true;
    const abort = new AbortController();
    const timer = window.setTimeout(() => abort.abort(), 9000);
    void fetch(path, {
      cache: "no-store",
      credentials: "same-origin",
      signal: abort.signal,
    })
      .then(async (response) => {
        if (!live) return;
        if (!response.ok) {
          setState({ key, phase: "error", status: response.status });
          return;
        }
        const data = (await response.json()) as T;
        if (live) setState({ key, phase: "ready", data });
      })
      .catch(() => {
        if (live) setState({ key, phase: "error", status: 0 });
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      live = false;
      abort.abort();
      window.clearTimeout(timer);
    };
  }, [key, path]);
  return {
    state: state.key === key ? state : ({ key, phase: "loading" } as const),
    retry: () => revise((value) => value + 1),
  };
}

export const number = new Intl.NumberFormat("ko-KR");
export const date = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  timeZone: "Asia/Seoul",
});
export const signedRp = (rp: number) =>
  (rp > 0 ? "+" : rp < 0 ? "−" : "") + number.format(Math.abs(rp));
export const rpText = (rp: number) => number.format(rp) + " RP";

export function seasonLabel(value: string) {
  const pieces = /^(\d{4})[-_.]?(?:Q|S|분기)[-_.]?([1-4])$/i.exec(value);
  return pieces ? pieces[1] + "년 " + pieces[2] + "시즌" : value;
}
