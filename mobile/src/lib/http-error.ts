/** A failed API read. Carries the HTTP status (0 = network) so screens can tell "not found" from an outage. */
export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** Throw this from a list/detail helper instead of returning [] or null when the read failed. */
export function loadFailed(res: { status: number; message?: string }, what: string): HttpError {
  const detail = res.message?.trim();
  return new HttpError(
    res.status,
    detail ? `Could not load ${what}: ${detail}` : `Could not load ${what}.${res.status ? '' : ` ${CHECK_CONNECTION}`}`,
  );
}

export function loadErrorMessage(err: unknown, what: string): string {
  if (err instanceof HttpError) return err.message;
  return `Could not load ${what}. Check your connection and try again.`;
}

const CHECK_CONNECTION = 'Check your connection and try again.';
const SERVER_PROBLEM = 'Something went wrong on our side. Please try again in a few minutes.';

/**
 * Title + hint for a load-error card, e.g. "Couldn't load schools". Messages that say "Check your connection"
 * come from requests that never reached the server; any other failure is the server's (crash, 500, 502 proxy). Drops HTTP codes.
 */
export function loadErrorParts(message: string): { title: string; hint: string } {
  const network = message.includes(CHECK_CONNECTION);
  const fallbackHint = network ? CHECK_CONNECTION : SERVER_PROBLEM;
  const clean = message
    .replace(/\s*\(HTTP [^)]*\)/g, '')
    .replace(CHECK_CONNECTION, '')
    .replace(SERVER_PROBLEM, '')
    .trim()
    .replace(/\.$/, '');
  if (/^(could not|couldn't|unable to|we couldn't)\b/i.test(clean)) {
    // several joined errors: the first is the title, the rest go above the hint
    // ("Could not load X: server detail" keeps the detail out of the title too)
    const [first, ...rest] = clean.split(/\.\s+/);
    const [head, ...detail] = first.split(/:\s+/);
    const extra = [detail.join(': '), ...rest].filter(Boolean).join('. ');
    return { title: head.replace(/^could not/i, "Couldn't"), hint: extra ? `${extra}. ${fallbackHint}` : fallbackHint };
  }
  return { title: "Couldn't load this", hint: clean ? `${clean}.` : fallbackHint };
}
