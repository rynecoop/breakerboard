import test from "node:test";
import assert from "node:assert/strict";
import {legacySample,sample} from "../demo/sample.js";
import {allFixtures,areaFor,areaRooms,copyFixture,freeHandles,handleLabel,label,migrate,newBreaker,newCircuit,panelCircuits,printHTML,putCircuit,rawCircuits,validate,arrangeBreaker,breakerStarts,finishBreaker} from "../custom_components/breakerboard/frontend/core.js";
import {makeBackup,parseBackup} from "../custom_components/breakerboard/frontend/media.js";

const doc=()=>structuredClone(sample);
const quad=()=>({id:"quad-20",slot:20,type:"quad",span:2,part_number:"Q-TEST",notes:"Recorded hardware",circuits:[
  {id:"q1",handles:[0],name:"Kitchen lights",amps:15,notes:"",verified:"2026-12-26",fixtures:[]},
  {id:"q2",handles:[1,2],name:"Oven",amps:50,notes:"",verified:"2026-12-26",fixtures:[{id:"qf",room:"Kitchen",area_id:"kitchen",name:"Oven",kind:"appliance",notes:"",photo_id:"a".repeat(64)}],power_entity_id:"sensor.oven_power"},
  {id:"q3",handles:[3],name:"Spare circuit",amps:15,notes:"",verified:"",fixtures:[]}
]});

