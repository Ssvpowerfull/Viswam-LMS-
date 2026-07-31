/** Append `from=account` so destination pages can return to Account. */
export function withFromAccount(href: string): string {
  const path = String(href || "").trim();
  if (!path) return path;
  if (/(?:^|[?&])from=account(?:&|$)/.test(path)) return path;
  return path.includes("?") ? `${path}&from=account` : `${path}?from=account`;
}

export function isFromAccountSearch(search: string): boolean {
  try {
    return new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("from") === "account";
  } catch {
    return false;
  }
}
