import { Platform } from 'react-native';
import SkillhourDlna from '@/modules/skillhour-dlna';
import {
  AVT,
  DLNA_FEATURES,
  RC,
  didlFor,
  formatDlnaTime,
  isPrivateIPv4,
  mapTransportState,
  parseDescription,
  parseDlnaTime,
  soapEnvelope,
  xmlEscape,
  xmlText,
  type DlnaTv,
} from '@/src/lib/dlna/dlna-core';

export type { DlnaTv };

/** Android build with the SkillHour DLNA module (not iOS, not Expo Go, not a TV build). */
export function isDlnaAvailable(): boolean {
  return Platform.OS === 'android' && !Platform.isTV && Boolean(SkillhourDlna);
}

function lanRequest(url: string, opts: { method?: string; headers?: Record<string, string>; body?: string | null; timeoutMs?: number } = {}) {
  if (!SkillhourDlna) return Promise.reject(new Error('DLNA not available in this build'));
  return SkillhourDlna.request(url, opts.method || 'GET', opts.headers || {}, opts.body ?? null, opts.timeoutMs ?? 5000);
}

/** Smart TVs (DLNA media renderers) on this Wi-Fi; empty list when none answer. */
export async function discoverDlnaTvs(timeoutMs = 3500): Promise<DlnaTv[]> {
  if (!isDlnaAvailable() || !SkillhourDlna) return [];
  const replies = await SkillhourDlna.discover(timeoutMs);
  const tvs: DlnaTv[] = [];
  await Promise.all(
    replies
      .filter((r) => isPrivateIPv4(r.from))
      .map(async ({ location, from }) => {
        try {
          const res = await lanRequest(location, { timeoutMs: 3000 });
          const tv = res.status === 200 ? parseDescription(res.body, location, from) : null;
          if (tv && !tvs.some((t) => t.id === tv.id)) tvs.push(tv);
        } catch {
          /* TV went away mid-scan */
        }
      }),
  );
  return tvs.sort((a, b) => a.name.localeCompare(b.name));
}

export type DlnaStatus = {
  name: string;
  position: number;
  duration: number;
  playing: boolean;
};

type Listener = (status: DlnaStatus | null, lastPosition: number | null) => void;

/**
 * One cast to one DLNA TV. The TV pulls the video through a relay on the phone (adds the headers Samsung
 * needs for pause/seek); falls back to the CDN link directly if the relay cannot start.
 */
export class DlnaSession {
  private timer: ReturnType<typeof setInterval> | null = null;
  private polling = false;
  private closed = false;
  private sawPlaying = false;
  private pendingSeek = 0;
  private failures = 0;
  private status: DlnaStatus;

  constructor(
    readonly tv: DlnaTv,
    private readonly listener: Listener,
  ) {
    this.status = { name: tv.name, position: 0, duration: 0, playing: false };
  }

  private async soap(service: string, controlUrl: string, action: string, args = ''): Promise<string> {
    const res = await lanRequest(controlUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPACTION: `"${service}#${action}"` },
      body: soapEnvelope(service, action, args),
      timeoutMs: 8000,
    });
    if (res.status !== 200) throw new Error(`${action} refused: ${xmlText(res.body, 'errorDescription') || res.status}`);
    return res.body;
  }

  private avt(action: string, args = '') {
    return this.soap(AVT, this.tv.avtControl, action, args);
  }

  async start({ url, title, posterUrl, startTime = 0 }: { url: string; title?: string; posterUrl?: string | null; startTime?: number }) {
    await this.avt('Stop').catch(() => null); // nothing playing is fine
    let playUrl = url;
    let features: string | null = null;
    try {
      playUrl = (await SkillhourDlna!.startRelay(url, this.tv.host)) || url;
      features = playUrl !== url ? DLNA_FEATURES : null;
    } catch {
      // Plays from the CDN directly; only pause/seek may be refused by some TVs.
    }
    await this.avt(
      'SetAVTransportURI',
      `<CurrentURI>${xmlEscape(playUrl)}</CurrentURI><CurrentURIMetaData>${xmlEscape(didlFor({ url: playUrl, title, posterUrl, features }))}</CurrentURIMetaData>`,
    );
    await this.avt('Play', '<Speed>1</Speed>');
    this.pendingSeek = startTime > 0 ? startTime : 0;
    this.status = { ...this.status, position: this.pendingSeek };
    this.emit();
    this.timer = setInterval(() => void this.poll(), 1500);
  }

  private emit() {
    if (!this.closed) this.listener({ ...this.status }, null);
  }

  private async poll() {
    if (this.polling || this.closed) return;
    this.polling = true;
    try {
      const info = await this.avt('GetTransportInfo');
      const pos = await this.avt('GetPositionInfo');
      this.failures = 0;
      const state = mapTransportState(xmlText(info, 'CurrentTransportState'));
      const failed = xmlText(info, 'CurrentTransportStatus') === 'ERROR_OCCURRED';
      const position = parseDlnaTime(xmlText(pos, 'RelTime'));
      const duration = parseDlnaTime(xmlText(pos, 'TrackDuration'));
      if (state === 'PLAYING') {
        this.sawPlaying = true;
        if (this.pendingSeek) {
          const to = this.pendingSeek;
          this.pendingSeek = 0;
          await this.avt('Seek', `<Unit>REL_TIME</Unit><Target>${formatDlnaTime(to)}</Target>`).catch(() => null);
        }
      }
      if (state === 'IDLE' && (this.sawPlaying || failed)) {
        // Video ended, or someone pressed stop on the TV remote.
        this.close(false);
        return;
      }
      this.status = {
        ...this.status,
        position: !this.pendingSeek && position != null ? position : this.status.position,
        duration: duration && duration > 0 ? duration : this.status.duration,
        playing: state === 'PLAYING' || (state === 'BUFFERING' && this.status.playing),
      };
      this.emit();
    } catch {
      this.failures += 1;
      if (this.failures >= 3) this.close(false);
    } finally {
      this.polling = false;
    }
  }

  play() {
    this.status = { ...this.status, playing: true };
    this.emit();
    void this.avt('Play', '<Speed>1</Speed>').catch(() => undefined);
  }

  pause() {
    this.status = { ...this.status, playing: false };
    this.emit();
    void this.avt('Pause').catch(() => undefined);
  }

  seek(seconds: number) {
    const to = Math.max(0, seconds);
    this.status = { ...this.status, position: to };
    this.emit();
    void this.avt('Seek', `<Unit>REL_TIME</Unit><Target>${formatDlnaTime(to)}</Target>`).catch(() => undefined);
  }

  /** Volume 0–1 on the TV, when it offers RenderingControl. */
  setVolume(level: number) {
    if (!this.tv.rcControl) return;
    const v = Math.round(Math.min(1, Math.max(0, level)) * 100);
    void this.soap(RC, this.tv.rcControl, 'SetVolume', `<Channel>Master</Channel><DesiredVolume>${v}</DesiredVolume>`).catch(() => undefined);
  }

  /** Ends the cast; stopTv also stops the TV (user action, or leaving the player). */
  close(stopTv = true) {
    if (this.closed) return;
    if (stopTv) void this.avt('Stop').catch(() => undefined);
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    try {
      SkillhourDlna?.stopRelay();
    } catch {
      /* already stopped */
    }
    this.listener(null, this.status.position);
  }
}
