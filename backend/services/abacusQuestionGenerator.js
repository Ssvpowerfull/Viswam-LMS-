/* ---------------- OPERATION TYPES ---------------- */

const OPERATIONS = {
DIRECT_ADD:"direct_add",
DIRECT_SUB:"direct_sub",

FIVE_ADD:"5add",
FIVE_SUB:"5sub",

TEN_ADD:"10add",
TEN_SUB:"10sub",

MIX_ADD:"mixadd",
MIX_SUB:"mixsub",

MASTERING:"mastering",

MULTIPLY:"multiply",
DIVIDE:"divide",
DECIMAL:"decimal",
DECIMALMUL:"decimalmul",
DECIMALDIVI:"decimaldivi",
BODMAS:"bodmas",
SQRT:"sqrt",
PERCENT:"percent",
RANDOM:"random"
};

/* ---------------- RULE TABLES ---------------- */

const tensDirectAddRestricted = {
1:[1,2,5,6,7], 
2:[1,5,6], 
3:[5],  
5:[1,2,3], 
6:[1,2], 
7:[1],
8:[0],
};

const tensDirectSubRestricted = { 
2:[1], 
3:[1], 
4:[1,2],  
6:[0], 
7:[1,5], 
8:[1,2,5,6], 
9:[1,2,3,5,6,7] ,
};

const directAdd={
1:[1,2,3,5,6,7,8],
2:[1,2,5,6,7],
3:[1,5,6],
4:[5],
5:[1,2,3,4],
6:[1,2,3],
7:[1,2],
8:[1]
};

const directSub={
1:[1],
2:[1,2],
3:[1,2,3],
4:[1,2,3,4],
5:[5],
6:[1,5,6],
7:[1,2,5,6,7],
8:[1,2,3,5,6,7,8],
9:[1,2,3,4,5,6,7,8,9]
};

const fiveAdd={
1:[4],
2:[3,4],
3:[2,3,4],
4:[1,2,3,4]
};

const fiveSub={
5:[1,2,3,4],
6:[2,3,4],
7:[3,4],
8:[4]
};

const tenAdd={
1:[9],
2:[8,9],
3:[7,8,9],
4:[6,7,8,9],
5:[5],
6:[4,5,9],
7:[3,4,5,8,9],
8:[2,3,4,5,7,8,9],
9:[1,2,3,4,5,6,7,8,9]
};

const tenSub={
0:[1,2,3,4,5,6,7,8,9],
1:[2,3,4,5,7,8,9],
2:[3,4,5,9],
3:[4,5,9],
4:[5],
5:[6,7,8,9],
6:[7,8,9],
7:[8,9],
8:[9]
};

const mixAdd={
5:[6,7,8,9],
6:[6,7,8],
7:[6,7],
8:[6]
};

const mixSub={
1:[6],
2:[6,7],
3:[6,7,8],
4:[6,7,8,9]
};

/* ---------------- GLOBALS ---------------- */

let answers=[];
let problems=[];
let userAnswers=[];
let currentQuestion=0;

/* ---------------- UTILITIES ---------------- */

function rand(arr){
    if(!arr || arr.length === 0) return null;
    return arr[Math.floor(Math.random()*arr.length)];
}

// Add this here!
function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

/* ---------------- OPERATION SYMBOL ---------------- */

function topicOperation(topic){

if(
topic===OPERATIONS.DIRECT_ADD||
topic===OPERATIONS.FIVE_ADD||
topic===OPERATIONS.TEN_ADD||
topic===OPERATIONS.MIX_ADD
) return "+";

if(
topic===OPERATIONS.DIRECT_SUB||
topic===OPERATIONS.FIVE_SUB||
topic===OPERATIONS.TEN_SUB||
topic===OPERATIONS.MIX_SUB
) return "-";

return "+";

}

/* ---------------- DIGIT ENGINES ---------------- */

function onesDigit(current,topic){

if(topic===OPERATIONS.DIRECT_ADD) return rand(directAdd[current]||[]);
if(topic===OPERATIONS.DIRECT_SUB) return rand(directSub[current]||[]);

if(topic===OPERATIONS.FIVE_ADD) return rand(fiveAdd[current]||[]);
if(topic===OPERATIONS.FIVE_SUB) return rand(fiveSub[current]||[]);

if(topic===OPERATIONS.TEN_ADD) return rand(tenAdd[current]||[]);
if(topic===OPERATIONS.TEN_SUB) return rand(tenSub[current]||[]);

if(topic===OPERATIONS.MIX_ADD) return rand(mixAdd[current]||[]);
if(topic===OPERATIONS.MIX_SUB) return rand(mixSub[current]||[]);

return null;

}

