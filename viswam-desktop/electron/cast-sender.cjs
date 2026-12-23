/**
 * S-03: Google Cast sender for the Windows app (main process only).
 * Finds Cast TVs with mDNS, starts Google's Default Media Receiver and loads the signed stream URL.
 * The renderer only ever passes a device id from our own scan list — never a host or port.
 */
const tls = require('tls');
const os = require('os');
const { EventEmitter } = require('events');
const { NS, encodeMessage, frame, createFrameParser } = require('./cast-protocol.cjs');
const { DlnaSession } = require('./dlna-sender.cjs');

const SERVICE = '_googlecast._tcp.local';
const DEFAULT_MEDIA_RECEIVER = 'CC1AD845';
const SENDER_ID = 'sender-0';
const RECEIVER_ID = 'receiver-0';

function castError(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

function parseTxt(data) {
  const out = {};
  for (const entry of Array.isArray(data) ? data : [data]) {
    const text = Buffer.isBuffer(entry) ? entry.toString('utf8') : String(entry || '');
    const eq = text.indexOf('=');
    if (eq > 0) out[text.slice(0, eq).toLowerCase()] = text.slice(eq + 1);
  }
  return out;
}

function createDiscoveryState() {
  return { instances: new Set(), srv: new Map(), txt: new Map(), addr: new Map() };
}

function collectCastRecords(state, records) {
  for (const r of records || []) {
    const name = String(r.name || '').toLowerCase();
    if (r.type === 'PTR' && name === SERVICE) state.instances.add(String(r.data).toLowerCase());
    else if (r.type === 'SRV' && r.data) state.srv.set(name, { port: Number(r.data.port), target: String(r.data.target).toLowerCase() });
    else if (r.type === 'TXT') state.txt.set(name, parseTxt(r.data));
    else if (r.type === 'A') state.addr.set(name, String(r.data));
  }
}

/** Devices with a usable host and port; `fn` is the TV's own friendly name. */
function castDevicesFrom(state) {
  const devices = [];
  for (const instance of state.instances) {
    const srv = state.srv.get(instance);
    const host = srv && state.addr.get(srv.target);
    if (!srv || !host || !srv.port) continue;
    const txt = state.txt.get(instance) || {};
    devices.push({
      id: txt.id || instance,
      name: txt.fn || instance.replace(/\._googlecast\._tcp\.local$/, ''),
      host,
      port: srv.port,
    });
  }
  return devices;
}

/** Non-internal IPv4 addresses. Windows PCs with WSL/Hyper-V/VPN adapters otherwise may query the wrong one. */
function lanIPv4Addresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
}

/**
 * Scans the LAN for Cast TVs for `timeoutMs`, on every network adapter at once.
 * Rejects only if no adapter could open an mDNS socket.
 */
function discoverCastDevices({
  timeoutMs = 5000, signal, onFound,
  addresses = lanIPv4Addresses(),
  createMdns = (address) => require('multicast-dns')(address ? { interface: address } : undefined),
} = {}) {
  return new Promise((resolve, reject) => {
    const sockets = [];
    let lastError = null;
    for (const address of addresses.length ? addresses : [undefined]) {
      try {
        sockets.push(createMdns(address));
      } catch (error) {
        lastError = error;
      }
    }
    if (sockets.length === 0) {
      reject(castError('DISCOVERY_FAILED', lastError?.message || 'No network adapter'));
      return;
    }
    const state = createDiscoveryState();
    const asked = new Set();
    const live = new Set(sockets);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      for (const mdns of sockets) {
        try { mdns.destroy(); } catch { /* socket already closed */ }
      }
      if (live.size === 0 && state.instances.size === 0) reject(castError('DISCOVERY_FAILED', lastError?.message));
      else resolve(castDevicesFrom(state));
    };
    const ask = (name, type) => {
      const key = `${type}:${name}`;
      if (asked.has(key)) return;
      asked.add(key);
      for (const mdns of live) mdns.query({ questions: [{ name, type }] });
    };
    const onResponse = (packet) => {
      collectCastRecords(state, [...(packet.answers || []), ...(packet.additionals || [])]);
      if (onFound && !finished) castDevicesFrom(state).forEach(onFound);
      // Some TVs answer the PTR only; ask for the missing SRV/TXT/A records.
      for (const instance of state.instances) {
        const srv = state.srv.get(instance);
        if (!srv) { ask(instance, 'SRV'); ask(instance, 'TXT'); }
        else if (!state.addr.has(srv.target)) ask(srv.target, 'A');
      }
    };
    for (const mdns of sockets) {
      mdns.on('response', onResponse);
      mdns.on('error', (error) => {
        // One bad adapter (e.g. a disconnected VPN) must not stop the scan on the others.
        lastError = error;
        live.delete(mdns);
        if (live.size === 0) finish();
      });
    }
    const timer = setTimeout(finish, timeoutMs);
    signal?.addEventListener('abort', finish, { once: true });
    if (signal?.aborted) finish();
    else ask(SERVICE, 'PTR');
  });
}

