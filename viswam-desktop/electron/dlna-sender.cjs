/**
 * DLNA / UPnP sender for smart TVs without Chromecast (Samsung, LG, Sony, …), main process only.
 * Finds TVs with SSDP, then drives the TV's own AVTransport player with the signed HTTPS MP4 link.
 * Same session interface as CastSession (start / control / close, 'status' 'volume' 'closed' events),
 * so registerCastIpc and the renderer treat both kinds of TV alike.
 */
const dgram = require('dgram');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { EventEmitter } = require('events');

const SSDP_ADDR = '239.255.255.250';
const SSDP_PORT = 1900;
const RENDERER = 'urn:schemas-upnp-org:device:MediaRenderer:1';
const AVT = 'urn:schemas-upnp-org:service:AVTransport:1';
const RC = 'urn:schemas-upnp-org:service:RenderingControl:1';
const MAX_BODY = 256 * 1024;
// "Byte seek allowed, streaming": without these on the video's own HTTP reply Samsung TVs refuse Pause/Seek.
const DLNA_FEATURES = 'DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000';

function dlnaError(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

function xmlEscape(value) {
  return String(value).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
}

function xmlUnescape(value) {
  return String(value)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Inner text of the first <tag> (any namespace prefix), unescaped; null if absent. */
function xmlText(xml, tag) {
  const m = new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, 'i').exec(String(xml || ''));
  return m ? xmlUnescape(m[1].trim()) : null;
}

function isPrivateIPv4(host) {
  const p = String(host).split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return p[0] === 10 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 169 && p[1] === 254);
}

/** LOCATION / ST / USN from an SSDP reply. */
function parseSsdpResponse(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) out[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return { location: out.location || null, st: out.st || null, usn: out.usn || null };
}

/**
 * Name and control URLs from a device description. Every URL must be plain HTTP on the TV that answered
 * the scan, so a reply on the LAN can never point the app at another host.
 */
function parseDescription(xml, location) {
  let base;
  try {
    base = new URL(xmlText(xml, 'URLBase') || location);
  } catch {
    return null;
  }
  const origin = new URL(location);
  const services = {};
  for (const block of String(xml).split(/<(?:[\w-]+:)?service>/i).slice(1)) {
    const type = xmlText(block, 'serviceType');
    const control = xmlText(block, 'controlURL');
    if (!type || !control) continue;
    try {
      const url = new URL(control, base);
      if (url.protocol === 'http:' && url.hostname === origin.hostname) services[type] = url.toString();
    } catch {
      /* bad URL: skip the service */
    }
  }
  const types = Object.keys(services);
  const avt = types.find(key => /^urn:schemas-upnp-org:service:AVTransport:[1-9]\d*$/.test(key));
  const rc = types.find(key => /^urn:schemas-upnp-org:service:RenderingControl:[1-9]\d*$/.test(key));
  if (!avt) return null;
  return {
    udn: xmlText(xml, 'UDN') || location,
    name: xmlText(xml, 'friendlyName') || origin.hostname,
    ...(avt !== AVT ? { avtService: avt } : {}),
    ...(rc && rc !== RC ? { rcService: rc } : {}),
    avtControl: services[avt],
    rcControl: rc ? services[rc] : null,
  };
}

