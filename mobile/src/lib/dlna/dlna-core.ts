/**
 * DLNA / UPnP helpers for smart TVs without Chromecast (Samsung, LG, …). Pure functions, ported from
 * viswam-desktop/electron/dlna-sender.cjs so the phone and the Windows app speak to TVs the same way.
 */

export const AVT = 'urn:schemas-upnp-org:service:AVTransport:1';
export const RC = 'urn:schemas-upnp-org:service:RenderingControl:1';
// "Byte seek allowed, streaming": Samsung refuses Pause/Seek without it (sent by the relay too).
export const DLNA_FEATURES = 'DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000';

export type DlnaTv = {
  id: string;
  host: string;
  name: string;
  avtService?: string;
  rcService?: string;
  avtControl: string;
  rcControl: string | null;
};

export function xmlEscape(value: unknown): string {
  return String(value).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c] as string);
}

function xmlUnescape(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Inner text of the first <tag> (any namespace prefix), unescaped; null if absent. */
export function xmlText(xml: string | null | undefined, tag: string): string | null {
  const m = new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, 'i').exec(String(xml || ''));
  return m ? xmlUnescape(m[1].trim()) : null;
}

export function isPrivateIPv4(host: string): boolean {
  const p = String(host).split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return p[0] === 10 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 169 && p[1] === 254);
}

type HttpUrl = { host: string; port: number; path: string };

/** http://<IPv4>[:port]/path only (TVs on the LAN); null for anything else. */
export function parseLanHttpUrl(url: string): HttpUrl | null {
  const m = /^http:\/\/(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?(\/[^\s#]*)?$/i.exec(String(url || '').trim());
  if (!m) return null;
  return { host: m[1], port: Number(m[2] || 80), path: m[3] || '/' };
}

/** controlURL from a description, resolved against the description's base (absolute, /path, or relative). */
export function resolveControlUrl(control: string, base: string): string | null {
  const value = control.trim();
  if (/^https?:\/\//i.test(value)) return parseLanHttpUrl(value) ? value : null;
  const b = parseLanHttpUrl(base);
  if (!b) return null;
  const origin = `http://${b.host}:${b.port}`;
  if (value.startsWith('/')) return origin + value;
  const dir = b.path.replace(/[^/]*$/, '');
  return origin + dir + value;
}

/**
 * Name and control URLs from a device description. Every URL must be plain HTTP on the TV that answered
 * the scan, so a reply on the LAN can never point the app at another host.
 */
export function parseDescription(xml: string, location: string, responder: string): DlnaTv | null {
  const loc = parseLanHttpUrl(location);
  if (!loc || loc.host !== responder || !isPrivateIPv4(responder)) return null;
  const urlBase = xmlText(xml, 'URLBase');
  const base = urlBase && parseLanHttpUrl(urlBase)?.host === loc.host ? urlBase : location;
  const services: Record<string, string> = {};
  for (const block of String(xml).split(/<(?:[\w-]+:)?service>/i).slice(1)) {
    const type = xmlText(block, 'serviceType');
    const control = xmlText(block, 'controlURL');
    if (!type || !control) continue;
    const url = resolveControlUrl(control, base);
    if (url && parseLanHttpUrl(url)?.host === loc.host) services[type] = url;
  }
  const types = Object.keys(services);
  const avt = types.find(key => /^urn:schemas-upnp-org:service:AVTransport:[1-9]\d*$/.test(key));
  const rc = types.find(key => /^urn:schemas-upnp-org:service:RenderingControl:[1-9]\d*$/.test(key));
  if (!avt) return null;
  const udn = xmlText(xml, 'UDN') || location;
  return {
    id: `dlna:${udn}`,
    host: loc.host,
    name: xmlText(xml, 'friendlyName') || loc.host,
    ...(avt !== AVT ? { avtService: avt } : {}),
    ...(rc && rc !== RC ? { rcService: rc } : {}),
    avtControl: services[avt],
    rcControl: rc ? services[rc] : null,
  };
}

/** "1:02:03.500" -> 3723.5; null for NOT_IMPLEMENTED or junk. */
export function parseDlnaTime(value: string | null | undefined): number | null {
  const m = /^(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(String(value || '').trim());
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

export function formatDlnaTime(seconds: number): string {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function isHlsUrl(url: string): boolean {
  return /\.m3u8(\?|$)/i.test(url) || /playlist\.m3u8/i.test(url);
}

/** First HTTPS non-HLS link: DLNA TVs play a plain file, HLS playlists are Chromecast-only. */
export function pickDlnaMediaUrl(urls: (string | null | undefined)[]): string | null {
  return urls.find((u): u is string => Boolean(u) && /^https:\/\//i.test(String(u)) && !isHlsUrl(String(u))) || null;
}

function mimeFor(url: string): string {
  return String(url).toLowerCase().split('?')[0].endsWith('.webm') ? 'video/webm' : 'video/mp4';
}

export function didlFor({ url, title, posterUrl, features = null }: { url: string; title?: string; posterUrl?: string | null; features?: string | null }): string {
  return (
    '<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
    'xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="0" parentID="-1" restricted="1">' +
    `<dc:title>${xmlEscape(title || 'SkillHour')}</dc:title><upnp:class>object.item.videoItem</upnp:class>` +
    (posterUrl ? `<upnp:albumArtURI>${xmlEscape(posterUrl)}</upnp:albumArtURI>` : '') +
    `<res protocolInfo="http-get:*:${mimeFor(url)}:${features || '*'}">${xmlEscape(url)}</res></item></DIDL-Lite>`
  );
}

export function soapEnvelope(service: string, action: string, args = ''): string {
  return (
    '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" ' +
    's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body>' +
    `<u:${action} xmlns:u="${service}"><InstanceID>0</InstanceID>${args}</u:${action}></s:Body></s:Envelope>`
  );
}

export type DlnaPlayerState = 'PLAYING' | 'PAUSED' | 'BUFFERING' | 'IDLE';

export function mapTransportState(value: string | null): DlnaPlayerState {
  switch (value) {
    case 'PLAYING':
      return 'PLAYING';
    case 'PAUSED_PLAYBACK':
      return 'PAUSED';
    case 'STOPPED':
    case 'NO_MEDIA_PRESENT':
      return 'IDLE';
    default:
      return 'BUFFERING';
  }
}
