import test from "node:test";
import assert from "node:assert/strict";
import {arrangeBreaker,newBreaker} from "../custom_components/breakerboard/frontend/core.js";
const c=(id,handles,amps=15)=>({id,handles,name:"Oven",amps,notes:"",verified:"2026-12-26",fixtures:[]});
const b=(id,slot,type,span,circuits,notes="",part_number="")=>({id,slot,type,span,circuits,notes,part_number});
test("a joined same-name circuit must preserve the second recorded rating",()=>{
  const source=b("q",6,"quad",2,[c("a",[1],50),c("z",[2],40)]);
  const r=arrangeBreaker({spaces:30,breakers:[source]},source,{type:"quad",span:2,slot:6,ties:{inner:true}});
  const merged=r.breaker.circuits.find(c=>c.id==="a");
  assert.match(merged.notes,/40A/);
  assert.match(merged.notes,/50A/);
  assert.deepEqual(r.ratingConflicts[0].records.map(x=>x.amps),[50,40]);
  const reconciled=arrangeBreaker({spaces:30,breakers:[source]},source,{type:"quad",span:2,slot:6,ties:{inner:true}},{edits:{a:{amps:40}}});
  assert.match(reconciled.breaker.circuits.find(c=>c.id==="a").notes,/50A/);
  assert.ok(reconciled.ratingConflicts.length);
});
test("new, unsaved circuits outside a changed shape must not silently disappear",()=>{
  const source=b("q",6,"quad",2,[]);
  const extra={c:c("new",[3],20),spots:[[8,1]]};
  const before=structuredClone(extra);
  assert.throws(()=>arrangeBreaker({spaces:30,breakers:[]},source,{type:"tandem",span:1,slot:6},{extras:[extra]}),/draft|circuit|label/i);
  assert.deepEqual(extra,before);
  assert.equal(arrangeBreaker({spaces:30,breakers:[]},source,{type:"quad",span:2,slot:6},{extras:[extra]}).breaker.circuits.find(c=>c.id==="new").name,"Oven");
  extra.c.name="";extra.c.amps="";
  assert.doesNotThrow(()=>arrangeBreaker({spaces:30,breakers:[]},source,{type:"tandem",span:1,slot:6},{extras:[extra]}));
});
