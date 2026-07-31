/** Append `from=account` so destination screens can return to Account. */
export function withFromAccount(href: string): string {
  const path = String(href || '').trim();
  if (!path) return path;
  if (/(?:^|[?&])from=account(?:&|$)/.test(path)) return path;
  return path.includes('?') ? `${path}&from=account` : `${path}?from=account`;
}

export function isFromAccountParam(from: unknown): boolean {
  if (Array.isArray(from)) return from[0] === 'account';
  return from === 'account';
}