function tensDigit(current, op, topic){

let options;

// ðŸ”´ Apply restricted rules ONLY for 10's and MIX topics
if(
topic === OPERATIONS.TEN_ADD ||
topic === OPERATIONS.TEN_SUB ||
topic === OPERATIONS.MIX_ADD ||
topic === OPERATIONS.MIX_SUB
){
    if(op === "+"){
        options = tensDirectAddRestricted[current] || [];
    }else{
        options = tensDirectSubRestricted[current] || [];
    }
}
else{
    // ðŸŸ¢ Keep old behavior for Direct & 5's
    if(op === "+"){
        options = directAdd[current] || [];
    }else{
        options = directSub[current] || [];
    }
}

if(!options || options.length === 0){
    return null;
}

return rand(options);
}

/* ---------------- LEVEL TOPICS ---------------- */

function normKey(value) {
  return String(value || '').trim().toLowerCase();
}

const LEVEL_TOPIC_MAP = {
  'star juniors': {
    sj1: [OPERATIONS.DIRECT_ADD],
    sj2: [OPERATIONS.DIRECT_ADD, OPERATIONS.DIRECT_SUB],
    sj3: [OPERATIONS.DIRECT_ADD, OPERATIONS.DIRECT_SUB, OPERATIONS.FIVE_ADD],
    sj4: [OPERATIONS.FIVE_ADD, OPERATIONS.FIVE_SUB],
  },
  juniors: {
    j1: [OPERATIONS.DIRECT_ADD, OPERATIONS.DIRECT_SUB, OPERATIONS.FIVE_ADD, OPERATIONS.FIVE_SUB],
    j2: [OPERATIONS.TEN_ADD, OPERATIONS.TEN_SUB],
    j3: [OPERATIONS.MIX_ADD, OPERATIONS.MIX_SUB],
    j4: [OPERATIONS.MASTERING],
  },
  seniors: {
    s1: [OPERATIONS.FIVE_ADD, OPERATIONS.FIVE_SUB, OPERATIONS.TEN_ADD, OPERATIONS.TEN_SUB],
    s2: [
      OPERATIONS.FIVE_ADD,
      OPERATIONS.FIVE_SUB,
      OPERATIONS.TEN_ADD,
      OPERATIONS.TEN_SUB,
      OPERATIONS.MIX_ADD,
      OPERATIONS.MIX_SUB,
    ],
    s3: [OPERATIONS.MASTERING],
    s4: [OPERATIONS.MASTERING, OPERATIONS.MULTIPLY],
    s5: [OPERATIONS.MASTERING, OPERATIONS.MULTIPLY, OPERATIONS.DIVIDE],
    s6: [OPERATIONS.MASTERING, OPERATIONS.MULTIPLY, OPERATIONS.DIVIDE, OPERATIONS.DECIMAL],
    s7: [OPERATIONS.MULTIPLY, OPERATIONS.DECIMAL, OPERATIONS.MASTERING, OPERATIONS.DECIMALMUL, OPERATIONS.DIVIDE],
    s8: [
      OPERATIONS.DECIMALMUL,
      OPERATIONS.MULTIPLY,
      OPERATIONS.DIVIDE,
      OPERATIONS.BODMAS,
    ],
    s9: [OPERATIONS.MULTIPLY, OPERATIONS.DIVIDE, OPERATIONS.BODMAS, OPERATIONS.SQRT, OPERATIONS.PERCENT],
    s10: [
      OPERATIONS.FIVE_ADD,
      OPERATIONS.FIVE_SUB,
      OPERATIONS.TEN_ADD,
      OPERATIONS.TEN_SUB,
      OPERATIONS.MIX_ADD,
      OPERATIONS.MIX_SUB,
      OPERATIONS.MASTERING,
      OPERATIONS.MULTIPLY,
      OPERATIONS.DIVIDE,
      OPERATIONS.DECIMAL,
      OPERATIONS.DECIMALMUL,
      OPERATIONS.BODMAS,
      OPERATIONS.SQRT,
      OPERATIONS.PERCENT,
    ],
  },
};

/** Topics for exactly one catalog category + level (null when not configured). */
export function topicsForLevel(category, levelName) {
  const catKey = normKey(category);
  const levelKey = normKey(levelName);
  if (!catKey || !levelKey) return null;
  const topics = LEVEL_TOPIC_MAP[catKey]?.[levelKey];
  return topics?.length ? [...topics] : null;
}

function levelTopics(category, levelName) {
  return topicsForLevel(category, levelName) || [OPERATIONS.DIRECT_ADD];
}

/* ---------------- RANDOM RESOLVER ---------------- */

