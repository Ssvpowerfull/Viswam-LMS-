import fs from "node:fs/promises";
import { Presentation, PresentationFile } from "@oai/artifact-tool";

const OUT = "E:/Vishwam LMS/deliverables/Amenity Forge - Sales Leadership Partnership.pptx";
const PRE = "E:/Vishwam LMS/deliverables/amenity-forge-build/rendered";
const p = Presentation.create({ slideSize: { width: 1280, height: 720 } });
const C = { bg:"#F7F4EE", ink:"#252726", muted:"#6E706C", copper:"#B56F43", pale:"#E9DED2", green:"#46685A", white:"#FFFDF9", line:"#D8D3CA" };

function shape(slide, geometry, x,y,w,h, fill="none", line="none", radius){
  return slide.shapes.add({ geometry, position:{left:x,top:y,width:w,height:h}, fill, line:{style:"solid",fill:line,width:line==="none"?0:1}, ...(radius?{borderRadius:radius}:{}) });
}
function txt(slide, text, x,y,w,h, size=24, color=C.ink, bold=false, align="left"){
  const s=shape(slide,"textbox",x,y,w,h); s.text=text; s.text.style={fontFamily:"Aptos",fontSize:size,color,bold,alignment:align,verticalAlignment:"middle"}; return s;
}
function line(slide,x,y,w,h=2,color=C.copper){ return shape(slide,"rect",x,y,w,h,color,color); }
function base(n,title,kicker){
  const s=p.slides.add(); s.background.fill=C.bg;
  txt(s,kicker.toUpperCase(),72,42,420,24,13,C.copper,true);
  txt(s,title,72,76,1080,64,40,C.ink,true);
  txt(s,String(n).padStart(2,"0"),1160,45,48,24,13,C.muted,true,"right");
  line(s,72,674,1136,1,C.line); txt(s,"AMENITY FORGE  /  PARTNERSHIP PROPOSAL",72,682,500,18,10,C.muted,true);
  return s;
}
function circle(slide,x,y,d,fill,text,label){ shape(slide,"ellipse",x,y,d,d,fill,fill); txt(slide,text,x,y+28,d,44,28,C.white,true,"center"); if(label) txt(slide,label,x-18,y+d+12,d+36,30,15,C.ink,true,"center"); }

// 1
{
 const s=p.slides.add(); s.background.fill=C.bg;
 txt(s,"AMENITY FORGE",72,48,300,28,14,C.copper,true); txt(s,"PARTNERSHIP PROPOSAL",994,48,214,28,12,C.muted,true,"right");
 txt(s,"Let’s Build the\nRevenue Engine Together",72,135,690,150,54,C.ink,true);
 txt(s,"A Sales Leadership Partnership with Amenity Forge",72,305,670,36,23,C.copper,true);
 txt(s,"Amenity Forge is building a scalable technology business. We’re looking for a partner who can take opportunities from first conversation to signed deal — and participate directly in the value created.",72,382,655,112,20,C.muted,false);
 line(s,72,548,330,3,C.copper); txt(s,"OPPORTUNITY  →  LEADERSHIP  →  SHARED VALUE",72,568,600,28,14,C.ink,true);
 // partnership growth visual
 line(s,820,476,255,3,C.pale); line(s,946,350,3,128,C.pale);
 circle(s,785,438,76,C.ink,"AF"); circle(s,1040,438,76,C.green,"SL"); circle(s,912,312,76,C.copper,"↑");
 txt(s,"Technology",760,530,126,24,14,C.muted,true,"center"); txt(s,"Revenue",1017,530,126,24,14,C.muted,true,"center"); txt(s,"Growth",888,402,126,24,14,C.muted,true,"center");
}

// 2
{
 const s=base(2,"Not a Referral. A Revenue Partnership.","Why this partnership");
 txt(s,"This is full-cycle sales leadership — not a hand-off after an introduction.",72,154,900,34,21,C.muted);
 const items=[ ["01","Identify","Bring qualified opportunities"],["02","Lead","Own conversations, negotiation and follow-up"],["03","Close","Drive each opportunity to signed business"] ];
 items.forEach((a,i)=>{ const x=72+i*380; txt(s,a[0],x,244,54,32,16,C.copper,true); line(s,x,286,330,2,i===2?C.copper:C.line); txt(s,a[1],x,312,330,38,28,C.ink,true); txt(s,a[2],x,365,310,62,18,C.muted); });
 shape(s,"roundRect",72,500,1136,110,C.ink,C.ink,"rounded-xl"); txt(s,"You become part of the sales leadership function — and stay involved until the deal is closed.",110,522,1060,66,25,C.white,true,"center");
}

// 3
{
 const s=base(3,"Sales Leadership Partner","The role");
 const stages=["Lead","Qualification","Discovery","Proposal","Negotiation","Closure"];
 for(let i=0;i<stages.length-1;i++) line(s,157+i*190,249,116,3,C.line);
 stages.forEach((v,i)=>{ const x=88+i*190; circle(s,x,216,68,i===5?C.copper:(i===0?C.green:C.ink),String(i+1)); txt(s,v,x-28,298,124,28,15,C.ink,true,"center"); });
 const duties=["Build relationships","Understand requirements","Coordinate with Amenity Forge","Lead commercial discussions","Maintain engagement","Drive negotiations","Close the opportunity"];
 duties.forEach((v,i)=>{ const row=i<4?0:1, col=row===0?i:i-4; const x=72+col*(row===0?284:378), y=390+row*76; line(s,x,y+15,22,3,C.copper); txt(s,v,x+34,y,230+(row?70:0),34,16,C.muted,true); });
 txt(s,"SUCCESS = CLOSED BUSINESS",72,578,380,32,24,C.copper,true); txt(s,"Not activity.",458,578,220,32,24,C.ink,true);
}

