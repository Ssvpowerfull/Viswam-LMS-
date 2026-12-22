import { requireOptionalNativeModule } from 'expo';

/** Android-only LAN helpers for DLNA smart TVs (Samsung, LG, …). Null on iOS / Expo Go. */
export type SkillhourDlnaNative = {
  addListener?(event: 'onRendererReply', handler: (reply: { location: string; from: string }) => void): { remove(): void };
  /** SSDP scan for MediaRenderers: raw LOCATION + the address that answered. */
  discover(timeoutMs: number): Promise<{ location: string; from: string }[]>;
  /** Plain-HTTP request to a private LAN address only (release builds block cleartext fetch). */
  request(
    url: string,
    method: string,
    headers: Record<string, string>,
    body: string | null,
    timeoutMs: number,
  ): Promise<{ status: number; body: string }>;
  /** Relay that serves one HTTPS video to one TV with the DLNA headers Samsung needs for pause/seek. */
  startRelay(source: string, tvHost: string): Promise<string>;
  stopRelay(): void;
};

export default requireOptionalNativeModule<SkillhourDlnaNative>('SkillhourDlna');