function isHlsUrl(url) {
  return /\.m3u8(\?|$)/i.test(url) || /playlist\.m3u8/i.test(url);
}

function contentTypeFor(url) {
  const path = String(url).toLowerCase().split('?')[0];
  if (isHlsUrl(url)) return 'application/x-mpegURL';
  if (path.endsWith('.mpd')) return 'application/dash+xml';
  if (path.endsWith('.webm')) return 'video/webm';
  return 'video/mp4';
}

class CastSession extends EventEmitter {
  constructor({
    host, port, connect = tls.connect, connectEvent = 'secureConnect',
    timeoutMs = 10000, loadTimeoutMs = 30000, heartbeatMs = 5000,
  }) {
    super();
    // The TV answers LOAD only once the media has loaded, so it gets a longer wait (HLS on school Wi‑Fi).
    Object.assign(this, { host, port, connect, connectEvent, timeoutMs, loadTimeoutMs, heartbeatMs });
    this.loaded = false;
    this.nextRequestId = 0;
    this.pending = new Map();
    this.transportId = null;
    this.appSessionId = null;
    this.mediaSessionId = null;
    this.duration = 0;
    this.volume = null;
    this.closed = false;
  }

  open() {
    return new Promise((resolve, reject) => {
      // Cast TVs present self-signed certificates, so CA checks cannot apply (same as every Cast sender).
      const socket = this.connect({ host: this.host, port: this.port, rejectUnauthorized: false });
      this.socket = socket;
      const parse = createFrameParser((msg) => this.onMessage(msg));
      const timer = setTimeout(() => {
        socket.destroy();
        reject(castError('CONNECT_FAILED', 'Timed out connecting to the TV'));
      }, this.timeoutMs);
      socket.once(this.connectEvent, () => {
        clearTimeout(timer);
        resolve();
      });
      socket.on('data', (chunk) => {
        try {
          parse(chunk);
        } catch (error) {
          this.close('PROTOCOL_ERROR', error);
        }
      });
      // reject() is a no-op once connected, so these only fail open() when the TV is unreachable.
      socket.on('error', (error) => {
        clearTimeout(timer);
        reject(castError('CONNECT_FAILED', error.message));
        this.close('DISCONNECTED', error);
      });
      socket.on('close', () => {
        clearTimeout(timer);
        reject(castError('CONNECT_FAILED', 'The TV closed the connection'));
        this.close('DISCONNECTED');
      });
    });
  }

  send(destinationId, namespace, data) {
    if (this.closed || !this.socket) return;
    this.socket.write(frame(encodeMessage({ sourceId: SENDER_ID, destinationId, namespace, data })));
  }