test("v2 migration groups tandem halves without changing circuit IDs, fixtures or links",()=>{
  const old=structuredClone(legacySample), original=structuredClone(old);
  old.panels[0].circuits[0].fixtures[0].area_id="kitchen";
  original.panels[0].circuits[0].fixtures[0].area_id="kitchen";
  const d=migrate(old,{kitchen:"Renamed"}), p=d.panels[0];
  assert.equal(d.schema_version,3);assert.deepEqual(old,original);
  assert.equal(p.breakers.filter(b=>b.type==="tandem").length,1);
  const b=p.breakers.find(b=>b.type==="tandem");
  assert.deepEqual(b.circuits.map(c=>[c.id,c.handles]),[["c-29a",[0]],["c-29b",[1]]]);
  assert.equal(rawCircuits(p).length,old.panels[0].circuits.length);
  for(const c of old.panels[0].circuits) {
    const {slot,poles,tandem,...data}=c, migrated=rawCircuits(p).find(x=>x.id===c.id), {handles,...after}=migrated;
    assert.deepEqual(after,data);
  }
  assert.equal(allFixtures(d)[0].room,"Kitchen");
  assert.equal(allFixtures(d)[0].area_id,"kitchen");
});
test("a lone tandem half migrates as one physical tandem, with its other handle free",()=>{
  const old=structuredClone(legacySample);
  old.panels[0].circuits=old.panels[0].circuits.filter(c=>c.id!=="c-29a");
  const b=migrate(old).panels[0].breakers.find(b=>b.type==="tandem");
  assert.deepEqual(b.circuits[0].handles,[1]);assert.deepEqual(freeHandles(b),[[0]]);
});
test("quad maps tied inner handles to one circuit; print and backup preserve actual positions",()=>{
  const d=doc();d.panels[0].breakers.push(quad());validate(d);
  const b=d.panels[0].breakers.at(-1), c=panelCircuits(d.panels[0]).find(c=>c.id==="q2");
  assert.equal(label(c),"20B/22A");assert.equal(c.poles,2);
  assert.equal(handleLabel(b,[0,3]),"20A/22B");
  const html=printHTML(d.panels[0]);assert.ok(html.includes("20B/22A"));assert.ok(html.includes("Oven"));
  const backup=makeBackup(d,{["a".repeat(64)]:"/9j/AAAA"});
  assert.deepEqual(parseBackup(backup).document,d);
  assert.deepEqual(freeHandles(b),[]);
});
test("physical overlaps, invalid ties, duplicate handles and spillovers are rejected",()=>{
  for(const mutation of [
    b=>b.slot=29,
    b=>b.slot=30,
    b=>b.span=1,
    b=>b.circuits[1].handles=[0,1],
    b=>b.circuits[1].handles=[2,1],
    b=>b.circuits[1].handles=[0,3],
    b=>b.circuits[1].handles=[1,1],
    b=>b.circuits[1].handles=["1",2],
    b=>b.circuits[1].id=b.circuits[0].id
  ]){const d=doc(),b=quad();mutation(b);d.panels[0].breakers.push(b);assert.throws(()=>validate(d));}
});
test("hardware editing preserves metadata and circuit IDs",()=>{
  const d=doc(), p=d.panels[0], b=quad();p.breakers.push(b);
  const c=panelCircuits(p).find(c=>c.id==="q2");c.name="Main oven";putCircuit(p,c);validate(d);
  assert.equal(p.breakers.at(-1).part_number,"Q-TEST");assert.equal(p.breakers.at(-1).id,"quad-20");
  assert.deepEqual(p.breakers.at(-1).circuits.find(c=>c.id==="q2").handles,[1,2]);
  const single=p.breakers.find(b=>b.slot===1);single.part_number="X-1";
  const first=panelCircuits(p).find(c=>c.id==="c-1");first.slot=19;putCircuit(p,first);validate(d);
  assert.equal(single.slot,19);assert.equal(single.part_number,"X-1");
});
test("empty standard and quad hardware can be saved and assigned",()=>{
  const d=doc(),p=d.panels[0], b=newBreaker(20,"quad");p.breakers.push(b);validate(d);
  const c=newCircuit(b,[1,2]);c.fixedBreaker=true;c.name="Oven";c.amps=50;putCircuit(p,c);validate(d);
  assert.deepEqual(freeHandles(b),[[0],[3],[0,3]]);
});
test("stale editor cannot unlink or retarget a renamed area; unlinked text stays unlinked",()=>{
  const previous={room:"Lanai",area_id:"lanai"};
  assert.equal(areaFor("Lanai",{lanai:"Patio",other:"Lanai"},previous),"lanai");
  assert.equal(areaFor("Patio",{lanai:"Patio"},previous),"lanai");
  assert.equal(areaFor("Lanai",{},previous),"lanai");
  assert.equal(areaFor("Garage",{garage:"Garage"},previous),"garage");
  assert.equal(areaFor("Office",{office:"Office"},{room:"Office",persisted:true}),"");
  const f={id:"x",room:"Lanai",area_id:"lanai",name:"Outlet #1",kind:"outlet",notes:""};
  assert.equal(copyFixture([f],f).area_id,"lanai");
  const d=doc();allFixtures(d)[0].area_id="kitchen";const c=rawCircuits(d.panels[0])[0], checked=c.verified;
  areaRooms(d,{kitchen:"New kitchen"});assert.equal(allFixtures(d)[0].room,"New kitchen");assert.equal(c.verified,checked);
});
test("strict legacy versions reject malformed documents and v1 area IDs",()=>{
  for(const version of [true,0,99,null])assert.throws(()=>migrate({...legacySample,schema_version:version}));
  const d=structuredClone(legacySample);d.schema_version=1;d.panels[0].circuits[0].fixtures[0].area_id="kitchen";assert.throws(()=>migrate(d));
});


