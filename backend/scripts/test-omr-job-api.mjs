import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { spawn } from 'node:child_process';
import express from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { createOmrJob, listOmrJobs, retryOmrJob } from '../controllers/omrJobController.js';
import OmrScanJob from '../models/OmrScanJob.js';
import { closeOmrWorkers } from '../services/omrWorker.js';
const scratch = await fs.mkdtemp(path.join(os.tmpdir(),'omr-job-test-'));
// OMR_TEST_MONGOD: run a local mongod binary in a temporary folder (no test package needed);
// otherwise the original in-memory server from tmp/omr-integration.
async function startMongo() {
  if (process.env.OMR_TEST_MONGOD) {
    const dbpath = await fs.mkdtemp(path.join(os.tmpdir(), 'omr-job-db-'));
    const port = 27100 + Math.floor(Math.random() * 800);
    const proc = spawn(process.env.OMR_TEST_MONGOD, ['--dbpath', dbpath, '--port', String(port), '--bind_ip', '127.0.0.1', '--quiet'], { stdio: 'ignore' });
    return { getUri: () => `mongodb://127.0.0.1:${port}/omr_isolated_test`, stop: async () => { proc.kill(); await fs.rm(dbpath, { recursive: true, force: true }); } };
  }
  const { MongoMemoryServer } = await import('../../tmp/omr-integration/node_modules/mongodb-memory-server/index.js');
  return MongoMemoryServer.create({instance:{dbName:'omr_isolated_test'}});
}
let mongo, server;
try {
  mongo = await startMongo();
  for (let n = 0; ; n++) { try { await mongoose.connect(mongo.getUri(), { serverSelectionTimeoutMS: 1000 }); break; } catch (e) { if (n > 30) throw e; await new Promise(r => setTimeout(r, 300)); } }
  await OmrScanJob.init();
  const app=express();
  // Only this isolated test server substitutes a local teacher identity.
  app.use((req,res,next)=>{req.user={id:req.get('x-test-owner')||'000000000000000000000001',role:'teacher'};next();});
  const upload=multer({dest:scratch});
  app.post('/jobs',upload.single('sheet'),createOmrJob);app.get('/jobs',listOmrJobs);app.post('/jobs/:jobId/retry',retryOmrJob);
  server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  // OMR_TEST_FIXTURE: a real sheet photo when the original fixture set is missing.
  const fixture=await fs.readFile(process.env.OMR_TEST_FIXTURE || 'backend/scripts/omr/_test_fixtures/direct.png');
  const post=async(captureId,bytes=fixture,owner)=>{
    const form=new FormData();form.append('sessionId','integration');form.append('captureId',captureId);form.append('sheet',new Blob([bytes],{type:'image/png'}),'sheet.png');
    const response=await fetch(`${base}/jobs`,{method:'POST',body:form,headers:owner?{'x-test-owner':owner}:undefined});
    return {status:response.status,...await response.json()};
  };
  const start=performance.now();
  const jobs=await Promise.all(Array.from({length:12},(_,n)=>post(`capture-${n}`)));
  const captureMs=performance.now()-start;
  assert(jobs.every(j=>j.status===202));assert.equal(await OmrScanJob.countDocuments(),12);
  const duplicate=await post('capture-0');assert.equal(duplicate.data.id,jobs[0].data.id);assert.equal(await OmrScanJob.countDocuments(),12);
  console.log('PASS twelve HTTP captures acknowledged without awaiting recognition; idempotent upload');
  const other=await fetch(`${base}/jobs?sessionId=integration`,{headers:{'x-test-owner':'000000000000000000000002'}}).then(r=>r.json());assert.equal(other.data.length,0);
  const forbidden=await fetch(`${base}/jobs/${jobs[0].data.id}/retry`,{method:'POST',headers:{'x-test-owner':'000000000000000000000002'}});assert.equal(forbidden.status,409);
  console.log('PASS job status and retry scoped to authenticated owner');
  let peak=0,sawProgress=false,rows=[];
  const deadline=Date.now()+120000;
  while(Date.now()<deadline){
    rows=(await fetch(`${base}/jobs?sessionId=integration`).then(r=>r.json())).data;
    peak=Math.max(peak,rows.filter(j=>['PROCESSING','VALIDATING'].includes(j.state)).length);
    sawProgress ||= rows.some(j=>j.progress>10&&j.progress<90);
    if(rows.every(j=>['COMPLETED','NEEDS_REVIEW','FAILED'].includes(j.state)))break;
    await new Promise(r=>setTimeout(r,150));
  }
  assert.equal(rows.length,12);assert(rows.every(j=>j.result?.ok));assert.equal(peak,2);assert(sawProgress);
  assert(rows.every(j=>j.progress===100&&j.timings.totalMs>0));
  const recognitionMs = performance.now() - start;
  console.log('PASS two concurrent recognition jobs; real intermediate progress; twelve stored results');
  const bad=await post('invalid-image',Buffer.from('not an image'));
  let badJob;
  for(let n=0;n<80;n++){badJob=await OmrScanJob.findById(bad.data.id).lean();if(['FAILED','NEEDS_REVIEW'].includes(badJob.state))break;await new Promise(r=>setTimeout(r,150));}
  assert(['FAILED','NEEDS_REVIEW'].includes(badJob.state));
  const retry=await fetch(`${base}/jobs/${bad.data.id}/retry`,{method:'POST'});assert.equal(retry.status,200);
  console.log('PASS failed image isolated and retryable');
  const recoveryFile=path.join(scratch,'recovered.png');await fs.writeFile(recoveryFile,fixture);
  const recovered=await OmrScanJob.create({owner:'000000000000000000000001',sessionId:'recovery',captureId:'expired-lease',state:'PROCESSING',lease:'dead-worker',leaseUntil:new Date(0),input:{file:{path:recoveryFile,size:fixture.length},body:{},user:{id:'000000000000000000000001',role:'teacher'},host:'127.0.0.1',protocol:'http'}});
  let recovery;
  for(let n=0;n<200;n++){recovery=await OmrScanJob.findById(recovered._id).lean();if(['COMPLETED','NEEDS_REVIEW','FAILED'].includes(recovery.state))break;await new Promise(r=>setTimeout(r,150));}
  assert(recovery.result.ok);console.log('PASS expired job lease reclaimed and processed after simulated restart');
  const report={captures:12,acknowledgementMs:captureMs,allResultsMs:recognitionMs,testTotalMs:performance.now()-start,peakRecognitionJobs:peak,realProgressObserved:sawProgress,resultStates:rows.map(j=>j.state),timings:rows[0].timings};
  await fs.writeFile('tmp/omr-api-test-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
} finally {
  closeOmrWorkers();
  if(server)await new Promise(resolve=>server.close(resolve));
  await mongoose.disconnect();if(mongo)await mongo.stop();
  // Test-owned upload directory only; corrected output uses the app's normal
  // local upload directory and is left available for visual inspection.
  const relative = path.relative(os.tmpdir(), scratch);
  assert(!relative.startsWith('..') && !path.isAbsolute(relative) && path.basename(scratch).startsWith('omr-job-test-'));
  await fs.rm(scratch,{recursive:true,force:true});
}
