const ts = require('typescript');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
function load(name, mocks = {}) {
  const text = fs.readFileSync(path.join(__dirname,'../src/lib/', name+'.ts'),'utf8');
  const {outputText} = ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  const exports = {};
  new Function('exports','require',outputText)(exports, key => {
    assert(Object.hasOwn(mocks,key),key);
    return mocks[key];
  });
  return exports;
}
test('expiry margin permits a valid fallback but refuses expired credentials',()=>{
  const {signedLinkExpiresSoon: stale} = load('ott-link-expiry');
  const url = 'https://cdn.example/x?expires=1800000000&sig=x';
  assert(stale(url,1799999999000));
  assert(!stale(url,1799999999000,0));
  assert(stale(url,1800000000000,0));
});
test('SSDP responder binding, Samsung SOAP state, volume and refusal',async t=>{
  const core = load('dlna/dlna-core');
  const calls=[];
  const from='192.168.0.12';
  const mock={
    discover: async()=>[from,'192.168.0.13'].map(host=>({from,location:'http://'+host+'/desc'})),
    startRelay:async()=>null,stopRelay(){},
    request:async(url,method,headers,body)=>{
      assert.equal(new URL(url).hostname,from);
      if(method==='GET') return {status:200,body:'<root><friendlyName>Samsung</friendlyName><service><serviceType>'+core.AVT+'</serviceType><controlURL>/avt</controlURL></service><service><serviceType>'+core.RC+'</serviceType><controlURL>/rc</controlURL></service></root>'};
      const action=headers.SOAPACTION.split('#')[1].slice(0,-1);
      calls.push({action,body});
      return {status:action==='Pause'?500:200,body:{
        GetTransportInfo:'<CurrentTransportState>PLAYING</CurrentTransportState>',
        GetPositionInfo:'<RelTime>00:00:14</RelTime><TrackDuration>00:01:20</TrackDuration>',
        GetVolume:'<CurrentVolume>37</CurrentVolume>'
      }[action]||''};
    }
  };
  const {discoverDlnaTvs,DlnaSession}=load('dlna/dlna-session',{
    'react-native':{Platform:{OS:'android'}}, '@/modules/skillhour-dlna':{__esModule:true,default:mock}, '@/src/lib/dlna/dlna-core':core
  });
  const tvs=await discoverDlnaTvs();
  assert.equal(tvs.length,1);
  let status,errors=0;
  const s=new DlnaSession(tvs[0],v=>status=v,()=>errors++);
  t.after(()=>s.close(false));
  await s.start({url:'https://cdn.example/v.mp4?a=1&b=2',title:'A & B'});
  assert.match(calls.find(c=>c.action==='SetAVTransportURI').body,/DIDL-Lite/);
  await s.poll();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(status,{name:'Samsung',playing:true,position:14,duration:80,volume:.37});
  s.setVolume(.6); s.pause(); await s.queue;
  assert.match(calls.find(c=>c.action==='SetVolume').body,/<DesiredVolume>60/);
  assert.equal(errors,1);
  assert(status.playing);
});

test('slow volume, a missed position and one STOPPED sample do not break handoff', async t => {
  const core = load('dlna/dlna-core');
  let state = 'PLAYING', positionFault = false, stops = 0, release;
  const volume = new Promise(resolve => { release = resolve; });
  const native = {
    startRelay: async () => null, stopRelay: () => { stops++; },
    request: async (_, method, headers) => {
      const action = headers.SOAPACTION.split('#')[1].slice(0,-1);
      if (action === 'GetVolume') return volume;
      if (action === 'GetPositionInfo' && positionFault) throw Error('unavailable');
      return {status:200, body:action === 'GetTransportInfo'
        ? '<CurrentTransportState>'+state+'</CurrentTransportState>'
        : '<RelTime>00:00:16</RelTime><TrackDuration>00:01:00</TrackDuration>'};
    },
  };
  const {DlnaSession} = load('dlna/dlna-session', {
    'react-native':{Platform:{OS:'android'}}, '@/modules/skillhour-dlna':{__esModule:true,default:native},
    '@/src/lib/dlna/dlna-core':core,
  });
  let status;
  const s = new DlnaSession({name:'Samsung',rcControl:'rc'}, v => status=v);
  t.after(()=>{s.close(false); release({status:200,body:''});});
  await s.start({url:'https://cdn.example/video.mp4'});
  await Promise.race([s.poll(),new Promise(resolve=>setTimeout(resolve,100))]);
  assert.equal(status.playing,true);
  state='STOPPED'; await s.poll(); assert.equal(stops,0);
  state='PLAYING'; positionFault=true;
  for(let i=0;i<4;i++) await s.poll();
  assert.equal(status.position,16);
  assert.equal(stops,0);
  state='STOPPED'; await s.poll(); await s.poll();
  assert.equal(stops,1);
  release({status:200,body:'<CurrentVolume>77</CurrentVolume>'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(status,null);
});

test('pending handoff pauses once, restores cancellation and respects paused intent', () => {
  const react = {useRef:current=>({current}),useState:v=>[v,()=>{}],useCallback:f=>f};
  const {useOttCastHandoff} = load('ott-cast-handoff',{react});
  const log=[];
  const h=useOttCastHandoff({positionRef:{current:30},shouldPlay:false,
    pauseLocal:()=>log.push('pause'),resumeLocalAt:(p,play)=>log.push([p,play])});
  h.onTvState(null,null,'connecting');
  assert.equal(h.castingRef.current,true);
  h.onTvState(null,null,'cancelled');
  assert.deepEqual(log,['pause',[30,false]]);
  h.onTvState(null,null,'connecting');
  h.onTvState({playing:true});
  h.onTvState(null,null,'cancelled');
  assert.equal(h.castingRef.current,true);
  h.onTvState(null,60);
  assert.deepEqual(log,['pause',[30,false],'pause',[55,false]]);
});

test('SSDP publishes a validated renderer before the full scan completes and deduplicates replies', async () => {
  const core = load('dlna/dlna-core');
  let reply, finish, removed=false, requests=0;
  const from='192.168.0.12', location='http://'+from+'/device';
  const native={
    addListener:(event,listener)=>{assert.equal(event,'onRendererReply');reply=listener;return {remove(){removed=true;}};},
    discover:()=>new Promise(resolve=>{finish=resolve;}),
    request:async()=>{requests++;return {status:200,body:'<device><friendlyName>Samsung</friendlyName><service><serviceType>'+core.AVT+'</serviceType><controlURL>/avt</controlURL></service></device>'};}
  };
  const {discoverDlnaTvs}=load('dlna/dlna-session',{
    'react-native':{Platform:{OS:'android'}}, '@/modules/skillhour-dlna':{__esModule:true,default:native},
    '@/src/lib/dlna/dlna-core':core,
  });
  let early;
  const scan=discoverDlnaTvs(3500,list=>{early=list;});
  reply({from:'192.168.0.13',location});
  reply({from,location});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(early[0].name,'Samsung');
  finish([{from,location}]);
  assert.equal((await scan).length,1);
  assert.equal(requests,1);
  assert(removed);
});