  request(destinationId, namespace, data, timeoutMs = this.timeoutMs) {
    const requestId = ++this.nextRequestId;
    return new Promise((resolve, reject) => {
      if (this.closed) {
        reject(castError('DISCONNECTED', 'Cast connection closed'));
        return;
      }
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(castError('TIMEOUT', `No reply to ${data.type}`));
      }, timeoutMs);
      this.pending.set(requestId, { resolve, reject, timer });
      this.send(destinationId, namespace, { ...data, requestId });
    });
  }

  onMessage(msg) {
    const data = msg.data || {};
    if (msg.namespace === NS.heartbeat && data.type === 'PING') {
      this.send(msg.sourceId, NS.heartbeat, { type: 'PONG' });
      return;
    }
    if (data.requestId && this.pending.has(data.requestId)) {
      const entry = this.pending.get(data.requestId);
      this.pending.delete(data.requestId);
      clearTimeout(entry.timer);
      entry.resolve(data);
    }
    if (msg.namespace === NS.receiver && data.type === 'RECEIVER_STATUS' && data.status?.volume) {
      // TV volume (device level), also when changed with the TV remote.
      const level = Number(data.status.volume.level);
      const muted = !!data.status.volume.muted;
      if (Number.isFinite(level) && (this.volume?.level !== level || this.volume?.muted !== muted)) {
        this.volume = { level, muted };
        this.emit('volume', { ...this.volume });
      }
    }
    if (msg.namespace === NS.media && data.type === 'MEDIA_STATUS') {
      const status = Array.isArray(data.status) ? data.status[0] : null;
      // A rejected first URL also broadcasts IDLE/ERROR; report statuses only once a URL has loaded.
      if (!status || !this.loaded) return;
      if (status.mediaSessionId) this.mediaSessionId = status.mediaSessionId;
      // The TV sends media.duration only on some updates; keep the last one.
      const duration = Number(status.media?.duration);
      if (Number.isFinite(duration) && duration > 0) this.duration = duration;
      const currentTime = Number(status.currentTime);
      this.emit('status', {
        playerState: String(status.playerState || ''),
        idleReason: status.idleReason ? String(status.idleReason) : null,
        currentTime: Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : null,
        duration: this.duration || null,
      });
    } else if (msg.namespace === NS.connection && data.type === 'CLOSE' && msg.sourceId === this.transportId) {
      this.close('ENDED_ON_TV');
    } else if (msg.namespace === NS.receiver && data.type === 'RECEIVER_STATUS' && !data.requestId && this.transportId) {
      const apps = data.status?.applications || [];
      if (!apps.some((a) => a.transportId === this.transportId)) this.close('ENDED_ON_TV');
    }
  }

  async start({ url, fallbackUrl, title, startTime = 0, posterUrl = null }) {
    await this.open();
    this.send(RECEIVER_ID, NS.connection, { type: 'CONNECT' });
    this.heartbeat = setInterval(() => {
      this.send(RECEIVER_ID, NS.heartbeat, { type: 'PING' });
      // TVs report status only on changes; ask now and then so the app's clock stays on the TV's.
      if (this.loaded && this.transportId && this.mediaSessionId) {
        this.send(this.transportId, NS.media, { type: 'GET_STATUS', mediaSessionId: this.mediaSessionId, requestId: ++this.nextRequestId });
      }
    }, this.heartbeatMs);
    const from = Number.isFinite(Number(startTime)) && Number(startTime) > 0 ? Number(startTime) : 0;

    const launch = await this.request(RECEIVER_ID, NS.receiver, { type: 'LAUNCH', appId: DEFAULT_MEDIA_RECEIVER });
    const app = (launch.status?.applications || []).find((a) => a.appId === DEFAULT_MEDIA_RECEIVER);
    if (launch.type !== 'RECEIVER_STATUS' || !app?.transportId) {
      throw castError('LAUNCH_FAILED', `TV refused the media receiver (${launch.type || 'no reply'})`);
    }
    this.transportId = app.transportId;
    this.appSessionId = app.sessionId;
    this.send(this.transportId, NS.connection, { type: 'CONNECT' });

    // Same order as mobile: each URL as BUFFERED, then LIVE for HLS; the fallback only if the first fails.
    const attempts = [];
    for (const candidate of [url, fallbackUrl]) {
      if (!candidate || attempts.some((a) => a.url === candidate)) continue;
      attempts.push({ url: candidate, streamType: 'BUFFERED' });
      if (isHlsUrl(candidate)) attempts.push({ url: candidate, streamType: 'LIVE' });
    }
    let last = 'no reply';
    for (const attempt of attempts) {
      const reply = await this.request(this.transportId, NS.media, {
        type: 'LOAD',
        autoplay: true,
        currentTime: from,
        media: {
          contentId: attempt.url,
          contentType: contentTypeFor(attempt.url),
          streamType: attempt.streamType,
          metadata: {
            metadataType: 0,
            title: String(title || ''),
            ...(posterUrl ? { images: [{ url: posterUrl }] } : {}),
          },
        },
      }, this.loadTimeoutMs).catch((error) => ({ type: error.code }));
      const status = Array.isArray(reply.status) ? reply.status[0] : null;
      if (reply.type === 'MEDIA_STATUS' && status?.mediaSessionId) {
        this.mediaSessionId = status.mediaSessionId;
        this.loaded = true;
        return;
      }
      last = reply.type || 'no reply';
    }
    throw castError('LOAD_FAILED', `TV could not load the video (${last})`);
  }

  async control(action, value) {
    if (action === 'stop') {
      if (this.appSessionId) {
        await this.request(RECEIVER_ID, NS.receiver, { type: 'STOP', sessionId: this.appSessionId }).catch(() => null);
      }
      this.close('STOPPED');
      return;
    }
    if (action === 'mute' && typeof value === 'boolean') {
      await this.request(RECEIVER_ID, NS.receiver, { type: 'SET_VOLUME', volume: { muted: value } });
      return;
    }
    if (action === 'volume') {
      const level = Number(value);
      if (!(Number.isFinite(level) && level >= 0 && level <= 1)) throw castError('BAD_REQUEST', 'Volume is a level from 0 to 1');
      await this.request(RECEIVER_ID, NS.receiver, { type: 'SET_VOLUME', volume: { level } });
      return;
    }
    const type = { play: 'PLAY', pause: 'PAUSE', seek: 'SEEK' }[action] || null;
    if (!type) throw castError('BAD_REQUEST', `Unknown cast action ${action}`);
    const seconds = Number(value);
    if (type === 'SEEK' && !(Number.isFinite(seconds) && seconds >= 0)) throw castError('BAD_REQUEST', 'Seek needs a time in seconds');
    if (!this.transportId || !this.mediaSessionId) throw castError('NOT_PLAYING', 'Nothing is playing on the TV');
    await this.request(this.transportId, NS.media, {
      type,
      mediaSessionId: this.mediaSessionId,
      ...(type === 'SEEK' ? { currentTime: seconds } : {}),
    });
  }

  close(reason = 'STOPPED', error = null) {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.heartbeat);
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(castError('DISCONNECTED', 'Cast connection closed'));
    }
    this.pending.clear();
    try { this.socket?.destroy(); } catch { /* already gone */ }
    this.emit('closed', { reason, message: error?.message || null });
  }
}

