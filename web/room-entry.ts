const codePattern = /^[A-HJ-NP-Z2-9]{6}$/;

function bareCode(value: string) {
  const canonical = value.toUpperCase().replace(/\s/g, "");
  return codePattern.test(canonical) ? canonical : undefined;
}

// Share links are inputs, never navigations. Only extract a single valid room
// code from this deployment's own entry page, without contacting any URL.
export function roomEntryCode(
  input: string,
  location: Pick<Location, "origin" | "pathname">,
) {
  const value = input.trim();
  const code = bareCode(value);
  if (code) return code;
  if (!/^(https?:\/\/|\/|\?)/i.test(value)) return;
  try {
    const url = new URL(value, location.origin + location.pathname);
    if (
      url.origin !== location.origin ||
      url.pathname !== location.pathname ||
      url.username ||
      url.password
    )
      return;
    const codes = url.searchParams.getAll("room");
    if (codes.length !== 1) return;
    return bareCode(codes[0]);
  } catch {
    return;
  }
}
