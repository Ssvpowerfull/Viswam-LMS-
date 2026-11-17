import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import XLSX from 'xlsx';
const require = createRequire(import.meta.url);
const ts = require('../../mobile/node_modules/typescript');
function load(file) {
  const source = fs.readFileSync(new URL(`../../${file}`,import.meta.url),'utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
  const exports={}; vm.runInNewContext(js,{exports,require:()=>({Platform:{OS:'web'}})}); return exports;
}
function check(csv) {
  const rows=XLSX.utils.sheet_to_json(XLSX.read(csv,{type:'string',raw:true}).Sheets.Sheet1,{header:1,raw:true});
  const index=rows.findIndex(r=>r[0]==='S.NO');
  const header=rows[index], row=rows[index+1];
  assert.equal(header.length,row.length,JSON.stringify({header,row}));
  const at=key=>row[header.indexOf(key)];
  assert.equal(at('Student'),'Example Student'); assert.equal(at('Roll Number'),'0001');
  assert.equal(String(at('State Rank')),'2'); assert.equal(String(at('National Rank')),'7');
  assert.equal(at('State'),'TELANGANA');
  assert.equal(header.filter(h=>h==='National Rank').length,1);
}
const row={rollNumber:'0001',studentName:'Example Student',classNumber:'6',state:'TELANGANA',schoolName:'Example',
  rank:1,rankSchool:1,rankState:2,rankNational:7,marksObtained:8,totalMarks:10,total:8,totalPossible:10,percentage:80,marks:{},subjectMarks:{},status:'processed'};
const report={name:'OT-1',testName:'OT-1',program:'Risers+',classNumber:'6',subjects:[],rows:[row]};
const board={assessment:{name:'OT-1'},overall:{entries:[row]},bySubject:[]};
const client=load('client/src/lib/omr-api.ts');
const mobile=load('mobile/src/lib/omr-results-csv.ts');
check(client.omrResultsToCsv([row])); check(mobile.buildOmrResultsCsv([row]));
check(client.omrLeaderboardToCsv(board)); check(mobile.buildOmrLeaderboardCsv(board));
for (const platform of ['client','mobile']) check(load(`${platform}/src/lib/omr-test-report-csv.ts`).buildOmrTestReportCsv(report));

function responseSheet(csv) {
  const rows = XLSX.utils.sheet_to_json(XLSX.read(csv, { type: 'string', raw: true }).Sheets.Sheet1, { header: 1, raw: true });
  const index = rows.findIndex((r) => r[0] === 'S.NO');
  const header = rows[index];
  const body = rows[index + 1];
  assert.equal(header.includes('Total Marks'), false);
  assert.equal(header.includes('National Rank'), false);
  assert.equal(header.includes('%'), false);
  const at = (key) => body[header.indexOf(key)];
  assert.equal(at('Student'), 'Example Student');
  assert.equal(at('Roll Number'), '0001');
  assert.equal(at('Q1'), 'B');
  assert.equal(at('Q2'), 'A, C');
  assert.equal(at('Q3'), undefined);
}
const cbaRow = { ...row, answers: { 1: ['B'], 2: ['C', 'A'], 3: [] } };
responseSheet(client.omrResultsToCsv([cbaRow], { resultFormat: 'responses', questionCount: 3 }));
responseSheet(mobile.buildOmrResultsCsv([cbaRow], { resultFormat: 'responses', questionCount: 3 }));
const cbaReport = {
  ...report,
  resultFormat: 'responses',
  responseColumns: [{ key: '1', label: 'Q1' }, { key: '2', label: 'Q2' }, { key: '3', label: 'Q3' }],
  rows: [{ ...row, responses: { 1: 'B', 2: 'A, C', 3: '' } }],
};
for (const platform of ['client', 'mobile']) {
  responseSheet(load(`${platform}/src/lib/omr-test-report-csv.ts`).buildOmrTestReportCsv(cbaReport));
}
console.log('PASS web/mobile results, leaderboard and combined report CSV names, rolls and three ranking columns');
console.log('PASS CBA response sheets list marked options and omit marks and ranks');
