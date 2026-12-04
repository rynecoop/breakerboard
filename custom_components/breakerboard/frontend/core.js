/* Original directory UI and data helpers. No runtime dependencies or remote assets. */
export const kinds = ["outlet", "light", "switch", "appliance", "equipment", "other"];
export const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g,
  char => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[char]);
export const uid = () => {
  if (crypto.randomUUID) return crypto.randomUUID();
  // Local HTTP Home Assistant URLs may lack randomUUID's secure-context API.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(n => n.toString(16).padStart(2,"0")).join("");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
};
export const label = c => Array.from({length:c.poles}, (_, i) => c.slot + i * 2).join("/") + c.tandem;
export const rooms = c => [...new Set(c.fixtures.map(f => f.room))].join(", ");
export function matches(c, query, extra="") {
  const haystack = [label(c), c.name, c.notes, c.power_entity_id || "", c.energy_entity_id || "", extra,
    ...c.fixtures.flatMap(f => [f.room, f.name, f.kind, f.notes, f.entity_id || "", f.device_id || ""])].join(" ").toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(word => haystack.includes(word));
}

export const allFixtures = document => document.panels.flatMap(p => p.circuits.flatMap(c => c.fixtures));
export function roomNames(document) {
  const names = new Map();
  for (const f of allFixtures(document)) {
    const name = f.room.trim();
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()].sort((a,b) => a.localeCompare(b));
}
export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}
export function needsVerification(panel, query = "") {
  return panel.circuits.filter(c => !c.verified && matches(c,query))
    .sort((a,b) => a.slot-b.slot || a.tandem.localeCompare(b.tandem));
}
export function numberedFixtures(existing, {room, prefix="Outlet", kind="outlet", count=4, start=null, notes=""}) {
  room = String(room || "").trim(); prefix = String(prefix || "").trim();
  if (!room || room.length > 200) throw new Error("Enter a room name (up to 200 characters).");
  if (!prefix || prefix.length > 180) throw new Error("Enter a fixture label (up to 180 characters).");
  if (!kinds.includes(kind)) throw new Error("Choose a fixture type.");
  if (!Number.isInteger(count) || count < 1 || count > 100) throw new Error("Add between 1 and 100 numbered fixtures at a time.");
  if (typeof notes !== "string" || notes.length > 2000) throw new Error("Fixture notes are too long.");
  room = existing.find(f => f.room.trim().toLowerCase() === room.toLowerCase())?.room.trim() || room;
  const inRoom = existing.filter(f => f.room.trim().toLowerCase() === room.toLowerCase());
  const names = new Set(inRoom.map(f => f.name.trim().toLowerCase()));
  const regex = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")} #(\\d+)$`,"i");
  const highest = Math.max(0,...inRoom.map(f => Number(f.name.trim().match(regex)?.[1] || 0)));
  const first = start === null || start === "" ? highest + 1 : Number(start);
  if (!Number.isInteger(first) || first < 1 || first + count - 1 > 99999) throw new Error("Use fixture numbers from 1 to 99999.");
  const additions = Array.from({length:count},(_,i) => ({id:uid(),room,name:`${prefix} #${first+i}`,kind,notes}));
  const duplicate = additions.find(f => names.has(f.name.toLowerCase()));
  if (duplicate) throw new Error(`${duplicate.name} already exists in ${room}. Leave Start at blank to continue numbering.`);
  return additions;
}
export function copyFixture(existing, fixture) {
  const numbered = fixture.name.match(/^(.*) #(\d+)$/);
  if (numbered) return numberedFixtures(existing,{room:fixture.room,prefix:numbered[1],kind:fixture.kind,notes:fixture.notes,count:1})[0];
  const names = new Set(existing.filter(f => f.room.trim().toLowerCase() === fixture.room.trim().toLowerCase()).map(f => f.name.toLowerCase()));
  let number = 1, name;
  do { name = `${fixture.name.slice(0,180)} (copy${number === 1 ? "" : ` ${number}`})`; number++; } while (names.has(name.toLowerCase()));
  const {photo_id,entity_id,device_id,...physical}=fixture;
  return {...physical,id:uid(),name};
}

export const printPresets = {
  door: {name:"Panel-door label",width:4,font:9,details:false,paper:"letter",orientation:"portrait",cutline:true},
  reference: {name:"Full reference sheet",width:7.5,font:10,details:true,paper:"letter",orientation:"portrait",cutline:false},
  large: {name:"Large print",width:7.5,font:13,details:false,paper:"letter",orientation:"portrait",cutline:false},
};
export function printOptions({width=7.5,font=10,details=true,paper="letter",orientation="portrait",cutline=false}={}) {
  const sizes = {letter:[8.5,11],a4:[210/25.4,297/25.4],legal:[8.5,14]};
  if (!Object.hasOwn(sizes,paper) || !["portrait","landscape"].includes(orientation)) throw new Error("Choose a supported paper size and orientation.");
  width = Number(width); font = Number(font);
  if (!Number.isFinite(width) || width < 2 || width > 11) throw new Error("Legend width must be 2–11 inches (50.8–279.4 mm).");
  if (!Number.isFinite(font) || font < 7 || font > 16) throw new Error("Font size must be 7–16 pt.");
  const available = sizes[paper][orientation === "portrait" ? 0 : 1] - 0.6;
  if (width > available + 0.0001) throw new Error("The legend is wider than this paper allows. Reduce the width or choose landscape.");
  return {width,font,details:Boolean(details),paper,orientation,cutline:Boolean(cutline)};
}
export function validate(document) {
  const check = (ok, text) => { if (!ok) throw new Error(text); };
  const text = (s, n, required=false) => typeof s === "string" && s.length <= n && (!required || s.trim());
  const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const keys = (o, expected, optional=[]) => o && typeof o === "object" && !Array.isArray(o)
    && expected.every(k=>Object.hasOwn(o,k)) && Object.keys(o).every(k=>expected.includes(k) || optional.includes(k));
  const entity = id => text(id,255) && (!id || /^[a-z_][a-z0-9_]*\.[a-z0-9_]+$/.test(id));
  check(keys(document, ["schema_version", "revision", "panels"]), "Invalid directory file.");
  check(document.schema_version === 1 && integer(document.revision,0,Number.MAX_SAFE_INTEGER), "Unsupported directory version.");
  check(Array.isArray(document.panels) && document.panels.length <= 50, "Use at most 50 panels.");
  const ids = new Set();
  const id = s => { check(typeof s === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(s) && !ids.has(s), "Invalid or duplicate ID."); ids.add(s); };
  for (const p of document.panels) {
    check(keys(p, ["id","name","location","spaces","main_amps","circuits"]), "Invalid panel fields."); id(p.id);
    check(text(p.name,200,true) && text(p.location,200), "Enter a panel name and valid location.");
    check(integer(p.spaces,2,120) && p.spaces % 2 === 0 && integer(p.main_amps,0,2000), "Panel spaces must be an even number from 2 to 120; check main rating.");
    check(Array.isArray(p.circuits) && p.circuits.length <= 240, "Too many circuits.");
    const occupied = new Set();
    for (const c of p.circuits) {
      check(keys(c,["id","slot","poles","tandem","amps","name","notes","verified","fixtures"],["power_entity_id","energy_entity_id"]), "Invalid circuit fields."); id(c.id);
      for(const key of ["power_entity_id","energy_entity_id"]) if(Object.hasOwn(c,key)) check(entity(c[key]) && (!c[key] || c[key].startsWith("sensor.")), "Circuit monitors must be sensor entity IDs.");
      check(integer(c.slot,1,p.spaces) && integer(c.poles,1,3), "Check starting space and poles.");
      check(["","A","B"].includes(c.tandem) && (!c.tandem || c.poles === 1), "Tandem halves must be single pole.");
      check(integer(c.amps,1,1200) && text(c.name,200,true) && text(c.notes,5000), "Enter a circuit name and valid rating.");
      check(text(c.verified,10) && (!c.verified || (/^\d{4}-\d{2}-\d{2}$/.test(c.verified) && !Number.isNaN(Date.parse(c.verified)) && new Date(c.verified).toISOString().slice(0,10) === c.verified)), "Enter a valid verification date.");
      for(let i=0;i<c.poles;i++) {
        const slot = c.slot + i*2;
        check(slot <= p.spaces, "Breaker extends past the panel.");
        for(const lane of c.tandem ? [c.tandem] : ["A","B"]) {
          const key = `${slot}${lane}`;
          check(!occupied.has(key), `Overlapping breakers at space ${key}.`); occupied.add(key);
        }
      }
      check(Array.isArray(c.fixtures) && c.fixtures.length <= 300, "Too many fixtures.");
      for(const f of c.fixtures) {
        check(keys(f,["id","room","name","kind","notes"],["device_id","entity_id","photo_id"]), "Invalid fixture fields."); id(f.id);
        check(text(f.room,200,true) && text(f.name,200,true) && kinds.includes(f.kind) && text(f.notes,2000), "Each fixture needs a room and name.");
        if(Object.hasOwn(f,"entity_id")) check(entity(f.entity_id), "Invalid entity ID.");
        if(Object.hasOwn(f,"device_id")) check(text(f.device_id,64) && (!f.device_id || /^[a-zA-Z0-9_-]{1,64}$/.test(f.device_id)), "Invalid device ID.");
        if(Object.hasOwn(f,"photo_id")) check(text(f.photo_id,64) && (!f.photo_id || /^[0-9a-f]{64}$/.test(f.photo_id)), "Invalid photo ID.");
      }
    }
  }
  check(new TextEncoder().encode(JSON.stringify(document)).length <= 2000000, "Directory exceeds 2 MB.");
  return document;
}

export function printHTML(panel, options={}) {
  const {width,font,details,paper,orientation,cutline} = printOptions(options);
  const h = escapeHTML;
  const description = c => `<strong>${h(c.name)}</strong> · ${c.amps}A${details && c.fixtures.length ? `<ul>${c.fixtures.map(f=>`<li>${h(f.room)}: ${h(f.name)}${f.notes ? ` — ${h(f.notes)}` : ""}</li>`).join("")}</ul>` : ""}${details && c.notes ? `<p>${h(c.notes)}</p>` : ""}${details ? `<small>${c.verified ? `Verified ${h(c.verified)}` : "Not verified"}</small>` : ""}`;
  const cell = slot => {
    const cs = panel.circuits.filter(c => c.slot === slot).sort((a,b)=>a.tandem.localeCompare(b.tandem));
    if (!cs.length) {
      const parent = panel.circuits.find(c => c.slot < slot && Array.from({length:c.poles-1},(_,i)=>c.slot+(i+1)*2).includes(slot));
      return `<td>${slot}</td><td>${parent ? `Part of ${h(label(parent))}` : "Unassigned"}</td>`;
    }
    if(cs.length > 1) return `<td colspan="2" class="tandem-cell"><table class="tandem"><tbody>${cs.map(c=>`<tr><td>${h(label(c))}</td><td>${description(c)}</td></tr>`).join("")}</tbody></table></td>`;
    return `<td>${h(label(cs[0]))}</td><td>${description(cs[0])}</td>`;
  };
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${h(panel.name)} — BreakerBoard</title>
  <style>body{font-family:Arial,sans-serif;margin:0.3in;color:#111}main{width:${width}in;max-width:100%;${cutline ? "outline:1px dashed #888;outline-offset:5px;" : ""}}h1{font-size:1.6em;margin:0 0 6px}p{margin:4px 0}table{border-collapse:collapse;width:100%;font-size:${font}pt;margin-top:16px;table-layout:fixed}td,th{border:1px solid #555;padding:7px;vertical-align:top;overflow-wrap:anywhere}th:nth-child(1),th:nth-child(3){width:8%}tr{break-inside:avoid}.tandem-cell{padding:0}.tandem{margin:0}.tandem td{border:0}.tandem td:first-child{width:16%}.tandem tr+tr td{border-top:1px solid #aaa}ul{padding-left:15px;margin:4px 0}small,footer{font-size:8pt}footer{margin-top:12px}button{padding:12px;margin-bottom:20px}@media print{button{display:none}body{margin:0}main{max-width:none}@page{size:${{letter:"Letter",a4:"A4",legal:"Legal"}[paper]} ${orientation};margin:0.3in}}</style>
  <button onclick="window.print()">Print / Save as PDF</button><main><h1>${h(panel.name)}</h1><p>${h(panel.location)}${panel.main_amps ? ` · ${panel.main_amps}A main` : ""} · ${panel.spaces} spaces</p>
  <table><thead><tr><th scope="col" aria-label="Odd breaker number">#</th><th scope="col">Circuit / serves</th><th scope="col" aria-label="Even breaker number">#</th><th scope="col">Circuit / serves</th></tr></thead><tbody>${Array.from({length:panel.spaces/2},(_,i)=>`<tr>${cell(i*2+1)}${cell(i*2+2)}</tr>`).join("")}</tbody></table>
  <footer>BreakerBoard · Printed ${new Date().toLocaleDateString()} · Recorded assignments; verify before electrical work.</footer></main></html>`;
}
