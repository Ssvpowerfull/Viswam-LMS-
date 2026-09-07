import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pythonSpawnArgs } from '../services/omrPythonEnv.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
import { processViaWorker, detectLiveViaWorker, closeOmrWorkers } from '../services/omrWorker.js';
const fixture = path.join(root, 'backend/scripts/omr/_test_fixtures/direct.png');
const detectFixture = path.join(root, 'backend/scripts/omr/_test_fixtures/quick_ready.png');
const template = path.join(root, 'backend/scripts/omr/omr_template.json');
// Reproduce the original single-worker ordering with the same recognition code.
const python = pythonSpawnArgs([path.join(root, 'backend/scripts/omr/omr_worker.py')]);
const base = spawn(python.bin, python.args, { windowsHide:true });
let buffer='', completed=[], resolver;
base.stdout.on('data', chunk=>{ buffer+=chunk; let i; while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);try{const result=JSON.parse(line);if(result.event!=='progress')completed.push({...result,elapsedMs:performance.now()-baseStart});}catch{} if(completed.length===3)resolver?.();}});
base.stderr.on('data',()=>{});
base.on('error',error=>{throw error;});
let baseStart=performance.now();
for(let id=1;id<=3;id++)base.stdin.write(JSON.stringify({id,mode:id===3?'detect':'process',image_path:id===3?detectFixture:fixture,template_path:template})+'\n');
await new Promise(resolve=>{resolver=resolve;});base.stdin.end();
const start=performance.now(),events=[];
const results=await Promise.all([
 processViaWorker(fixture,{onProgress:(progress,stage)=>events.push({job:1,progress,stage,elapsedMs:performance.now()-start})},60000),
 processViaWorker(fixture,{onProgress:(progress,stage)=>events.push({job:2,progress,stage,elapsedMs:performance.now()-start})},60000),
 detectLiveViaWorker(detectFixture,10000).then(result=>({...result,elapsedMs:performance.now()-start})),
]);
const report={baseline:completed.map(r=>({id:r.id,ok:r.ok,elapsedMs:r.elapsedMs})), concurrent:{totalMs:performance.now()-start,detectionMs:results[2].elapsedMs,success:results.map(r=>r.ok)},events};
fs.mkdirSync(path.join(root, 'tmp'), { recursive: true });
fs.writeFileSync(path.join(root, 'tmp/omr-worker-benchmark.json'),JSON.stringify(report,null,2));
closeOmrWorkers();
console.log(JSON.stringify(report,null,2));
if(!results[0].ok||!results[1].ok||!events.some(e=>e.progress===80))process.exitCode=1;