function resolveRandomTopic(){
const pool = [
OPERATIONS.DIRECT_ADD,
OPERATIONS.DIRECT_SUB,
OPERATIONS.FIVE_ADD,
OPERATIONS.FIVE_SUB,
OPERATIONS.TEN_ADD,
OPERATIONS.TEN_SUB,
OPERATIONS.MIX_ADD,
OPERATIONS.MIX_SUB,
OPERATIONS.MASTERING,
OPERATIONS.MULTIPLY,
OPERATIONS.DIVIDE,
OPERATIONS.DECIMAL,
OPERATIONS.BODMAS,
OPERATIONS.SQRT,
OPERATIONS.PERCENT
];

return rand(pool);
}

/* ---------------- Mastering ---------------- */

function buildMastering(rows = 4) {
    let numbers = [];
    let ops = [];
    let total = randInt(50, 99); // Start high to allow more subtractions
    numbers.push(total);

    for (let i = 1; i < rows; i++) {
        let num = randInt(10, 99);
        let op = Math.random() < 0.5 ? "+" : "-";

        if (op === "-" && total - num < 0) op = "+";

        if (op === "+") total += num;
        else total -= num;

        numbers.push(num);
        ops.push(op);
    }
    return { numbers, ops, total, type: "mastering" };
}

/*----------------Mutiplication Table----------------*/

function buildMultiplication() {
    let num1 = randInt(100, 999); // 3-digit
    let num2 = randInt(2, 9);     // Simple multiplier
    return {
        numbers: [num1, num2],
        ops: ["×"],
        total: num1 * num2,
        type: "mul"
    };
}

function buildDivision() {
    let quotient = randInt(10, 99); // The answer
    let divisor = randInt(2, 9);
    let dividend = quotient * divisor; // Work backward for no remainders
    return {
        numbers: [dividend, divisor],
        ops: ["÷"],
        total: quotient,
        type: "divi"
    };
}

/** Seniors S7–S10 use S5-style whole-number division (not decimal/fraction quotients). */
function isSeniorFractionLevel(category, levelName) {
  const catKey = normKey(category);
  const levelKey = normKey(levelName);
  return catKey === 'seniors' && ['s7', 's8', 's9', 's10'].includes(levelKey);
}


function buildDecimal() {
    // Generates numbers like 12.4 + 5.2
    let n1 = parseFloat((Math.random() * 50 + 10).toFixed(1));
    let n2 = parseFloat((Math.random() * 40 + 5).toFixed(1));
    return {
        numbers: [n1, n2],
        ops: ["+"],
        total: parseFloat((n1 + n2).toFixed(1)),
        type: "decimal"
    };
}

function buildDecimalmul() {
    // Generates numbers like 12.4 + 5.2
    let n1 = parseFloat((Math.random() * 50 + 10).toFixed(1));
    let n2 = randInt(2, 9);
    return {
        numbers: [n1, n2],
        ops: ["×"],
        total: parseFloat((n1 * n2).toFixed(1)),
        type: "decimalmul"
    };
}

function buildDecimaldivi() {
    // Work backward so the quotient is exact (no float rounding drift).
    // e.g. quotient 3.2 × divisor 4 → dividend 12.8
    const divisor = randInt(2, 9);
    const quotientTenths = randInt(11, 99); // 1.1 … 9.9
    const dividendTenths = quotientTenths * divisor;
    const dividend = dividendTenths / 10;
    const quotient = quotientTenths / 10;
    return {
        numbers: [dividend, divisor],
        ops: ["÷"],
        total: quotient,
        type: "decimaldivi"
    };
}

function buildPercent() {
    let percent = rand( [10, 20, 25, 50, 75] ); // Standard percentiles
    let base = randInt(1, 10) * 40; // Ensure results are often whole numbers
    return {
        numbers: [percent, base],
        ops: ["% of"],
        total: (percent / 100) * base,
        type: "percent"
    };
}

function buildBodmas(){

let a = randInt(2,15);
let b = randInt(2,15);

let op1 = Math.random() < 0.5 ? "+" : "-";

let bracketValue;

if(op1 === "+"){
bracketValue = a + b;
}else{

/* prevent negative inside bracket */

if(a < b){
[a,b] = [b,a];
}

bracketValue = a - b;
}

/* choose × or ÷ */

let op2 = Math.random() < 0.5 ? "×" : "÷";

let c;

/* ensure division gives whole number */

if(op2 === "÷"){

let divisors = [];

for(let i=2;i<=10;i++){
if(bracketValue % i === 0){
divisors.push(i);
}
}

if(divisors.length === 0){

/* fallback to multiplication */

op2 = "×";
c = randInt(2,5);

}else{

c = divisors[Math.floor(Math.random()*divisors.length)];

}

}else{

c = randInt(2,5);

}

let total;

if(op2 === "×"){
total = bracketValue * c;
}else{
total = bracketValue / c;
}

return {

numbers:[a,b,c],
ops:[op1,op2],
total:total,
type:"bodmas"

};

}

