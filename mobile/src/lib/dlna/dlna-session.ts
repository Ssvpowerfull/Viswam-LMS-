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
  parseLanHttpUrl,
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
export async function discoverDlnaTvs(timeoutMs = 3500, onFound?: (tvs: DlnaTv[]) => void): Promise<DlnaTv[]> {
  if (!isDlnaAvailable() || !SkillhourDlna) return [];
  const tvs: DlnaTv[] = [];
  const pending = new Map<string, Promise<void>>();
  const inspect = ({ location, from }: { location: string; from: string }) => {
    if (!isPrivateIPv4(from) || parseLanHttpUrl(location)?.host !== from || pending.has(location)) return;
    pending.set(location, lanRequest(location, { timeoutMs: 3000 }).then(res => {
      const tv = res.status === 200 ? parseDescription(res.body, location, from) : null;
      if (tv && !tvs.some(t => t.id === tv.id)) {
        tvs.push(tv);
        onFound?.([...tvs]);
      }
    }).catch(() => { /* A renderer disappearing must not block other replies. */ }));
  };
  // Keep the full MX window, but validate individual replies as soon as they arrive.
  const subscription = SkillhourDlna.addListener?.('onRendererReply', inspect);
  try {
    (await SkillhourDlna.discover(timeoutMs)).forEach(inspect);
  } finally {
    subscription?.remove();
  }
  await Promise.all(pending.values());
  return tvs.sort((a, b) => a.name.localeCompare(b.name));
}

