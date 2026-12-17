// This history flag affects the local view only. The saved seat and socket
// still decide whether that room exists and whether this client may return.
export const homeRoom = () =>
  typeof history.state?.t5HomeRoom === "string" &&
  !new URLSearchParams(location.search).has("room")
    ? (history.state.t5HomeRoom as string)
    : undefined;

export function roomUrl(code?: string) {
  const url = new URL(location.href);
  if (code) url.searchParams.set("room", code);
  else url.searchParams.delete("room");
  url.hash = "";
  return url.pathname + url.search;
}
