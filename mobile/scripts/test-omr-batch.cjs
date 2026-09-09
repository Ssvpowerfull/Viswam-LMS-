const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync(require('node:path').join(__dirname,'../src/components/omr/scanner/BatchSession.ts'),'utf8');
const sandbox = {exports:{}, Error, require, console, Date, Math, Promise, Set, JSON};
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,sandbox);
const {BatchSession} = sandbox.exports;
const turn = () => new Promise(resolve => setImmediate(resolve));
(async () => {
  let saved, active=0, peak=0, failPoll=false, remote=[], commits=0;
  const uploads=[];
  const deps={
    save:async value=>{saved=value;}, change:()=>{},
    submit:job=>new Promise((resolve,reject)=>{active++;peak=Math.max(peak,active);uploads.push({job, resolve:()=>{active--;resolve({...job,id:job.captureId,state:'QUEUED',progress:0});},reject:()=>{active--;reject(Error('offline'));}});}),
    poll:async()=>{if(failPoll)throw Error('offline');return remote;},
    retry:async id=>({id,state:'QUEUED',progress:0}),
  };
  const batch=new BatchSession('test-batch',[],deps);
  for(let n=0;n<12;n++) await batch.add(`file://sheet-${n}.jpg`);
  assert.equal(batch.jobs.length,12);assert.equal(saved.jobs.length,12);assert.equal(peak,2);
  assert.equal(batch.jobs.filter(j=>j.id).length,0);
  console.log('PASS 12 captures journaled while first two uploads remain blocked');
  uploads[0].reject(); uploads[1].resolve(); await turn();
  assert.equal(batch.jobs[0].state,'FAILED');
  for(let n=2;n<12;n++){uploads[n].resolve();await turn();}
  assert.equal(batch.jobs[11].state,'QUEUED');assert.equal(peak,2);
  console.log('PASS upload failure isolated; remaining 11 sheets queued with bounded concurrency');
  const captureId=batch.jobs[0].captureId;await batch.retry(batch.jobs[0]);await turn();
  assert.equal(uploads[12].job.captureId,captureId);uploads[12].resolve();await turn();
  console.log('PASS uncertain upload retry preserves idempotency key');
  remote=batch.jobs.map((j,i)=>({...j,state:i===2?'NEEDS_REVIEW':i<2?'COMPLETED':'PROCESSING',progress:i<3?100:60,
    result:i<3?{ok:true,rollNumber:String(i),correctedImageUrl:'https://example.test/corrected.jpg',answers:{'1':['A']}}:undefined}));
  await batch.poll(); assert.equal(batch.jobs[3].progress,60);
  await batch.deliver(batch.jobs[0],()=>commits++);await batch.deliver(batch.jobs[0],()=>commits++);
  assert.equal(commits,1);assert.equal(batch.jobs[3].state,'PROCESSING');
  console.log('PASS review/delivery alongside recognition; no duplicate delivery');
  failPoll=true;await batch.poll();assert.equal(batch.jobs[3].state,'PROCESSING');assert.equal(batch.error,'offline');
  failPoll=false;await batch.poll();assert.equal(batch.error,'');
  console.log('PASS polling network outage preserves jobs and recovers');
  const restored=new BatchSession(saved.sessionId,saved.jobs,deps);
  assert.equal(restored.jobs.length,12);assert.equal(restored.jobs[0].delivered,true);
  await restored.poll();assert.equal(restored.jobs[3].progress,60);
  console.log('PASS session restore resumes outstanding processing');
  await restored.forgetByUris([restored.jobs[0].uri, restored.jobs[1].uri]);
  assert.equal(restored.jobs.length,10);
  assert.equal(saved.jobs.length,10);
  assert.equal(saved.jobs.some(j=>j.delivered),false);
  console.log('PASS submitted captures are dropped from the restored journal');
  const broken=new BatchSession('storage-full',[],{...deps,save:async()=>{throw Error('disk full');}});
  await assert.rejects(broken.add('file://retained.jpg'));assert.equal(broken.jobs[0].state,'FAILED');
  console.log('PASS storage failure retains a visible retryable capture');
})().catch(error=>{console.error(error);process.exitCode=1;});
