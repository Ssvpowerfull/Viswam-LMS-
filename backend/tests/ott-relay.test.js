import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import WebSocket from 'ws';
import {createRelay} from '../services/ott-relay.js';

test('distinct sessions, same account only, receiver state and commands', {timeout:5000}, async t => {
  const server=createServer();
  const relay=createRelay(async identity => Boolean(identity.session));
  relay.attach(server);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  async function connect(account,role,deviceId) {
    const s=new WebSocket('ws://127.0.0.1:'+server.address().port+'/api/ott/relay');
    t.after(()=>s.terminate());
    await once(s,'open');
    s.send(JSON.stringify({ticket:relay.issue({account,session:deviceId}),role,deviceId}));
    return s;
  }
  const read=async s=>JSON.parse((await once(s,'message'))[0].toString());
  const sender=await connect('student:1','sender','phone');
  assert.deepEqual((await read(sender)).devices,[]);
  const added=read(sender);
  const tv=await connect('student:1','tv','tv1');
  assert.equal((await added).devices[0].deviceId,'tv1');
  const other=await connect('student:2','sender','other');
  assert.deepEqual((await read(other)).devices,[]);
  other.send(JSON.stringify({type:'PLAY',deviceId:'tv1',seq:1}));
  assert.equal((await read(other)).type,'ERROR');
  const {bindReceiver}=await import('../../client/src/tv/lib/ott-receiver.ts');
  const video=Object.assign(new EventTarget(),{
    paused:true,currentTime:0,duration:60,volume:1,muted:false,
    play(){ this.paused=false; },pause(){ this.paused=true; },removeAttribute(){},load(){}
  });
  const requests=[];
  const receiver=bindReceiver(video,async (id,refresh)=>{
    requests.push([id,refresh]);
    return 'https://cdn.example/clip.mp4?generation='+requests.length;
  }, state=>tv.send(JSON.stringify(state)));
  t.after(()=>receiver.dispose());
  let seq=0;
  for(const type of ['LOAD_MEDIA','PLAY','PAUSE','SEEK','VOLUME','REFRESH_SIGNED_URL','STOP']){
    const received=read(tv), ack=read(sender);
    sender.send(JSON.stringify({type,deviceId:'tv1',seq:++seq,position:3,contentId:'abc',level:0.3,muted:false,url:'forbidden'}));
    const m=await received;
    assert.equal(m.type,type);
    assert.equal(m.url,undefined);
    assert.equal((await ack).type,'FORWARDED');
    const feedback=read(sender);
    await receiver.run(m);
    const state=await feedback;
    assert.equal(state.error,false);
    if(type==='PLAY') assert.equal(state.playing,true);
    if(type==='SEEK') assert.equal(state.position,3);
    if(type==='VOLUME') assert.equal(state.level,.3);
    if(type==='REFRESH_SIGNED_URL'){
      assert.equal(state.playing,false);
      assert.equal(state.position,3);
      assert.deepEqual(requests,[['abc',false],['abc',true]]);
    }
    if(type==='STOP') assert.equal(state.stopped,true);
  }
  video.currentTime=4; video.dispatchEvent(new Event('seeked'));
  assert.equal((await read(sender)).position,4);
  tv.close();
  assert.deepEqual((await read(sender)).devices,[]);
});
test('picker uses verified IDs, preserves same-name devices and prefers LAN', async () => {
  const {castChoices} = await import('../../mobile/src/lib/ott-cloud-cast.ts');
  const list = castChoices([{name:'TV',verifiedDeviceId:'a'}],
    ['a','b','b'].map(deviceId=>({deviceId,deviceName:'TV'})));
  assert.equal(list.length,2);
  assert.equal(list[0].local.verifiedDeviceId,'a');
  assert.equal(list[1].cloud.deviceId,'b');
});
