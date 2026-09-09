/** Bunny Player.js versions emit either an object or a JSON-encoded value. */
export function parsePlayerTiming(value: unknown): { seconds: number; duration: number } | null {
  try {
    const data = typeof value === "string" ? JSON.parse(value) : value;
    if (!data || typeof data !== "object") return null;
    const seconds = Number(data.seconds);
    const duration = Number(data.duration);
    if (!Number.isFinite(seconds) || seconds < 0 || !Number.isFinite(duration) || duration <= 0) {
      return null;
    }
    return { seconds, duration };
  } catch {
    return null;
  }
}