/** Minimal HTTP request with a timeout and a body cap; resolves { status, body }. */
function httpRequest(url, { method = 'GET', headers = {}, body = null, timeoutMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers, timeout: timeoutMs }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) req.destroy(dlnaError('BAD_REPLY', 'TV reply too large'));
        else chunks.push(c);
      });
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => req.destroy(dlnaError('TIMEOUT', 'TV did not answer')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function lanIPv4Addresses() {
  return Object.values(require('os').networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
}

/**
 * Scans every adapter for DLNA media renderers for `timeoutMs`, then reads each one's description.
 * Rejects only if no adapter could open a socket.
 */
function discoverDlnaRenderers({
  timeoutMs = 3500, signal, onFound,
  addresses = lanIPv4Addresses(),
  createSocket = () => dgram.createSocket({ type: 'udp4', reuseAddr: true }),
  request = httpRequest,
} = {}) {
  return new Promise((resolve, reject) => {
    const locations = new Map();
    const devices = [];
    let finished = false; // location -> responder address
    const sockets = [];
    let lastError = null;
    const search = Buffer.from(
      `M-SEARCH * HTTP/1.1\r\nHOST: ${SSDP_ADDR}:${SSDP_PORT}\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${RENDERER}\r\n\r\n`,
    );
    for (const address of addresses.length ? addresses : [undefined]) {
      try {
        const socket = createSocket();
        socket.on('error', (error) => {
          lastError = error;
          try { socket.close(); } catch { /* already closed */ }
        });
        socket.on('message', (msg, rinfo) => {
          const reply = parseSsdpResponse(msg.toString('utf8'));
          if (!reply.location || !isPrivateIPv4(rinfo.address)) return;
          try {
            const loc = new URL(reply.location);
            if (loc.protocol === 'http:' && loc.hostname === rinfo.address) {
              const location = loc.href;
              if (finished || locations.has(location) || locations.size >= 64) return;
              locations.set(location, (async () => {
                const res = await request(location, { timeoutMs: 3000 });
                const info = res.status === 200 && parseDescription(res.body, location);
                if (!info || signal?.aborted || devices.some(d => d.udn === info.udn)) return;
                const device = { id: 'dlna:' + info.udn, kind: 'dlna', host: rinfo.address, port: Number(loc.port) || 80, ...info };
                devices.push(device);
                onFound?.(device);
              })().catch(() => {}));
            }
          } catch {
            /* bad LOCATION */
          }
        });
        socket.bind(0, address, () => {
          // Some TVs miss the first packet; ask twice.
          for (const delay of [0, 600]) {
            setTimeout(() => {
              if (finished) return;
              try { socket.send(search, SSDP_PORT, SSDP_ADDR); } catch (error) { lastError = error; }
            }, delay);
          }
        });
        sockets.push(socket);
      } catch (error) {
        lastError = error;
      }
    }
    if (sockets.length === 0) {
      reject(dlnaError('DISCOVERY_FAILED', lastError?.message || 'No network adapter'));
      return;
    }
    const finish = async () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      for (const s of sockets) {
        try { s.close(); } catch { /* already closed */ }
      }
      if (!signal?.aborted) await Promise.all(locations.values());
      if (!devices.length && lastError) reject(dlnaError('DISCOVERY_FAILED', 'Multicast unavailable'));
      else resolve(devices);
    };
    const timer = setTimeout(finish, timeoutMs);
    signal?.addEventListener('abort', finish, { once: true });
    if (signal?.aborted) void finish();
  });
}

/** "1:02:03.500" -> 3723.5; null for NOT_IMPLEMENTED or junk. */
function parseDlnaTime(value) {
  const m = /^(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(String(value || '').trim());
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

function formatDlnaTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function isHlsUrl(url) {
  return /\.m3u8(\?|$)/i.test(url) || /playlist\.m3u8/i.test(url);
}

function mimeFor(url) {
  return String(url).toLowerCase().split('?')[0].endsWith('.webm') ? 'video/webm' : 'video/mp4';
}

function didlFor({ url, title, posterUrl, features = null }) {
  return (
    '<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
    'xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="0" parentID="-1" restricted="1">' +
    `<dc:title>${xmlEscape(title || 'SkillHour')}</dc:title><upnp:class>object.item.videoItem</upnp:class>` +
    (posterUrl ? `<upnp:albumArtURI>${xmlEscape(posterUrl)}</upnp:albumArtURI>` : '') +
    `<res protocolInfo="http-get:*:${mimeFor(url)}:${features || '*'}">${xmlEscape(url)}</res></item></DIDL-Lite>`
  );
}

/** This PC's address on the route to the TV (no packet is sent). */
function localAddressFor(host) {
  return new Promise((resolve, reject) => {
    const s = dgram.createSocket('udp4');
    s.on('error', (e) => { try { s.close(); } catch { /* closed */ } reject(e); });
    s.connect(9, host, () => {
      const { address } = s.address();
      s.close();
      resolve(address);
    });
  });
}

function upstreamRequest(source, { method, range }) {
  return new Promise((resolve, reject) => {
    const req = https.request(source, { method, headers: range ? { Range: range } : {} }, resolve);
    req.on('error', reject);
    req.end();
  });
}

/**
 * Local HTTP relay for one cast: the TV fetches http://<this PC>:<port>/<secret>.mp4 and we forward
 * (with Range) to the one signed HTTPS link, adding the DLNA headers. Only the TV's IP, only GET/HEAD,
 * only that path; the target is fixed, so nothing on the LAN can make us fetch another URL.
 */
function startRelay({ source, tvHost, bindAddress, upstream = upstreamRequest }) {
  return new Promise((resolve, reject) => {
    const path = `/${crypto.randomBytes(16).toString('hex')}${mimeFor(source) === 'video/webm' ? '.webm' : '.mp4'}`;
    const server = http.createServer(async (req, res) => {
      const from = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
      if (from !== tvHost) return res.writeHead(403).end();
      if (req.url !== path) return res.writeHead(404).end();
      if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
      try {
        const up = await upstream(source, { method: req.method, range: req.headers.range });
        const headers = { 'Content-Type': mimeFor(source), 'Accept-Ranges': 'bytes', 'contentFeatures.dlna.org': DLNA_FEATURES, 'transferMode.dlna.org': 'Streaming' };
        for (const k of ['content-length', 'content-range']) if (up.headers[k]) headers[k] = up.headers[k];
        res.writeHead(up.statusCode || 502, headers);
        up.pipe(res);
        req.on('close', () => up.destroy());
      } catch {
        res.writeHead(502).end();
      }
    });
    server.on('error', reject);
    server.listen(0, bindAddress, () => {
      resolve({ url: `http://${bindAddress}:${server.address().port}${path}`, close: () => server.close() });
    });
  });
}

async function createRelayFor({ source, tvHost }) {
  return startRelay({ source, tvHost, bindAddress: await localAddressFor(tvHost) });
}

const PLAYER_STATE = { PLAYING: 'PLAYING', PAUSED_PLAYBACK: 'PAUSED', TRANSITIONING: 'BUFFERING', STOPPED: 'IDLE', NO_MEDIA_PRESENT: 'IDLE' };

class DlnaSession extends EventEmitter {
  constructor(device, { request = httpRequest, pollMs = 1500, timeoutMs = 8000, createRelay = createRelayFor } = {}) {
    super();
    this.createRelay = createRelay;
    this.relay = null;
    this.device = device;
    this.request = request;
    this.pollMs = pollMs;
    this.timeoutMs = timeoutMs;
    this.loaded = false;
    this.closed = false;
    this.sawPlaying = false;
    this.idleSamples = 0;
    this.pendingSeek = 0;
    this.failures = 0;
    this.duration = null;
    this.volume = null;
    this.volumeRevision = 0;
  }

  async soap(service, controlUrl, action, args = '') {
    const body =
      '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" ' +
      's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body>' +
      `<u:${action} xmlns:u="${service}"><InstanceID>0</InstanceID>${args}</u:${action}></s:Body></s:Envelope>`;
    let res;
    try {
      res = await this.request(controlUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPACTION: `"${service}#${action}"`, 'Content-Length': Buffer.byteLength(body) },
        body,
        timeoutMs: this.timeoutMs,
      });
    } catch (error) {
      throw dlnaError('CONNECT_FAILED', `TV unreachable (${error.code || error.message})`);
    }
    if (res.status !== 200) throw dlnaError('TV_REFUSED', `${action} refused: ${xmlText(res.body, 'errorDescription') || res.status}`);
    return res.body;
  }

  avt(action, args) {
    return this.soap(this.device.avtService || AVT, this.device.avtControl, action, args);
  }

  async start({ url, fallbackUrl, title, startTime = 0, posterUrl = null }) {
    // DLNA TVs play a plain file; HLS playlists are Chromecast-only.
    const media = [url, fallbackUrl].find((u) => u && !isHlsUrl(u));
    if (!media) throw dlnaError('LOAD_FAILED', 'This video has no MP4 link a DLNA TV can play');
    await this.avt('Stop').catch(() => null); // nothing playing is fine
    try {
      this.relay = await this.createRelay({ source: media, tvHost: this.device.host });
    } catch (error) {
      // Still plays from the CDN directly; only pause/seek may be refused by the TV.
      console.warn('[dlna] relay not started:', error.message);
    }
    const playUrl = this.relay?.url || media;
    const features = this.relay ? DLNA_FEATURES : null;
    try {
      await this.avt('SetAVTransportURI', `<CurrentURI>${xmlEscape(playUrl)}</CurrentURI><CurrentURIMetaData>${xmlEscape(didlFor({ url: playUrl, title, posterUrl, features }))}</CurrentURIMetaData>`);
      await this.avt('Play', '<Speed>1</Speed>');
    } catch (error) {
      throw error.code === 'CONNECT_FAILED' ? error : dlnaError('LOAD_FAILED', error.message);
    }
    this.loaded = true;
    this.pendingSeek = Number(startTime) > 0 ? Number(startTime) : 0;
    this.emit('status', { playerState: 'BUFFERING', idleReason: null, currentTime: null, duration: null });
    this.timer = setInterval(() => void this.poll(), this.pollMs);
  }

  async poll() {
    if (this.polling || this.closed) return;
    this.polling = true;
    try {
      const info = await this.avt('GetTransportInfo');
      const pos = await this.avt('GetPositionInfo');
      this.failures = 0;
      const tvState = xmlText(info, 'CurrentTransportState') || '';
      const playerState = PLAYER_STATE[tvState] || 'BUFFERING';
      const currentTime = parseDlnaTime(xmlText(pos, 'RelTime'));
      const duration = parseDlnaTime(xmlText(pos, 'TrackDuration'));
      if (duration > 0) this.duration = duration;
      const failed = xmlText(info, 'CurrentTransportStatus') === 'ERROR_OCCURRED';

      if (playerState === 'PLAYING') {
        this.sawPlaying = true;
        if (this.pendingSeek) {
          const to = this.pendingSeek;
          this.pendingSeek = 0;
          await this.avt('Seek', `<Unit>REL_TIME</Unit><Target>${formatDlnaTime(to)}</Target>`).catch(() => null);
        }
      }
      if (playerState !== 'IDLE') this.idleSamples = 0;
      if (playerState === 'IDLE' && (this.sawPlaying || failed)) {
        if (++this.idleSamples < 2) return;
        this.emit('status', { playerState: 'IDLE', idleReason: failed ? 'ERROR' : 'FINISHED', currentTime, duration: this.duration });
        // The TV dropped back to idle: video ended, or someone pressed stop on the remote.
        this.close('ENDED_ON_TV');
        return;
      }
      this.emit('status', { playerState, idleReason: failed ? 'ERROR' : null, currentTime, duration: this.duration });
      void this.pollVolume();
    } catch {
      this.failures += 1;
      if (this.failures >= 3) this.close('DISCONNECTED');
    } finally {
      this.polling = false;
    }
  }

  async pollVolume() {
    if (!this.device.rcControl) return;
    if (this.volumePending || this.closed) return;
    this.volumePending = true;
    const revision = this.volumeRevision;
    const read = action => this.soap(this.device.rcService || RC, this.device.rcControl, action, '<Channel>Master</Channel>').catch(() => null);
    try {
      const [body, mute] = await Promise.all([read('GetVolume'), read('GetMute')]);
      if (this.closed || revision !== this.volumeRevision) return;
      const raw = xmlText(body, 'CurrentVolume');
      if (!raw || !/^\d+$/.test(raw) || Number(raw) > 100) return;
      const level = Number(raw) / 100;
      const flag = xmlText(mute, 'CurrentMute');
      const muted = /^(0|1|true|false)$/i.test(flag) ? /^(1|true)$/i.test(flag) : undefined;
      if (this.volume?.level !== level || this.volume?.muted !== muted) {
        this.volume = { level, muted };
        this.emit('volume', { ...this.volume });
      }
    } finally {
      this.volumePending = false;
    }
  }

  async control(action, value) {
    if (action === 'stop') {
      await this.avt('Stop').catch(() => null);
      this.close('STOPPED');
      return;
    }
    if (action === 'mute') {
      if (!this.device.rcControl || typeof this.volume?.muted !== 'boolean' || typeof value !== 'boolean') throw dlnaError('NOT_SUPPORTED', 'Mute unavailable');
      this.volumeRevision++;
      await this.soap(this.device.rcService || RC, this.device.rcControl, 'SetMute', '<Channel>Master</Channel><DesiredMute>' + Number(value) + '</DesiredMute>');
      return;
    }
    if (action === 'volume') {
      const level = Number(value);
      if (!(Number.isFinite(level) && level >= 0 && level <= 1)) throw dlnaError('BAD_REQUEST', 'Volume is a level from 0 to 1');
      if (!this.device.rcControl) throw dlnaError('NOT_SUPPORTED', 'This TV has no volume control over DLNA');
      this.volumeRevision++;
      await this.soap(this.device.rcService || RC, this.device.rcControl, 'SetVolume', `<Channel>Master</Channel><DesiredVolume>${Math.round(level * 100)}</DesiredVolume>`);
      return;
    }
    if (!['play', 'pause', 'seek'].includes(action)) throw dlnaError('BAD_REQUEST', `Unknown cast action ${action}`);
    const seconds = Number(value);
    if (action === 'seek' && !(Number.isFinite(seconds) && seconds >= 0)) throw dlnaError('BAD_REQUEST', 'Seek needs a time in seconds');
    if (!this.loaded || this.closed) throw dlnaError('NOT_PLAYING', 'Nothing is playing on the TV');
    if (action === 'play') await this.avt('Play', '<Speed>1</Speed>');
    else if (action === 'pause') await this.avt('Pause');
    else await this.avt('Seek', `<Unit>REL_TIME</Unit><Target>${formatDlnaTime(seconds)}</Target>`);
  }

  close(reason = 'STOPPED', error = null) {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    try { this.relay?.close(); } catch { /* already closed */ }
    this.emit('closed', { reason, message: error?.message || null });
  }
}

module.exports = {
  RENDERER,
  AVT,
  xmlEscape,
  xmlText,
  isPrivateIPv4,
  parseSsdpResponse,
  parseDescription,
  discoverDlnaRenderers,
  parseDlnaTime,
  formatDlnaTime,
  didlFor,
  startRelay,
  DlnaSession,
};
