import test from "node:test";
import assert from "node:assert/strict";
import {sample} from "../demo/sample.js";
import {escapeHTML, label, matches, validate, printHTML, allFixtures, roomNames,
  numberedFixtures, copyFixture, needsVerification, localDate, printOptions, uid} from "../custom_components/breakerboard/frontend/core.js";

test("generic demo has valid full, paired and tandem breakers",()=>{
  validate(sample);
  assert.equal(label(sample.panels[0].circuits[1]),"2/4");
  assert.equal(label(sample.panels[0].circuits.at(-1)),"29B");
});
test("search finds fixtures, rooms, notes and paired numbers",()=>{
  assert.ok(matches(sample.panels[0].circuits[0],"Kitchen counter"));
  assert.ok(matches(sample.panels[0].circuits[1],"2/4"));
  assert.ok(matches(sample.panels[0].circuits[6],"WORKBENCH"));
  assert.ok(!matches(sample.panels[0].circuits[0],"garage"));
});
test("import rejects overlapping circuits and impossible dates",()=>{
  const d=structuredClone(sample);
  d.panels[0].circuits[1].slot=1;
  assert.throws(()=>validate(d),/Overlapping/);
  const e=structuredClone(sample);
  e.panels[0].circuits[0].verified="2026-02-30";
  assert.throws(()=>validate(e),/date/);
});
test("malformed fields fail before the renderer sees them",()=>{
  for(const broken of [null, [], {}, {schema_version:1,revision:0,panels:[{}]}]) assert.throws(()=>validate(broken));
  const d=structuredClone(sample); d.panels[0].circuits[0].fixtures=[null];
  assert.throws(()=>validate(d));
});
test("user strings are escaped in print HTML and compact print hides details",()=>{
  assert.equal(escapeHTML('<img src=x onerror="bad">'),"&lt;img src=x onerror=&quot;bad&quot;&gt;");
  const p=structuredClone(sample.panels[0]); p.name="<script>alert(1)</script>";
  const html=printHTML(p,{width:5,font:9});
  assert.ok(html.includes("width:5in"));
  assert.ok(html.includes("font-size:9pt"));
  assert.ok(!html.includes("<script>alert"));
  assert.ok(html.includes("Part of 2/4"));
  assert.ok(html.includes("Window-wall outlets"));
  assert.ok(!printHTML(p,{details:false}).includes("Window-wall outlets"));
});

test("batch numbering continues across circuits, preserving room spelling",()=>{
  const existing=[{id:"a",room:"Kitchen",name:"Outlet #2"},{id:"b",room:"Kitchen",name:"Outlet #7"},{id:"c",room:"Garage",name:"Outlet #99"}];
  const additions=numberedFixtures(existing,{room:" kitchen ",count:3});
  assert.deepEqual(additions.map(f=>f.name),["Outlet #8","Outlet #9","Outlet #10"]);
  assert.ok(additions.every(f=>f.room === "Kitchen"));
  assert.equal(new Set(additions.map(f=>f.id)).size,3);
});
test("batch validates collisions, counts and regex-sensitive prefixes without mutation",()=>{
  const existing=[{id:"a",room:"Kitchen",name:"Outlet #1"},{id:"b",room:"Kitchen",name:"Light (wall) #2"}];
  const before=structuredClone(existing);
  assert.throws(()=>numberedFixtures(existing,{room:"Kitchen",start:1,count:2}),/already exists/);
  assert.throws(()=>numberedFixtures(existing,{room:"Kitchen",count:101}),/1 and 100/);
  assert.throws(()=>numberedFixtures(existing,{room:"",count:2}),/room name/);
  assert.equal(numberedFixtures(existing,{room:"Kitchen",prefix:"Light (wall)",kind:"light",count:1})[0].name,"Light (wall) #3");
  assert.deepEqual(existing,before);
});
test("duplicate fixture keeps details while choosing a fresh id and label",()=>{
  const fixture={id:"a",room:"Office",name:"Outlet #1",kind:"outlet",notes:"North wall"};
  const copied=copyFixture([fixture],fixture);
  assert.equal(copied.name,"Outlet #2"); assert.equal(copied.notes,fixture.notes); assert.notEqual(copied.id,fixture.id);
  const named={...fixture,name:"Desk light"};
  assert.equal(copyFixture([named,{...named,id:"b",name:"Desk light (copy)"}],named).name,"Desk light (copy 2)");
});
test("mapping queue orders tandem halves and omits dated circuits",()=>{
  const pending=needsVerification(sample.panels[0]);
  assert.equal(pending[0].slot,3);
  assert.equal(pending.at(-2).tandem,"A"); assert.equal(pending.at(-1).tandem,"B");
  assert.ok(pending.every(c=>!c.verified));
  assert.equal(needsVerification(sample.panels[0],"workbench").length,1);
});
test("room suggestions deduplicate spelling case without rewriting records",()=>{
  const d=structuredClone(sample), fixture=structuredClone(d.panels[0].circuits[0].fixtures[0]);
  d.panels[0].circuits[0].fixtures.push({...fixture,id:"another",room:"kitchen"});
  const names=roomNames(d);
  assert.equal(names.filter(r=>r.toLowerCase()==="kitchen").length,1);
  assert.equal(allFixtures(d).length,allFixtures(sample).length+1);
  assert.equal(d.panels[0].circuits[0].fixtures.at(-1).room,"kitchen");
});
test("verification uses the user's local calendar date",()=>{
  const d=new Date(2026,11,4,0,1);
  assert.equal(localDate(d),"2026-12-04");
});
test("print paper dimensions prevent accidental scaling and reject invalid sizes",()=>{
  assert.equal(printOptions({width:100/25.4,paper:"a4"}).width,100/25.4);
  assert.throws(()=>printOptions({width:10,paper:"letter"}),/wider/);
  assert.equal(printOptions({width:10,paper:"letter",orientation:"landscape"}).width,10);
  assert.throws(()=>printOptions({width:NaN}),/width/);
  assert.throws(()=>printOptions({paper:"<script>"}),/supported/);
  assert.throws(()=>printOptions({paper:"__proto__"}),/supported/);
  const html=printHTML(sample.panels[0],{paper:"a4",cutline:true,details:false});
  assert.ok(html.includes("size:A4 portrait")); assert.ok(html.includes("outline:1px dashed"));
});
test("IDs also work on local HTTP URLs without randomUUID",()=>{
  const descriptor=Object.getOwnPropertyDescriptor(crypto,"randomUUID");
  Object.defineProperty(crypto,"randomUUID",{value:undefined,configurable:true});
  try { assert.match(uid(),/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/); }
  finally { if(descriptor) Object.defineProperty(crypto,"randomUUID",descriptor); else delete crypto.randomUUID; }
});