export type DlnaStatus = {
  name: string;
  position: number;
  duration: number;
  playing: boolean;
  volume?: number;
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
  private idleSamples = 0;
  private volumePending = false;
  private nextVolumeAt = 0;
  private volumeRevision = 0;
  private status: DlnaStatus;

  constructor(
    readonly tv: DlnaTv,
    private readonly listener: Listener,
    private readonly onRefused?: () => void,
  ) {
    this.status = { name: tv.name, position: 0, duration: 0, playing: false };
  }

  private async soap(service: string, controlUrl: string, action: string, args = '', timeoutMs = 8000): Promise<string> {
    const res = await lanRequest(controlUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPACTION: `"${service}#${action}"` },
      body: soapEnvelope(service, action, args),
      timeoutMs,
    });
    if (res.status !== 200) throw new Error(`${action} refused: ${xmlText(res.body, 'errorDescription') || res.status}`);
    return res.body;
  }

  private avt(action: string, args = '') {
    return this.soap(this.tv.avtService || AVT, this.tv.avtControl, action, args);
  }

  async start({ url, title, posterUrl, startTime = 0 }: { url: string; title?: string; posterUrl?: string | null; startTime?: number }) {
    if (this.closed) return;
    await this.avt('Stop').catch(() => null); // nothing playing is fine
    if (this.closed) return;
    let playUrl = url;
    let features: string | null = null;
    try {
      playUrl = (await SkillhourDlna!.startRelay(url, this.tv.host)) || url;
      features = playUrl !== url ? DLNA_FEATURES : null;
    } catch {
      // Plays from the CDN directly; only pause/seek may be refused by some TVs.
    }
    if (this.closed) return;
    await this.avt(
      'SetAVTransportURI',
      `<CurrentURI>${xmlEscape(playUrl)}</CurrentURI><CurrentURIMetaData>${xmlEscape(didlFor({ url: playUrl, title, posterUrl, features }))}</CurrentURIMetaData>`,
    );
    if (this.closed) return;
    await this.avt('Play', '<Speed>1</Speed>');
    this.pendingSeek = startTime > 0 ? startTime : 0;
    this.status = { ...this.status, position: this.pendingSeek };
    this.emit();
    if (this.closed) return;
    this.timer = setInterval(() => void this.poll(), 1500);
  }

  private emit() {
    if (!this.closed) this.listener({ ...this.status }, null);
  }

  // RenderingControl is optional and can time out while transport is healthy.
  private async sampleVolume() {
    const control = this.tv.rcControl;
    if (!control || this.closed || this.volumePending || Date.now() < this.nextVolumeAt) return;
    this.volumePending = true;
    const revision = this.volumeRevision;
    this.nextVolumeAt = Date.now() + 6000;
    try {
      const result = await this.soap(this.tv.rcService || RC, control, 'GetVolume', '<Channel>Master</Channel>', 1500);
      if (this.closed || revision !== this.volumeRevision) return;
      const raw = xmlText(result, 'CurrentVolume');
      if (raw && /^\d+$/.test(raw) && Number(raw) <= 100 && this.status.volume !== Number(raw) / 100) {
        this.status.volume = Number(raw) / 100;
        this.emit();
      }
    } catch {
      // Keep the last known level. Transport decides whether the session is alive.
    } finally {
      this.volumePending = false;
    }
  }

  private async poll() {
    if (this.polling || this.closed) return;
    this.polling = true;
    try {
      const info = await this.avt('GetTransportInfo');
      if (this.closed) return;
      this.failures = 0;
      const state = mapTransportState(xmlText(info, 'CurrentTransportState'));
      const failed = xmlText(info, 'CurrentTransportStatus') === 'ERROR_OCCURRED';
      if (state === 'IDLE') {
        if ((this.sawPlaying || failed) && ++this.idleSamples >= 2) this.close(false);
        return;
      }
      this.idleSamples = 0;
      const pos = await this.avt('GetPositionInfo').catch(() => '');
      if (this.closed) return;
      let position = parseDlnaTime(xmlText(pos, 'RelTime'));
      const duration = parseDlnaTime(xmlText(pos, 'TrackDuration'));
      if (state === 'PLAYING') {
        this.sawPlaying = true;
        if (this.pendingSeek) {
          const to = this.pendingSeek;
          this.pendingSeek = 0;
          await this.avt('Seek', `<Unit>REL_TIME</Unit><Target>${formatDlnaTime(to)}</Target>`).then(() => { position = to; }).catch(() => this.refused());
        }
      }
      if (this.closed) return;
      this.status = {
        ...this.status,
        position: !this.pendingSeek && position != null ? position : this.status.position,
        duration: duration && duration > 0 ? duration : this.status.duration,
        playing: state === 'PLAYING' || (state === 'BUFFERING' && this.status.playing),
      };
      this.emit();
      void this.sampleVolume();
    } catch {
      this.failures += 1;
      if (this.failures >= 3) this.close(false);
    } finally {
      this.polling = false;
    }
  }

  private refused() {
    if (!this.closed) this.onRefused?.();
  }

  private queue = Promise.resolve();
  private send(action: () => Promise<string>, transport = true) {
    this.queue = this.queue.then(async () => {
      if (this.closed) return;
      await action();
      if (transport) await this.poll();
      else void this.sampleVolume();
    }).catch(() => this.refused());
  }

  play() { this.send(() => this.avt('Play', '<Speed>1</Speed>')); }
  pause() { this.send(() => this.avt('Pause')); }

  seek(seconds: number) {
    if (!Number.isFinite(seconds)) return;
    const to = Math.max(0, Math.min(seconds, this.status.duration || Infinity));
    this.pendingSeek = 0;
    this.send(() => this.avt('Seek', `<Unit>REL_TIME</Unit><Target>${formatDlnaTime(to)}</Target>`));
  }

  setVolume(level: number) {
    const control = this.tv.rcControl;
    if (!control || !Number.isFinite(level)) return;
    const v = Math.round(Math.min(1, Math.max(0, level)) * 100);
    this.volumeRevision++;
    this.send(async () => {
      const result = await this.soap(this.tv.rcService || RC, control, 'SetVolume', `<Channel>Master</Channel><DesiredVolume>${v}</DesiredVolume>`, 2000);
      this.nextVolumeAt = 0;
      return result;
    }, false);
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
