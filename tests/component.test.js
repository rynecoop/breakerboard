import test from "node:test";
import assert from "node:assert/strict";
import {sample} from "../demo/sample.js";
import {allFixtures,panelCircuits,rawCircuits,newBreaker,needsVerification,validate} from "../custom_components/breakerboard/frontend/core.js";

const registry=new Map();
globalThis.customElements={get:key=>registry.get(key),define:(key,c)=>registry.set(key,c)};
globalThis.window={customCards:[]};
globalThis.HTMLElement=class{
  attachShadow(){this.shadowRoot={addEventListener(){},querySelectorAll(){return[];},querySelector(s){return s==="dialog"?{scrollTop:0,close(){},querySelector(){return null;}}:null;}};}
};
await import("../custom_components/breakerboard/frontend/breakerboard.js");
function app(){
  const a=new (registry.get("breakerboard-panel"))();
  a.doc=structuredClone(sample);a.panelId=a.doc.panels[0].id;a.canEdit=true;
  a.openDialog=(html)=>{a.markup=html;};a.render=()=>{a.rendered=(a.rendered||0)+1;};
  return a;
}

test("panel markup renders one breaker with four handles and three circuit buttons",()=>{
  const a=app(), b=newBreaker(20,"quad");b.id="test-quad";b.part_number="QC-50";
  const c=(id,handles,amps)=>({id,handles,amps,name:id,notes:"",verified:"",fixtures:[]});
  b.circuits=[c("lights",[0],15),c("oven",[1,2],50),c("spare",[3],15)];
  a.selectedPanel.breakers.push(b);
  const html=a.slot(20);
  assert.equal((html.match(/class="physical-handle /g)||[]).length,4);
  assert.equal((html.match(/class="breaker circuit-button/g)||[]).length,3);
  assert.equal((html.match(/class="physical-body"/g)||[]).length,1);
  assert.match(html,/Circuit 20B\/22A: oven/);assert.equal(a.slot(22),"");
  a.breakerDialog(b);assert.match(a.markup,/QC-50/);assert.match(a.markup,/aria-label="Circuit name for 20B\/22A" value="oven"/);assert.match(a.markup,/aria-label="Amps for 20B\/22A" value="50"/);
  a.circuitDialog(panelCircuits(a.selectedPanel).find(c=>c.id==="oven"));
  assert.match(a.markup,/Assigned handles/);assert.match(a.markup,/value="1,2"/);
});
test("area registry rename redraws read-only view but leaves open editor intact",()=>{
  const a=app(), f=allFixtures(a.doc)[0], c=rawCircuits(a.selectedPanel)[0], date=c.verified;
  f.area_id="kitchen";a.hass={areas:{kitchen:{name:"Kitchen"}}};
  const before=a.rendered;a.circuitDialog(panelCircuits(a.selectedPanel)[0]);
  assert.match(a.markup,/Kitchen/);
  a.hass={areas:{kitchen:{name:"New kitchen"},other:{name:"Kitchen"}}};
  assert.equal(a.rendered,before);assert.equal(a.editor.value.fixtures[0].room,"Kitchen");
  a.closeDialog();assert.equal(f.room,"New kitchen");assert.equal(f.area_id,"kitchen");assert.equal(c.verified,date);
  a.hass={areas:{kitchen:{name:"Renamed again"}}};assert.equal(f.room,"Renamed again");
});

test("ties join each multi-handle circuit, including the outer pair of a quad",()=>{
  const a=app(), c=(id,handles)=>({id,handles,amps:20,name:id,notes:"",verified:"",fixtures:[]});
  const ties=(type,span,...circuits)=>(a.drawBreaker({...newBreaker(20,type,span),circuits}).match(/class="tie [a-z]*"/g)||[]).map(x=>x.slice(11,-1));
  assert.deepEqual(ties("standard",3,c("pump",[0,1,2])),["",""]);
  assert.deepEqual(ties("tandem",1,c("one",[0]),c("two",[1])),[]);
  assert.deepEqual(ties("quad",2,c("outer",[0,3]),c("inner",[1,2])),["around",""]);
});
test("breaker and circuit guide shows once in the sidebar page, not in dashboard cards",()=>{
  const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  try {
    const make=tag=>{const a=app();a.tagName=tag;return a;};
    assert.equal(make("BREAKERBOARD-PANEL").guideOpen,true);assert.equal(make("BREAKERBOARD-CARD").guideOpen,false);
    store.set("breakerboard-breaker-circuit-guide","seen");
    assert.equal(make("BREAKERBOARD-PANEL").guideOpen,false);
  } finally { delete globalThis.localStorage; }
});
test("editing hardware notes before expanding a breaker preserves covered hardware's notes",()=>{
  const a=app(), p=a.selectedPanel;
  const first={...newBreaker(20,"tandem"),id:"t-first",part_number:"A",notes:"Original"};
  const second={...newBreaker(22,"tandem"),id:"t-second",part_number:"B",notes:"Neighbor hardware notes"};
  p.breakers.push(first,second);
  a.editor={type:"breaker",saved:true,source:structuredClone(first),shape:{type:"quad",span:2,slot:20,ties:{}},edits:{},extras:[],fields:{notes:"Updated source notes",part_number:"A-new"}};
  a.arrange();
  assert.match(a.editor.value.notes,/Neighbor hardware notes/);
  assert.match(a.editor.value.notes,/Part number recorded in 22: B/);
  assert.equal(a.editor.value.part_number,"A-new");
  assert.equal(a.editor.value.notes,"Updated source notes\nPart number recorded in 22: B\nNeighbor hardware notes");
  a.editor.shape={type:"tandem",span:1,slot:20,ties:{}};
  a.arrange();
  assert.equal(a.editor.value.notes,"Updated source notes");
  assert.equal(a.editor.plan.others.find(b=>b.id===second.id).notes,"Neighbor hardware notes");
  a.editor.shape={type:"quad",span:2,slot:20,ties:{}};
  a.arrange();
  assert.equal(a.editor.value.notes,"Updated source notes\nPart number recorded in 22: B\nNeighbor hardware notes");
});


test("declining a mismatched rating confirmation does not commit the draft", async ()=>{
  const a=app(), p=a.selectedPanel;
  const first={...newBreaker(20,"quad",2),id:"test-conflict",circuits:[
    {id:"r50",handles:[1],name:"Oven",amps:50,notes:"",verified:"",fixtures:[]},
    {id:"r40",handles:[2],name:"Oven",amps:40,notes:"",verified:"",fixtures:[]}
  ]};
  p.breakers.push(first);
  a.editor={type:"breaker",saved:true,source:structuredClone(first),savedIds:["r50","r40"],shape:{type:"quad",span:2,slot:20,ties:{inner:true}},edits:{},extras:[],fields:{}};
  a.arrange();a.readBreakerForm=()=>{};
  const before=structuredClone(a.doc);let commits=0;
  a.commit=async candidate=>{commits++;a.doc=candidate;return true;};
  const original=globalThis.confirm;
  try {
    globalThis.confirm=msg=>{assert.match(msg,/50A/);assert.match(msg,/40A/);return false;};
    assert.equal(await a.saveBreaker(),false);
    assert.equal(commits,0);assert.deepEqual(a.doc,before);
    globalThis.confirm=()=>true;
    assert.equal(await a.saveBreaker(),true);assert.equal(commits,1);
    const result=a.selectedPanel.breakers.find(b=>b.id===first.id).circuits[0];
    assert.match(result.notes,/50A/);assert.match(result.notes,/40A/);
  } finally {globalThis.confirm=original;}
});

function verifiedBreakerEditor(t, type="tandem") {
  const a=app(), b=newBreaker(20,type), date="2026-12-01";
  const circuit=(id,handles)=>({id,handles,name:id,amps:15,notes:"Circuit notes",verified:date,
    fixtures:[{id:`fixture-${id}`,room:"Kitchen",name:"Outlet",kind:"outlet",notes:"",area_id:"kitchen",entity_id:"switch.test"}],
    power_entity_id:"sensor.test_power"});
  b.circuits=[circuit("verified-a",[0]),circuit("verified-b",type==="quad"?[2]:[1])];
  a.selectedPanel.breakers.push(b);
  a.breakerDialog(b);
  // Use the real readBreakerForm and saveBreaker with a minimal FormData adapter.
  const form=new Map(), query=a.shadowRoot.querySelector.bind(a.shadowRoot), original=globalThis.FormData;
  a.shadowRoot.querySelector=s=>s==="#breaker-form"?form:query(s);
  globalThis.FormData=class {constructor(source){assert.equal(source,form);}get(key){return form.get(key)??null;}};
  t.after(()=>{globalThis.FormData=original;});
  const fill=()=>{
    form.clear();
    a.editor.value.circuits.forEach((c,i)=>{form.set(`name-${i}`,c.name);form.set(`amps-${i}`,String(c.amps));});
    form.set("part_number",a.editor.fields.part_number??a.editor.source.part_number);
    form.set("breaker_notes",a.editor.fields.notes??a.editor.source.notes);
  };
  fill();
  a.commit=async candidate=>{a.doc=validate(candidate);return true;};
  return {a,b,date,form,fill};
}

for(const [description,changes] of [
  ["name only",{"name-0":"Renamed circuit"}],
  ["amperage only",{"amps-0":"60"}],
  ["name and amperage",{"name-0":"Renamed circuit","amps-0":"60"}],
]) test(`breaker editor clears verification for ${description} on save`,async t=>{
  const {a,b,date,form}=verifiedBreakerEditor(t), before=structuredClone(b.circuits[0]);
  for(const [key,value] of Object.entries(changes)) form.set(key,value);
  assert.equal(await a.saveBreaker(),true);
  const result=rawCircuits(a.selectedPanel).find(c=>c.id===before.id);
  assert.deepEqual(result,{...before,name:changes["name-0"]??before.name,
    amps:Number(changes["amps-0"]??before.amps),verified:""});
  assert.equal(rawCircuits(a.selectedPanel).find(c=>c.id==="verified-b").verified,date);
  assert.ok(needsVerification(a.selectedPanel).some(c=>c.id===before.id));
  assert.equal(b.circuits[0].verified,date,"the saved source is not mutated by the draft");
});

test("name and amps edits stay unverified after arranging and splitting a breaker",async t=>{
  const {a,date,form,fill}=verifiedBreakerEditor(t,"quad");
  form.set("name-2","Edited lower circuit");form.set("amps-2","60");
  a.readBreakerForm();
  assert.equal(a.editor.value.circuits.find(c=>c.id==="verified-b").verified,"");
  a.editor.shape={type:"tandem",span:1,slot:20,ties:{}};
  a.arrange();fill();
  assert.equal(a.editor.plan.split[0].circuits.find(c=>c.id==="verified-b").verified,"");
  assert.equal(a.editor.value.circuits.find(c=>c.id==="verified-a").verified,date);
  a.editor.shape={type:"quad",span:2,slot:20,ties:{}};
  a.arrange();fill();
  assert.equal(a.editor.value.circuits.find(c=>c.id==="verified-b").verified,"");
  assert.match(a.breakerChanges().join(" "),/Edited lower circuit.*need checking again/);
  a.editor.shape={type:"tandem",span:1,slot:20,ties:{}};
  a.arrange();fill();
  assert.equal(await a.saveBreaker(),true);
  const saved=rawCircuits(a.selectedPanel).find(c=>c.id==="verified-b");
  assert.equal(saved.verified,"");
  assert.equal(saved.name,"Edited lower circuit");
  assert.equal(saved.amps,60);
  assert.equal(rawCircuits(a.selectedPanel).find(c=>c.id==="verified-a").verified,date);
});

test("unchanged labels and hardware-only edits keep verification dates",async t=>{
  const {a,date,form}=verifiedBreakerEditor(t);
  form.set("amps-0","015"); // Same numeric rating.
  form.set("part_number","NEW-PART");form.set("breaker_notes","Hardware only");
  assert.equal(await a.saveBreaker(),true);
  const saved=a.selectedPanel.breakers.find(b=>b.slot===20);
  assert.equal(saved.part_number,"NEW-PART");assert.equal(saved.notes,"Hardware only");
  assert.deepEqual(saved.circuits.map(c=>c.verified),[date,date]);
});

test("discarding an edited breaker does not clear saved verification",t=>{
  const {a,b,date,form}=verifiedBreakerEditor(t);
  form.set("name-0","Discard this");a.readBreakerForm();
  assert.equal(a.editor.value.circuits[0].verified,"");
  a.closeDialog();
  assert.equal(b.circuits[0].name,"verified-a");
  assert.equal(b.circuits[0].verified,date);
});