// 4
{
 const s=base(4,"Shared Success. Shared Upside.","The economic model");
 txt(s,"REVENUE",72,185,280,54,30,C.ink,true,"center"); txt(s,"−",356,185,50,54,32,C.copper,true,"center"); txt(s,"AGREED EXPENSES",410,185,350,54,30,C.ink,true,"center"); txt(s,"=",765,185,50,54,32,C.copper,true,"center"); txt(s,"PROFIT",820,185,280,54,30,C.green,true,"center");
 line(s,72,252,1028,2,C.line);
 circle(s,180,316,154,C.ink,"33.33%","INVESTORS"); circle(s,563,316,154,C.copper,"33.33%","SALES LEADERSHIP"); circle(s,946,316,154,C.green,"33.33%","AMENITY FORGE");
 line(s,334,392,229,3,C.pale); line(s,717,392,229,3,C.pale);
 txt(s,"When the business wins, everyone participating in value creation wins.",170,578,940,34,23,C.ink,true,"center");
}

// 5
{
 const s=base(5,"What This Could Look Like","A real example");
 txt(s,"₹10,00,000",72,176,310,60,40,C.ink,true); txt(s,"CLIENT REVENUE",72,239,310,24,13,C.muted,true);
 txt(s,"− ₹4,00,000",430,176,310,60,40,C.muted,true); txt(s,"AGREED PROJECT EXPENSES",430,239,310,24,13,C.muted,true);
 txt(s,"= ₹6,00,000",798,176,410,60,40,C.green,true); txt(s,"NET PROFIT",798,239,310,24,13,C.muted,true);
 shape(s,"roundRect",72,318,1136,184,C.white,C.line,"rounded-xl");
 const vals=[["INVESTORS","₹2,00,000",C.ink],["SALES LEADERSHIP PARTNER","₹2,00,000",C.copper],["AMENITY FORGE","₹2,00,000",C.green]];
 vals.forEach((v,i)=>{ const x=102+i*365; if(i) line(s,x-28,351,1,114,C.line); txt(s,v[0],x,346,315,28,13,C.muted,true,"center"); txt(s,v[1],x,397,315,54,31,v[2],true,"center"); });
 txt(s,"Figures are illustrative. Actual economics depend on the project and agreed expenses.",72,550,780,26,14,C.muted);
}

// 6
{
 const s=base(6,"Why This Model Is Attractive","Your upside");
 const pts=[["No fixed sales ceiling","Your upside grows with the business you close."],["Direct participation in profit","You participate in the economics of successful deals."],["Ownership of the sales journey","You lead from opportunity creation through closure."],["Long-term partnership potential","Strong performance can create a larger, deeper role."]];
 pts.forEach((v,i)=>{ const x=72+(i%2)*568,y=176+Math.floor(i/2)*178; txt(s,"0"+(i+1),x,y,58,34,16,C.copper,true); txt(s,v[0],x+72,y-2,450,40,25,C.ink,true); txt(s,v[1],x+72,y+52,430,56,17,C.muted); line(s,x,y+132,500,1,C.line); });
 shape(s,"roundRect",72,555,1136,68,C.pale,C.pale,"rounded-lg"); txt(s,"We reward revenue creation — not simply lead generation.",100,571,1080,36,24,C.ink,true,"center");
}

// 7
{
 const s=base(7,"Let’s Build This Together","The proposal");
 const cols=[["INVESTORS","Capital & financial support",C.ink],["SALES LEADERSHIP PARTNER","Revenue generation & deal closure",C.copper],["AMENITY FORGE","Technology, delivery & execution",C.green]];
 cols.forEach((v,i)=>{ const x=72+i*379; line(s,x,192,330,5,v[2]); txt(s,v[0],x,220,330,48,20,v[2],true); txt(s,v[1],x,282,310,62,18,C.muted); });
 txt(s,"Three functions. One objective.",72,400,1136,42,34,C.ink,true,"center"); txt(s,"Sustainable, profitable growth.",72,447,1136,42,34,C.copper,true,"center");
 shape(s,"roundRect",155,532,970,82,C.ink,C.ink,"rounded-xl"); txt(s,"If you bring the opportunity and help close it, you participate directly in the profit it creates.",190,548,900,48,21,C.white,true,"center");
}

await fs.mkdir(PRE,{recursive:true});
for (const [i,s] of p.slides.items.entries()) {
 const blob=await p.export({slide:s,format:"png",scale:1}); await fs.writeFile(`${PRE}/slide-${i+1}.png`,new Uint8Array(await blob.arrayBuffer()));
 const lay=await s.export({format:"layout"}); await fs.writeFile(`${PRE}/slide-${i+1}.layout.json`,await lay.text());
}
const pptx=await PresentationFile.exportPptx(p); await pptx.save(OUT);
console.log(OUT);