const circuit=(id,handles,more={})=>({id,handles,name:id,amps:20,notes:"",verified:"2026-12-26",fixtures:[{id:`f-${id}`,room:"Kitchen",kind:"outlet",name:id,notes:""}],...more});
const breaker=(slot,type,span,...circuits)=>({...newBreaker(slot,type,span),id:`b-${slot}`,circuits});
const tandem=(slot)=>breaker(slot,"tandem",1,circuit(`${slot}A`,[0]),circuit(`${slot}B`,[1]));
// The sample panel is empty from space 20 down on the right.
const panelWith=(...breakers)=>{const d=doc();d.panels[0].breakers.push(...breakers);validate(d);return {d,p:d.panels[0]};};
// Arrange, save into a copy, check that it is valid and that the saved panel did not change.
const arrange=(d,id,shape,draft)=>{
  const p=d.panels[0], before=structuredClone(d), source=p.breakers.find(b=>b.id===id), result=arrangeBreaker(p,source,shape,draft);
  assert.deepEqual(d,before);
  const next=structuredClone(d);next.panels[0].breakers=[...result.others,finishBreaker(result.breaker)];validate(next);
  return {...result,d:next,at:Object.fromEntries(panelCircuits(next.panels[0]).map(c=>[c.id,label(c)]))};
};
const fixtureIds=d=>allFixtures(d).map(f=>f.id).sort();
test("two tandems become a quad from either one, and split again with nothing lost",()=>{
  const {d,p}=panelWith(tandem(20),tandem(22),tandem(24));
  assert.deepEqual(breakerStarts(p,p.breakers.find(b=>b.id==="b-22"),"quad",2).starts,[20,22]);
  const quad=arrange(d,"b-22",{type:"quad",span:2,slot:20});
  assert.deepEqual(["20A","20B","22A","22B","24A"].map(id=>quad.at[id]),["20A","20B","22A","22B","24A"]);
  assert.deepEqual(quad.covered.map(b=>b.id),["b-20"]);assert.deepEqual(fixtureIds(quad.d),fixtureIds(d));
  assert.ok(quad.breaker.circuits.every(c=>c.verified),"a circuit that stays in place keeps its checked date");
  const back=arrange(quad.d,"b-22",{type:"tandem",span:1,slot:22});
  assert.deepEqual(back.split.map(b=>[b.slot,b.type,b.circuits.length]),[[20,"tandem",2]]);
  assert.deepEqual(back.at,arrange(d,"b-22",{type:"tandem",span:1,slot:22}).at);assert.deepEqual(fixtureIds(back.d),fixtureIds(d));
});
test("tying handles joins their circuits and keeps fixtures, notes and the other rating",()=>{
  const {d}=panelWith(breaker(20,"quad",2,circuit("one",[1],{amps:50,power_entity_id:"sensor.oven"}),circuit("two",[2],{amps:40,notes:"North wall"})));
  const r=arrange(d,"b-20",{type:"quad",span:2,slot:20,ties:{inner:true}}), c=r.breaker.circuits.find(c=>c.id==="one");
  assert.equal(r.at.one,"20B/22A");assert.equal(c.amps,50);assert.equal(c.verified,"");assert.equal(c.power_entity_id,"sensor.oven");
  assert.equal(c.notes,"Also recorded here: two (40A)\nNorth wall\nRecorded ratings before joining: one (20B): 50A; two (22A): 40A");assert.deepEqual(c.fixtures.map(f=>f.id),["f-one","f-two"]);
  assert.deepEqual(r.merged,[{name:"two",from:"22A",into:"one"}]);
  const outer=arrange(r.d,"b-20",{type:"quad",span:2,slot:20,ties:{inner:false,outer:true}},{edits:{one:{name:"Oven"}},extras:[{c:{...circuit("new",[]),fixtures:[]},spots:[[22,1]]}]});
  assert.equal(outer.at.one,"20B");assert.equal(outer.at.new,"20A/22B");assert.equal(outer.breaker.circuits.find(c=>c.id==="one").name,"Oven");
});
test("circuits with different sensors cannot be joined",()=>{
  const {d,p}=panelWith(breaker(20,"quad",2,circuit("one",[1],{power_entity_id:"sensor.a"}),circuit("two",[2],{power_entity_id:"sensor.b"})));
  assert.throws(()=>arrangeBreaker(p,p.breakers.at(-1),{type:"quad",span:2,slot:20,ties:{inner:true}}),/one and two have different power sensors/);
  assert.match(breakerStarts(p,p.breakers.at(-1),"standard",2).reason,/different power sensors/);
});
test("two single-pole records join as one double-pole breaker; a double-pole becomes a tied quad",()=>{
  const {d}=panelWith(breaker(20,"standard",1,circuit("leg1",[0])),{...breaker(22,"standard",1,circuit("leg2",[0])),part_number:"P-2",notes:"Lower"});
  const double=arrange(d,"b-20",{type:"standard",span:2,slot:20});
  assert.equal(double.at.leg1,"20/22");assert.equal(double.at.leg2,undefined);assert.equal(double.breaker.part_number,"P-2");assert.equal(double.breaker.notes,"Lower");
  assert.deepEqual(fixtureIds(double.d),fixtureIds(d));
  const quad=arrange(double.d,"b-20",{type:"quad",span:2,slot:20});
  assert.equal(quad.at.leg1,"20B/22A");assert.deepEqual(quad.ties,{inner:true,outer:false});assert.equal(quad.breaker.circuits.length,3);
});
test("a move keeps handles, needs empty spaces and clears checked dates",()=>{
  const {d,p}=panelWith(tandem(20),breaker(24,"standard",2,circuit("dryer",[0,1]))), source=p.breakers.find(b=>b.id==="b-20");
  const moved=arrange(d,"b-20",{type:"tandem",span:1,slot:22});
  assert.equal(moved.at["20B"],"22B");assert.ok(moved.breaker.circuits.every(c=>c.verified===""));
  assert.throws(()=>arrangeBreaker(p,source,{type:"tandem",span:1,slot:24}),/Space 24 is in use/);
  assert.throws(()=>arrangeBreaker(p,source,{type:"standard",span:3,slot:20}),/Space 24 is part of the breaker in 24\/26/);
  assert.throws(()=>arrangeBreaker(p,source,{type:"quad",span:2,slot:28}),/Save the new type/);
  assert.throws(()=>arrangeBreaker(p,newBreaker(22),{type:"quad",span:2,slot:22}),/Space 24 is in use/,"a new breaker never takes over a saved one");
  assert.throws(()=>arrangeBreaker(p,newBreaker(30),{type:"quad",span:2,slot:30}),/not enough room/);
});
test("a draft needs a name and amps on each used handle and ignores unused ones",()=>{
  const b=arrangeBreaker(panelWith().p,newBreaker(20),{type:"tandem",span:1,slot:20}).breaker;
  assert.deepEqual(finishBreaker(b).circuits,[]);
  b.circuits[0].name=" Hall ";assert.throws(()=>finishBreaker(b),/amps marked on the handle for 20A/);
  b.circuits[0].amps=15;assert.deepEqual(finishBreaker(b).circuits.map(c=>c.name),["Hall"]);
  b.circuits[1].amps=15;assert.throws(()=>finishBreaker(b),/Enter what 20B powers/);
  b.circuits[1].amps="";b.circuits[0].name="";b.circuits[0].amps="";assert.throws(()=>finishBreaker(b,[b.circuits[0].id]),/Delete circuit/);
});
test("splitting an untied quad preserves both physical tandem positions even if one is unlabeled",()=>{
  for(const handles of [[],[0],[3]]){
    const d=doc(),p=d.panels[0],b=newBreaker(20,"quad");
    b.part_number="Q-UNLABELED";b.notes="Physical hardware exists even without labeled circuits";
    b.circuits=handles.map(h=>({...tandem(20,h%2).circuits[0],handles:[h],power_entity_id:"sensor.test_power",fixtures:[{id:"fixture-"+h,room:"Kitchen",name:"Test fixture",kind:"light",notes:"",area_id:"kitchen",entity_id:"light.test"}]}));
    p.breakers.push(b);validate(d);
    const snapshot=panelCircuits(p).filter(c=>c.breakerId===b.id).map(c=>({id:c.id,position:label(c),fixtures:c.fixtures,verified:c.verified,power:c.power_entity_id}));
    const r=arrangeBreaker(p,b,{type:"tandem",span:1,slot:20});p.breakers=[...r.others,finishBreaker(r.breaker)];validate(d);
    assert.equal(p.breakers.find(x=>x.slot===20)?.type,"tandem");
    assert.equal(p.breakers.find(x=>x.slot===22)?.type,"tandem");
    assert.equal(r.breaker.part_number,"Q-UNLABELED");assert.ok(r.breaker.notes);
    assert.deepEqual(panelCircuits(p).filter(c=>snapshot.some(s=>s.id===c.id)).map(c=>({id:c.id,position:label(c),fixtures:c.fixtures,verified:c.verified,power:c.power_entity_id})),snapshot);
  }
});