function isHttpsUrl(value) {
  try {
    return new URL(String(value)).protocol === 'https:';
  } catch {
    return false;
  }
}

function isPrivateLanHttpUrl(value) {
  try {
    const url = new URL(String(value));
    if (url.protocol !== 'http:' || url.username || url.password) return false;
    const host = url.hostname;
    return host.startsWith('192.168.') || host.startsWith('10.') || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
  } catch {
    return false;
  }
}

function isCastMediaUrl(value) {
  return isHttpsUrl(value) || isPrivateLanHttpUrl(value);
}

/** True if a Cast TV accepts a TLS connection on host:port within `timeoutMs`. */
function canReachCastDevice({ host, port }, { timeoutMs = 2500, connect = tls.connect } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok, socket) => {
      if (done) return;
      done = true;
      try { socket?.destroy(); } catch { /* already gone */ }
      resolve(ok);
    };
    let socket;
    try {
      // Self-signed TV certificate, as for every Cast sender.
      socket = connect({ host, port, rejectUnauthorized: false, timeout: timeoutMs }, () => finish(true, socket));
    } catch {
      finish(false);
      return;
    }
    socket.on('timeout', () => finish(false, socket));
    socket.on('error', () => finish(false, socket));
  });
}

/**
 * Phone hotspots and some routers drop mDNS now and then, so a TV found once can vanish from the next scan
 * while still reachable. Remember found TVs and, when a scan finds none, try the remembered ones directly.
 */
function createRememberingDiscovery({ discover, file, fs = require('fs'), reach = canReachCastDevice }) {
  const load = () => {
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(list) ? list.filter((d) => d && d.id && d.host && d.port) : [];
    } catch {
      return [];
    }
  };
  const save = (list) => {
    try {
      fs.writeFileSync(file, JSON.stringify(list.slice(0, 10)));
    } catch (error) {
      console.warn('[cast] could not remember TVs:', error.message);
    }
  };
  // One TV per address: a TV whose id changed (or an old entry) must not show up twice.
  const where = (d) => `${d.host}:${d.port}`;
  const uniqueByAddress = (list) => list.filter((d, i) => list.findIndex((o) => where(o) === where(d)) === i);
  return async (options) => {
    const found = await discover(options);
    if (options?.signal?.aborted) return [];
    if (found.length) {
      save(uniqueByAddress([...found.map(({ id, name, host, port }) => ({ id, name, host, port })), ...load()]));
      return found;
    }
    const known = uniqueByAddress(load());
    const ok = await Promise.all(known.map((d) => reach(d)));
    return known.filter((_, i) => ok[i]);
  };
}

/**
 * Chromecast and DLNA scans side by side. One failing scan must not hide the other's TVs;
 * a TV that speaks both is listed once, as Chromecast (richer controls).
 */
function combineTvDiscovery(cast, dlna) {
  return async (options) => {
    const [c, d] = await Promise.allSettled([cast(options), dlna(options)]);
    if (c.status === 'rejected' && d.status === 'rejected') throw c.reason;
    const castTvs = c.status === 'fulfilled' ? c.value : [];
    const castHosts = new Set(castTvs.map((t) => t.host));
    const dlnaTvs = d.status === 'fulfilled' ? d.value.filter((t) => !castHosts.has(t.host)) : [];
    return [...castTvs, ...dlnaTvs];
  };
}

