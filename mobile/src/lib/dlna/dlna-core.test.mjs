import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AVT, didlFor, formatDlnaTime, isPrivateIPv4, mapTransportState, parseDescription, parseDlnaTime,
  parseLanHttpUrl, pickDlnaMediaUrl, resolveControlUrl, soapEnvelope, xmlText,
} from './dlna-core.ts';

const samsung = `<?xml version="1.0"?><root xmlns="urn:schemas-upnp-org:device-1-0"><device>
<friendlyName>[TV] Samsung 7 Series (55)</friendlyName><UDN>uuid:abc</UDN><serviceList>
<service><serviceType>${AVT}</serviceType><controlURL>/upnp/control/AVTransport1</controlURL></service>
<service><serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType><controlURL>upnp/control/RenderingControl1</controlURL></service>
</serviceList></device></root>`;

test('reads a Samsung description: name and control URLs on the TV itself', () => {
  const tv = parseDescription(samsung, 'http://192.168.0.126:9197/dmr', '192.168.0.126');
  assert.deepEqual(tv, {
    id: 'dlna:uuid:abc', host: '192.168.0.126', name: '[TV] Samsung 7 Series (55)',
    avtControl: 'http://192.168.0.126:9197/upnp/control/AVTransport1',
    rcControl: 'http://192.168.0.126:9197/upnp/control/RenderingControl1',
  });
});

test('a reply cannot point the phone at another host or the internet', () => {
  const evil = samsung.replace('/upnp/control/AVTransport1', 'http://10.0.0.9/x');
  assert.equal(parseDescription(evil, 'http://192.168.0.126:9197/dmr', '192.168.0.126'), null);
  assert.equal(parseDescription(samsung, 'http://192.168.0.126:9197/dmr', '192.168.0.50'), null);
  assert.equal(parseDescription(samsung, 'http://8.8.8.8/dmr', '8.8.8.8'), null);
  assert.equal(resolveControlUrl('https://192.168.0.126/x', 'http://192.168.0.126/dmr'), null);
  assert.equal(parseLanHttpUrl('http://tv.local/x'), null);
});

test('private addresses only', () => {
  for (const ip of ['10.1.2.3', '172.16.0.1', '192.168.0.126', '169.254.1.1']) assert.ok(isPrivateIPv4(ip), ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '192.169.0.1', '1.2.3', '256.1.1.1']) assert.ok(!isPrivateIPv4(ip), ip);
});

test('time strings both ways', () => {
  assert.equal(parseDlnaTime('1:02:03.500'), 3723.5);
  assert.equal(parseDlnaTime('NOT_IMPLEMENTED'), null);
  assert.equal(formatDlnaTime(3723.9), '1:02:03');
  assert.equal(formatDlnaTime(-5), '0:00:00');
});

test('only HTTPS MP4 links go to the TV, never HLS', () => {
  assert.equal(pickDlnaMediaUrl(['https://vz.b-cdn.net/x/playlist.m3u8', 'https://cdn/x/play_720p.mp4?token=1']), 'https://cdn/x/play_720p.mp4?token=1');
  assert.equal(pickDlnaMediaUrl(['http://192.168.0.5:8080/a.mp4', 'https://x/a.m3u8']), null);
});

test('titles and links are escaped in the TV metadata', () => {
  const didl = didlFor({ url: 'http://192.168.0.5:1/a.mp4?x=1&y=2', title: 'A <b> & "c"' });
  assert.match(didl, /A &lt;b&gt; &amp; &quot;c&quot;/);
  assert.match(didl, /a\.mp4\?x=1&amp;y=2/);
  assert.match(soapEnvelope(AVT, 'Play', '<Speed>1</Speed>'), /<u:Play xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0<\/InstanceID><Speed>1<\/Speed><\/u:Play>/);
  assert.equal(xmlText('<s:Envelope><CurrentTransportState>PAUSED_PLAYBACK</CurrentTransportState></s:Envelope>', 'CurrentTransportState'), 'PAUSED_PLAYBACK');
  assert.equal(mapTransportState('PAUSED_PLAYBACK'), 'PAUSED');
  assert.equal(mapTransportState('STOPPED'), 'IDLE');
});

test('preserves advertised AVTransport version for SOAP', () => {
  const v2 = AVT.slice(0, -1) + '2';
  const tv = parseDescription(samsung.replace(AVT, v2), 'http://192.168.0.126:9197/dmr', '192.168.0.126');
  assert.equal(tv.avtService, v2);
});
