import { refreshOttStream } from "@/lib/ott/quota-api";
import { refreshDelayMs } from "@/lib/ott-link-expiry";

export { refreshDelayMs };

export function createStreamRenewal(audience: "student" | "teacher" | "admin", contentId: string) {
  let timer: number | null = null;
  let inflight: Promise<string | null> | null = null;
  let stopped = false;
  let failures = 0;

  const clear = () => {
    if (timer != null) window.clearTimeout(timer);
    timer = null;
  };

  async function renew(): Promise<string | null> {
    if (stopped) return null;
    if (inflight) return inflight;
    inflight = refreshOttStream(audience, contentId)
      .then((result) => {
        if (!result.ok || !result.data?.playbackUrl) {
          failures += 1;
          return null;
        }
        failures = 0;
        return result.data.playbackUrl;
      })
      .catch(() => {
        failures += 1;
        return null;
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
  }

  return {
    schedule(url: string | null | undefined, onRenewed: (nextUrl: string) => void, onStopped: () => void) {
      const arm = (current: string | null | undefined) => {
        clear();
        const delay = refreshDelayMs(current);
        if (delay == null || stopped) return;
        timer = window.setTimeout(() => {
          void renew().then((next) => {
            if (stopped) return;
            if (next) onRenewed(next);
            else if (failures >= 3) onStopped();
            else arm(current);
          });
        }, delay);
      };
      arm(url);
    },
    stop() {
      stopped = true;
      clear();
    },
    renew,
  };
}