function buildSqrt() {
    let perfectSquares = [];
    
    // Generate squares from 1 to 31
    for (let i = 1; i <= 31; i++) {
        perfectSquares.push(i * i);
    }

    let num = rand(perfectSquares);

    return {
        numbers: [num],
        ops: ["√"],
        total: Math.sqrt(num),
        type: "sqrt"
    };
}

/* ---------------- BUILD PROBLEM ---------------- */

function buildProblem(rows, topics, category, levelName, q){

let attempts = 0;
const catKey = normKey(category);
const levelKey = normKey(levelName);

while(attempts < 150){
attempts++;

/* â­ STAR LEVEL 1 EXCEPTION */


let tens, ones;

if(catKey === "star juniors" && levelKey === "sj1"){

// â­ First 10 questions â†’ single digit
if(q <= 10){
    tens = 0;
    ones = randInt(1,4);
}
else if(q <= 15){
    tens = randInt(1,4);
    ones = randInt(1,4);
}

// â­ Questions 16â€“25 â†’ normal star numbers
else{
    tens = randInt(1,8);
    ones = randInt(1,9);
}

}else{

// Normal generator
tens = Math.floor(Math.random()*8)+1;
ones = Math.floor(Math.random()*9)+1;

}

let curOnes=ones;
let curTens=tens;

let numbers=[tens*10+ones];
let ops=[];
let total=numbers[0];

let valid=true;

for(let r=1;r<rows;r++){

let topic = rand(topics);

if(topic === OPERATIONS.RANDOM){
topic = resolveRandomTopic();
}

// HARD EXIT OPERATIONS (non-digit systems)
if(topic === OPERATIONS.MASTERING){
return buildMastering(rows);
}

if(topic === OPERATIONS.MULTIPLY){
return buildMultiplication();
}

if(topic === OPERATIONS.DIVIDE){
return buildDivision();
}

if(topic === OPERATIONS.DECIMAL){
return buildDecimal();
}

if(topic === OPERATIONS.DECIMALMUL){
return buildDecimalmul();
}

if(topic === OPERATIONS.DECIMALDIVI){
if(isSeniorFractionLevel(category, levelName)){
return buildDivision();
}
return buildDecimaldivi();
}

if(topic === OPERATIONS.SQRT){
return buildSqrt();
}

if(topic === OPERATIONS.BODMAS){
return buildBodmas();
}

if(topic === OPERATIONS.PERCENT){
return buildPercent();
}


let op=topicOperation(topic);

let o=onesDigit(curOnes,topic);
let t;

// â­ Star Level 1 has no tens column
if(catKey === "star juniors" && levelKey === "sj1"){
    t = 0;
}else{
    t = tensDigit(curTens,op,topic);
}

if(o==null || t==null){
valid=false;
break;
}

let num=t*10+o;

numbers.push(num);
ops.push(op);

if(op === "+") total += num;
else{
total -= num;
if(total < 0){
valid=false;
break;
}
}

// digit logic
let onesCalc = op === "+" ? curOnes + o : curOnes - o;
let carry = 0;

if(onesCalc >= 10){
carry = 1;
onesCalc -= 10;
}else if(onesCalc < 0){
carry = -1;
onesCalc += 10;
}

let tensCalc = op === "+" ? curTens + t + carry : curTens - t + carry;

if(tensCalc > 9 || tensCalc < 0){
valid=false;
break;
}

curOnes = onesCalc;
curTens = tensCalc;

}

if(valid) return {numbers,ops,total};

}

throw new Error("Problem generation failed (rules too strict)");
}

export function generateQuestionSet(category, levelName, count = 25) {
  const topics = topicsForLevel(category, levelName);
  if (!topics?.length) {
    throw new Error(`No practice questions configured for ${category} · ${levelName}`);
  }
  const questions = [];
  const catKey = normKey(category);
  const levelKey = normKey(levelName);

  for (let q = 1; q <= count; q++) {
    let problem;

    if (catKey === 'seniors' && levelKey === 's4' && Math.random() < 0.5) {
      problem = buildMultiplication();
    } else {
      let rows;
      if (q <= 5) rows = 2;
      else if (q <= 15) rows = 3;
      else rows = 4;
      problem = buildProblem(rows, topics, category, levelName, q);
    }

    questions.push({
      index: q,
      type: problem.type || 'standard',
      numbers: problem.numbers,
      ops: problem.ops || [],
      total: problem.total,
    });
  }

  return questions;
}
