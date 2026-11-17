import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { rankOmrEntries, compareOmrRank, rankOmrScopes } from '../services/omrRanking.js';
import { cbaResponseColumns, formatMarkedOptions, gradeOmrAnswers, isCbaOmrProgramme, subjectsForAssessment } from '../services/omrService.js';
const require = createRequire(import.meta.url);
const ts = require('../../mobile/node_modules/typescript');
const row = (id, total, math, physics, chemistry, biology) => ({ id, marksObtained: total,
  subjectMarks: { Mathematics: { obtained: math }, Physics: { obtained: physics }, Chemistry: { obtained: chemistry }, Biology: { obtained: biology } } });
const ranked = rankOmrEntries([
  row('bio', 100, 20, 20, 20, 19), row('chem', 100, 20, 20, 19, 30),
  row('physics', 100, 20, 19, 30, 30), row('math', 100, 19, 30, 30, 30),
  row('top2', 100, 20, 20, 20, 20), row('lowerTotal', 99, 99, 99, 99, 99),
  row('top1', 100, 20, 20, 20, 20),
]);
assert.deepEqual(ranked.map(r => r.id), ['top2','top1','bio','chem','physics','math','lowerTotal']);
assert.deepEqual(ranked.map(r => r.rank), [1,1,3,4,5,6,7]);
assert.equal(compareOmrRank({ total: 1, marks: { Maths: { obtained: 0.1 + 0.2 } } },
  { total: 1, marks: { Mathematics: { obtained: .3 } } }), 0);
assert.deepEqual(rankOmrEntries([row('a',1),row('b',1),row('c',0)]).map(r=>r.rank),[1,1,3]);
assert.deepEqual(rankOmrEntries([]), []);
console.log('PASS total and four subject priorities, competition ties, aliases and decimal precision');

// Exercise the actual controller functions without starting Mongo or OMR workers.
const source = fs.readFileSync(new URL('../controllers/omrController.js', import.meta.url), 'utf8');
const ast = ts.createSourceFile('controller.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const names = new Set(['buildTestReportRows','recomputeRanks','rankEntries','toLeaderboardEntry','gradedLeaderboardEntry','computeOmrLeaderboard']);
const functions = ast.statements.filter(s => ts.isFunctionDeclaration(s) && names.has(s.name?.text)).map(s=>s.getText(ast)).join('\n');
const assessment = { _id:'exam', totalMarks:4, subject:'Mathematics', questions: [
  {number:1,subject:'Mathematics',marks:1,correctAnswers:['A']},
  {number:2,subject:'Physics',marks:1,correctAnswers:['A']},
  {number:3,subject:'Chemistry',marks:1,correctAnswers:['A']},
  {number:4,subject:'Biology',marks:1,correctAnswers:['A']},
] };
const sheets = [
  {_id:'1',assessmentId:'exam',schoolAdminId:'s',rollNumber:'1',classNumber:'8',section:'A',answers:{1:['A'],2:['A']}},
  {_id:'2',assessmentId:'exam',schoolAdminId:'s',rollNumber:'2',classNumber:'8',section:'A',answers:{1:['A'],2:['A']}},
  {_id:'3',assessmentId:'exam',schoolAdminId:'s',rollNumber:'3',classNumber:'8',section:'A',answers:{3:['A'],4:['A']}},
];
let operations;
const context = { rankOmrEntries, rankOmrScopes, gradeOmrAnswers, subjectsForAssessment, isCbaOmrProgramme, cbaResponseColumns, formatMarkedOptions, round1:n=>Math.round(n*10)/10,
  OmrAssessment:{findById:()=>({lean:async()=>assessment})},
  OmrSheetResult:{find:()=>({select:()=>({lean:async()=>sheets})}),bulkWrite:async ops=>{operations=ops;}},
};
vm.createContext(context); vm.runInContext(functions, context);
const report = context.buildTestReportRows([assessment], sheets);
assert.equal(JSON.stringify(report.map(r=>[r.rollNumber,r.rankNational,r.rankState,r.rankSchool])), JSON.stringify([['1',1,null,1],['2',1,null,1],['3',3,null,3]]));
const mathsPaper = { ...assessment, _id:'maths', totalMarks:1, questions:[{number:1,subject:'Mathematics',marks:1,correctAnswers:['A']}] };
const physicsPaper = { ...assessment, _id:'physics', totalMarks:1, questions:[{number:1,subject:'Physics',marks:1,correctAnswers:['A']}] };
const sameRoll = context.buildTestReportRows([mathsPaper, physicsPaper], [
  {_id:'a',assessmentId:'maths',schoolAdminId:'s',rollNumber:'14',section:'A',studentName:'Section A',answers:{1:['A']}},
  {_id:'p',assessmentId:'physics',schoolAdminId:'s',rollNumber:'14',section:'A',studentName:'Section A',answers:{1:['A']}},
  {_id:'b',assessmentId:'maths',schoolAdminId:'s',rollNumber:'14',section:'b',studentName:'Section B',answers:{1:['A']}},
]);
assert.equal(sameRoll.length, 2);
const sectionA = sameRoll.find(r => r.section === 'A');
const sectionB = sameRoll.find(r => r.section === 'B');
assert.equal(sectionA.studentName, 'Section A');
assert.equal(sectionA.marks.Mathematics.obtained, 1);
assert.equal(sectionA.marks.Mathematics.total, 1);
assert.equal(sectionA.marks.Physics.obtained, 1);
assert.equal(sectionA.total, 2);
assert.equal(sectionA.totalPossible, 2);
assert.equal(sectionB.studentName, 'Section B');
assert.equal(sectionB.marks.Mathematics.total, 1);
assert.equal(sectionB.total, 1);
const leaderboard = context.computeOmrLeaderboard(sheets, assessment);
assert.equal(JSON.stringify(leaderboard.overall.entries.map(r=>r.rank)), '[1,1,3]');
await context.recomputeRanks('exam');
for(const field of ['rankSchool','rankClass','rankSection']) {
  assert.equal(JSON.stringify(operations.filter(o=>field in o.updateOne.update.$set).map(o=>o.updateOne.update.$set[field])), '[1,1,3]');
}
console.log('PASS actual combined report, overall leaderboard and persisted school/class/section ranks');