/** IPC surface used by preload.cjs. One TV session at a time. */
function registerCastIpc({
  ipcMain, trusted,
  discover = discoverCastDevices,
  createSession = (device) => (device.kind === 'dlna' ? new DlnaSession(device) : new CastSession(device)),
}) {
  const devices = new Map();
  let active = null;

  const stopActive = async () => {
    const session = active;
    active = null;
    if (session) await session.control('stop').catch(() => session.close('STOPPED'));
  };

  let scan;
  const cancel = () => { scan?.abort(); scan = null; };
  const handle = (name, fn) => ipcMain.handle('viswam-cast:' + name, (event, ...args) =>
    trusted(event) ? fn(event, ...args) : { ok: false, code: 'FORBIDDEN' });
  handle('cancel', () => { cancel(); return { ok: true }; });
  handle('discover', async (event) => {
    cancel();
    devices.clear();
    const current = scan = new AbortController();
    try {
      const found = await discover({ signal: current.signal, onFound(device) {
        if (current.signal.aborted || !trusted(event)) return;
        const old = [...devices.values()].find(d => d.host === device.host);
        if (old && (!old.kind || device.kind === 'dlna')) return;
        devices.set(device.id, device);
        event.sender.send('viswam-cast:found', { id: device.id, name: device.name, replaces: old?.id });
      } });
      if (current.signal.aborted) return { ok: false, code: 'CANCELLED' };
      devices.clear();
      for (const d of found) devices.set(d.id, d);
      return { ok: true, devices: found.map(({ id, name }) => ({ id, name })) };
    } catch (error) {
      console.warn('[cast] discovery failed:', error.message);
      return { ok: false, code: 'DISCOVERY_FAILED' };
    }
  });

  handle('start', async (event, deviceId, media) => {
    const device = devices.get(String(deviceId || ''));
    const url = media?.url;
    const fallbackUrl = media?.fallbackUrl || null;
    // The TV fetches the picture itself; an odd one is dropped rather than failing the cast.
    const posterUrl = isHttpsUrl(media?.posterUrl) ? String(media.posterUrl) : null;
    if (!device) return { ok: false, code: 'UNKNOWN_DEVICE' };
    if (!isCastMediaUrl(url) || (fallbackUrl && !isCastMediaUrl(fallbackUrl))) return { ok: false, code: 'BAD_MEDIA_URL' };

    cancel();
    await stopActive();
    const session = createSession(device);
    active = session;
    const sender = event.sender;
    const notify = (payload) => {
      if (!sender.isDestroyed()) sender.send('viswam-cast:status', payload);
    };
    session.on('status', (s) => {
      if (active === session) notify({ state: 'status', ...s });
    });
    session.on('volume', (v) => {
      if (active === session) notify({ state: 'volume', ...v });
    });
    session.on('closed', ({ reason }) => {
      // A session we replaced or stopped ourselves must not report "closed" over the new one.
      if (active !== session) return;
      active = null;
      notify({ state: 'closed', reason });
    });
    try {
      await session.start({
        url,
        fallbackUrl,
        title: String(media?.title || '').slice(0, 200),
        startTime: Math.max(0, Number(media?.startTime) || 0),
        posterUrl,
      });
      return { ok: true, deviceName: device.name };
    } catch (error) {
      console.warn('[cast] start failed:', error.code, error.message);
      if (active === session) active = null;
      session.close('FAILED', error);
      return { ok: false, code: error.code === 'CONNECT_FAILED' ? 'CONNECT_FAILED' : 'LOAD_FAILED' };
    }
  });

  handle('control', async (_event, action, value) => {
    if (!active) return { ok: false, code: 'NOT_CASTING' };
    if (!['play','pause','stop','volume','seek','mute'].includes(action)) return { ok: false, code: 'BAD_REQUEST' };
    try {
      if (action === 'stop') await stopActive();
      else await active.control(action, value);
      return { ok: true };
    } catch (error) {
      return { ok: false, code: error.code || 'CONTROL_FAILED' };
    }
  });

  return { stopAll: () => { cancel(); return stopActive(); } };
}

module.exports = {
  SERVICE,
  lanIPv4Addresses,
  DEFAULT_MEDIA_RECEIVER,
  parseTxt,
  createDiscoveryState,
  collectCastRecords,
  castDevicesFrom,
  discoverCastDevices,
  contentTypeFor,
  CastSession,
  canReachCastDevice,
  createRememberingDiscovery,
  combineTvDiscovery,
  registerCastIpc,
};
