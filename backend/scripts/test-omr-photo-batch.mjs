import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { processViaWorker, detectLiveViaWorker, closeOmrWorkers } from '../services/omrWorker.js';
const input=path.resolve(process.argv[2] || 'tmp/omr-real-photos');
const output=path.join(input,'results');fs.mkdirSync(output,{recursive:true});
const files=fs.readdirSync(input).filter(name=>/^\d.*\.jpg$/i.test(name)).sort();
const summary=[];let index=0;const batchStart=performance.now();
async function consume(){while(index<files.length){
 const name=files[index++],file=path.join(input,name),start=performance.now(),events=[];
 const detection=await detectLiveViaWorker(file,10000);
 const result=await processViaWorker(file,{rollLength:2,rollAlignment:'right',totalQuestions:80,
  correctedOutputPath:path.join(output,name),onProgress:(progress,stage)=>events.push({progress,stage,ms:performance.now()-start})},30000);
 const row={name,detection,result,events,totalMs:performance.now()-start};
 fs.writeFileSync(path.join(output,`${name}.json`),JSON.stringify(row,null,2));summary.push({name,liveStatus:detection.status,fillFraction:detection.fillFraction,ok:result.ok,status:result.status,error:result.error||result.message,roll:result.rollNumber,confidence:result.scanConfidence,answered:result.answeredCount,uncertain:result.uncertain?.length,multi:result.multiMarkedQuestions?.length,totalMs:row.totalMs});
 console.log(JSON.stringify(summary[summary.length-1]));
}}
try{await Promise.all([consume(),consume()]);}
finally{closeOmrWorkers();}
summary.sort((a,b)=>a.name.localeCompare(b.name));
fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({assumptions:{rollLength:2,rollAlignment:'right',totalQuestions:80},totalMs:performance.now()-batchStart,sheets:summary},null,2));
console.log(`Finished ${summary.length} real photographs; ${summary.filter(row=>row.ok).length} decoded`);
