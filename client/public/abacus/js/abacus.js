(function () {

const RODS=13;
const BEAD_H=24;
const BAR_TOP=52;
const DESIGN_ROD_H=250;

function barTopForRod(rodHeight){
return Math.round(rodHeight*(BAR_TOP/DESIGN_ROD_H));
}

function beadHeightForRod(rodHeight){
return Math.max(12,Math.round(rodHeight*(BEAD_H/DESIGN_ROD_H)));
}

function updateHeaven(s){
const rod=s.up.parentElement;
const rodHeight=rod.offsetHeight;
if(rodHeight<=0) return;
const beadH=beadHeightForRod(rodHeight);
s.up.style.height=beadH+"px";
const barTop=barTopForRod(rodHeight);
s.up.style.top=s.h?(barTop-beadH)+"px":"0px";
}

function relayoutAbacus(){
states.forEach(s=>{
updateEarth(s);
updateHeaven(s);
});
syncRodValuesLayout();
}

let abacusEl=null;
let rowEl=null;
let totalBoxEl=null;
let rodValuesResizeObserver=null;

const states=[];

function syncRodValuesLayout(){
if(!abacusEl || !rowEl) return;
const width=abacusEl.getBoundingClientRect().width;
if(width>0) rowEl.style.width=`${width}px`;
}

function attachRodValuesLayoutSync(){
syncRodValuesLayout();
if(typeof ResizeObserver==="undefined" || !abacusEl) return;
if(rodValuesResizeObserver) rodValuesResizeObserver.disconnect();
rodValuesResizeObserver=new ResizeObserver(()=>relayoutAbacus());
rodValuesResizeObserver.observe(abacusEl);
}

function bindElements(){
abacusEl=document.getElementById("abacus");
rowEl=document.getElementById("rodValuesRow");
totalBoxEl=document.getElementById("totalValue");
}

function rodValue(s){
return (s.h?5:0)+s.e;
}

function updateTotal(){

if(!totalBoxEl) return;

let v = states.map(rodValue).join("").replace(/^0+/,"") || "0";

totalBoxEl.innerText = v;

let ansBox = document.getElementById("currentAnswer");

if(ansBox){
ansBox.value = v;
}

}

function updateEarth(s){

    const rod = s.eb[0].parentElement;
    const rodHeight = rod.offsetHeight;
    if(rodHeight<=0) return;

    const beadH = beadHeightForRod(rodHeight);
    const barTop = barTopForRod(rodHeight);
    const BOTTOM_START = rodHeight - (4 * beadH);
    const ACTIVE_START = barTop + 2;

    for(let i=0;i<4;i++){
        s.eb[i].style.height = beadH + "px";
        s.eb[i].style.top = (BOTTOM_START + i * beadH) + "px";
    }

    for(let i=0;i<s.e;i++){
        s.eb[i].style.top = (ACTIVE_START + i * beadH) + "px";
    }

}

function createRod(i){

if(!abacusEl || !rowEl) return;

let rod=document.createElement("div");
rod.className="rod";

let line=document.createElement("div");
line.className="rod-line";
rod.appendChild(line);

/* Unit dots every 3 rods from the ones place (rightmost). */
if((RODS-1-i)%3===0){
let dot=document.createElement("div");
dot.className="unit-dot";
rod.appendChild(dot);
}

let bar=document.createElement("div");
bar.className="unit-bar";
rod.appendChild(bar);

let up=document.createElement("div");
up.className="bead upper-bead";
up.style.top="0px";
rod.appendChild(up);

let eb=[];
for(let j=0;j<4;j++){
let b=document.createElement("div");
b.className="bead earth-bead";
b.style.top="0px";
rod.appendChild(b);
eb.push(b);
}

let box=document.createElement("div");
box.className="rod-value-box";
box.innerText="0";
rowEl.appendChild(box);

let s={h:false,e:0,up,eb,box};

window.AbacusBeadCursor?.bindBead(up);

up.onclick=()=>{
const wasActive=s.h;
window.AbacusBeadCursor?.feedback(wasActive?"down":"up");
s.h=!s.h;
updateHeaven(s);
box.innerText=rodValue(s);
updateTotal();
};

eb.forEach((b,idx)=>{
window.AbacusBeadCursor?.bindBead(b);
b.onclick=()=>{
const wasActive=idx<s.e;
window.AbacusBeadCursor?.feedback(wasActive?"down":"up");
if(idx<s.e)s.e=idx;
else s.e=idx+1;
updateEarth(s);
box.innerText=rodValue(s);
updateTotal();
};
});

states.push(s);
abacusEl.appendChild(rod);
updateEarth(s);
updateHeaven(s);

}

function getAbacusValue(){

let v = states.map(rodValue).join("").replace(/^0+/,"") || "0";

return parseInt(v);

}

function clearAbacus(){
states.forEach(s=>{
s.h=false;
s.e=0;
updateHeaven(s);
updateEarth(s);
s.box.innerText="0";
});
updateTotal();
}

function initAbacusBoard(){
bindElements();
if(!abacusEl || !rowEl) return;

abacusEl.innerHTML="";
rowEl.innerHTML="";
states.length=0;

for(let i=0;i<RODS;i++) createRod(i);
window.AbacusBeadCursor?.resetBoardBinding?.();
window.AbacusBeadCursor?.bindBoard(abacusEl);
attachRodValuesLayoutSync();
requestAnimationFrame(()=>relayoutAbacus());
updateTotal();
}

window.initAbacusBoard = initAbacusBoard;
window.clearAbacus = clearAbacus;
window.getAbacusValue = getAbacusValue;

})();
