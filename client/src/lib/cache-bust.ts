/** Append a timestamp so browsers/WebViews never serve stale OTT catalog or quota. */
export function withCacheBust(path: string): string {
  const sep = path.includes("?") ? "&" : "?";
  return `${path}${sep}_=${Date.now()}`;
}
