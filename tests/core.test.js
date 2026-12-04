import test from "node:test";
import assert from "node:assert/strict";
import {sample} from "../demo/sample.js";
import {escapeHTML, label, matches, validate, printHTML} from "../custom_components/breakerboard/frontend/core.js";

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
