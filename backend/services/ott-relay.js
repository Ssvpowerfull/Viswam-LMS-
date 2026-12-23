import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';

const id = v => typeof v === 'string' && /^[\w:-]{1,96}$/.test(v);
const seconds = v => Number.isFinite(v) && v >= 0 && v <= 604800;
const level = v => Number.isFinite(v) && v >= 0 && v <= 1;
const send = (s, m) => {
  if (s.readyState === 1 && s.bufferedAmount < 65536) s.send(JSON.stringify(m));
};
function command(m) {
  switch (m.type) {
    case 'LOAD_MEDIA':
      if (id(m.contentId) && seconds(m.position)) return { contentId:m.contentId, position:m.position };
      break;
    case 'SEEK': if (seconds(m.position)) return {position:m.position}; break;
    case 'VOLUME': if (level(m.level) && typeof m.muted === 'boolean') return {level:m.level, muted:m.muted}; break;
    case 'MUTE': if (typeof m.muted === 'boolean') return { muted: m.muted }; break;
    case 'PLAY': case 'PAUSE': case 'STOP': case 'REFRESH_SIGNED_URL': case 'GET_STATUS': case 'DISCONNECT': return {};
  }
}

// One process only. Tickets never contain browser tokens or media URLs.
export function createRelay(active) {
  const wss = new WebSocketServer({noServer:true, maxPayload:4096});
  const tickets = new Map();
  function issue(identity) {
    const key = randomUUID();
    tickets.set(key, identity);
    setTimeout(() => tickets.delete(key), 15000).unref();
    return key;
  }
  function peers(s, role) {
    return [...wss.clients].filter(p => p.role === role && p.account === s.account && p.readyState === 1);
  }
  function publish(s) {
    const devices = peers(s,'tv').map(({deviceId,deviceName}) => ({deviceId,deviceName}));
    for (const p of peers(s,'sender')) send(p,{type:'DEVICES',devices});
  }
  wss.on('connection', s => {
    const timeout = setTimeout(() => s.terminate(), 5000);
    let last = 0, count = 0, since = Date.now();
    s.alive = true;
    s.on('pong', () => { s.alive = true; });
    s.on('error', () => s.terminate());
    s.on('close', () => {
      clearTimeout(timeout);
      if (s.role === 'tv') publish(s);
    });
    s.on('message', async (raw,binary) => {
      try {
        if (Date.now()-since > 1000) { count = 0; since = Date.now(); }
        if (binary || ++count > 30) return s.close(1008);
        const m = JSON.parse(raw.toString());
        if (!s.role) {
          const identity = tickets.get(m.ticket);
          tickets.delete(m.ticket);
          if (!identity || s.pending || !['tv','sender'].includes(m.role) || !id(m.deviceId)) return s.close(1008);
          s.pending = true;
          if (!await active(identity) || s.readyState !== 1) return s.close(1008);
          clearTimeout(timeout);
          Object.assign(s,{ identity, account:identity.account, role:m.role, deviceId:m.deviceId,
            deviceName:String(m.deviceName || 'TV').replace(/[\x00-\x1f]/g,'').slice(0,48), session:randomUUID() });
          for (const old of peers(s,s.role)) if (old !== s && old.deviceId === s.deviceId) old.close();
          publish(s);
          return;
        }
        if (!Number.isSafeInteger(m.seq) || m.seq <= last) return;
        last = m.seq;
        if (s.role === 'tv') {
          if (m.type !== 'STATE' || !seconds(m.position) || !seconds(m.duration) || !level(m.level)) return;
          for (const p of peers(s,'sender')) send(p,{type:'STATE',deviceId:s.deviceId,seq:last,
            playing:m.playing === true, muted:m.muted === true, stopped:m.stopped === true,
            position:m.position,duration:m.duration,level:m.level,error:m.error === true});
          return;
        }
        const data = command(m);
        const tv = peers(s,'tv').find(p => p.deviceId === m.deviceId);
        if (!tv || !data) return send(s,{type:'ERROR',seq:last});
        send(tv,{type:m.type,seq:last,session:s.session,...data});
        send(s,{type:'FORWARDED',seq:last});
      } catch { s.close(1008); }
    });
  });
  const timer = setInterval(async () => {
    for (const s of wss.clients) {
      if (!s.alive || (s.identity && !await active(s.identity).catch(() => false))) { s.terminate(); continue; }
      s.alive = false;
      if (s.readyState === 1) s.ping();
    }
  },15000);
  timer.unref();
  function disconnectAccount(account) {
    for (const s of wss.clients) {
      if (s.account === account || s.identity?.userId === account) s.close(4001, 'logout');
    }
  }
  function disconnectUser(userId) {
    const id = String(userId || '');
    if (!id) return;
    for (const s of wss.clients) {
      if (String(s.identity?.userId || '') === id) s.close(4001, 'logout');
    }
  }
  return {issue, disconnectAccount, disconnectUser, attach(server) {
    server.on('upgrade',(req,socket,head) => {
      const path = String(req.url || '').split('?')[0];
      if (path !== '/api/ott/relay') return;
      wss.handleUpgrade(req,socket,head,s => wss.emit('connection',s,req));
    });
    server.once('close',()=>{clearInterval(timer);wss.close();});
  }};
}
