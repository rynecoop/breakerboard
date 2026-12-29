/* Original directory UI and data helpers. No runtime dependencies or remote assets. */
export const kinds = ["outlet", "light", "switch", "appliance", "equipment", "other"];
const areaPattern = /^[a-z0-9_]{1,255}$/, same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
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
export const label = c => c.positionLabel || Array.from({length:c.poles}, (_, i) => c.slot + i * 2).join("/") + c.tandem;
export const rooms = c => [...new Set(c.fixtures.map(f => f.room))].join(", ");
export function matches(c, query, extra="") {
  const haystack = [label(c), c.name, c.notes, c.power_entity_id || "", c.energy_entity_id || "", c.partNumber || "", c.breakerNotes || "", extra,
    ...c.fixtures.flatMap(f => [f.room, f.name, f.kind, f.notes, f.entity_id || "", f.device_id || ""])].join(" ").toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(word => haystack.includes(word));
}

export const allFixtures = document => document.panels.flatMap(p => rawCircuits(p).flatMap(c => c.fixtures));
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
  return panelCircuits(panel).filter(c => !c.verified && matches(c,query))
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
  if (numbered) { const copy=numberedFixtures(existing,{room:fixture.room,prefix:numbered[1],kind:fixture.kind,notes:fixture.notes,count:1})[0]; return fixture.area_id ? {...copy,area_id:fixture.area_id} : copy; }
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
export const SCHEMA_VERSION = 3;
export const MAX_BYTES = 4000000;
const LEGACY_MAX_BYTES = 2000000;
export const breakerSlots = b => Array.from({length:b.span},(_,i)=>b.slot+i*2);
export const handleSets = (type,span) => type==="standard" ? [Array.from({length:span},(_,i)=>i)] : type==="tandem" ? [[0],[1]] : [[0],[1],[2],[3],[1,2],[0,3]];
export const handlePosition = (b,i) => b.type==="standard" ? String(b.slot+2*i) : `${b.slot+2*Math.floor(i/2)}${i%2?"B":"A"}`;
export const handleLabel = (b,handles) => handles.map(i=>handlePosition(b,i)).join("/");
export function projectCircuit(b,c) {
  return {...c,slot:b.type==="standard"?b.slot:b.slot+2*Math.floor(c.handles[0]/2),poles:c.handles.length,
    tandem:b.type==="standard"?"":c.handles[0]%2?"B":"A",breakerId:b.id,physicalType:b.type,
    positionLabel:handleLabel(b,c.handles),partNumber:b.part_number,breakerNotes:b.notes};
}
export const panelCircuits = p => p.breakers.flatMap(b=>b.circuits.map(c=>projectCircuit(b,c)));
export const rawCircuits = p => p.breakers.flatMap(b=>b.circuits);
export const freeHandles = b => handleSets(b.type,b.span).filter(hs=>hs.every(h=>!b.circuits.some(c=>c.handles.includes(h))));
export const newBreaker = (slot,type="standard",span=type==="quad"?2:1) => ({id:uid(),slot,type,span,part_number:"",notes:"",circuits:[]});
export const newCircuit = (b,handles) => projectCircuit(b,{id:uid(),handles,amps:15,name:"",notes:"",verified:"",fixtures:[]});
export function removeCircuit(panel,id) {
  const b=panel.breakers.find(b=>b.circuits.some(c=>c.id===id));
  if(b) b.circuits=b.circuits.filter(c=>c.id!==id);
}
export function putCircuit(panel,draft) {
  const previous=panel.breakers.find(b=>b.circuits.some(c=>c.id===draft.id));
  const fixed=panel.breakers.find(b=>b.id===draft.breakerId);
  let target, handles;
  if(draft.fixedBreaker || draft.physicalType==="quad") {
    if(!fixed) throw new Error("The breaker no longer exists.");
    target=fixed; handles=draft.handles;
  } else {
    const type=draft.tandem?"tandem":"standard", span=draft.tandem?1:draft.poles;
    handles=draft.tandem?[draft.tandem==="A"?0:1]:Array.from({length:span},(_,i)=>i);
    if(previous && previous.slot===draft.slot && previous.type===type && previous.span===span) target=previous;
    else if(type==="tandem") target=panel.breakers.find(b=>b.slot===draft.slot && b.type==="tandem");
    if(!target) {
      if(previous && previous.circuits.length===1) {
        target=previous; target.slot=draft.slot; target.type=type; target.span=span;
      } else {target=newBreaker(draft.slot,type,span); panel.breakers.push(target);}
    }
  }
  if(previous && previous!==target) {
    if(previous.circuits.length===1 && (previous.part_number || previous.notes))
      throw new Error("To move this circuit, open its breaker and change the starting space. That keeps the part number and notes.");
    previous.circuits=previous.circuits.filter(c=>c.id!==draft.id);
    if(!previous.circuits.length) panel.breakers=panel.breakers.filter(b=>b!==previous);
  }
  const {id,amps,name,notes,verified,fixtures}=draft, c={id,handles,amps,name,notes,verified,fixtures};
  for(const key of ["power_entity_id","energy_entity_id"]) if(Object.hasOwn(draft,key)) c[key]=draft[key];
  const i=target.circuits.findIndex(x=>x.id===id);
  if(i<0) target.circuits.push(c); else target.circuits[i]=c;
  return target;
}
const blankCircuit = (handles,id=uid()) => ({id,handles,amps:"",name:"",notes:"",verified:"",fixtures:[]});
// The spots a circuit uses: [space, half], where half is null for a full-size handle.
const spotsOf = (b,c) => b.type==="standard" ? breakerSlots(b).map(n=>[n,null]) : c.handles.map(i=>[b.slot+2*Math.floor(i/2),i%2]);
// Several circuits on one handle or tie become the first of them. The others'
// fixtures and notes are kept, and their name and rating go in the notes.
function mergeCircuits(circuits) {
  const [first,...rest]=circuits, merged={...first,fixtures:circuits.flatMap(c=>c.fixtures),
    name:circuits.find(c=>c.name.trim())?.name ?? "",amps:circuits.find(c=>c.amps!=="")?.amps ?? "",
    notes:[first.notes,...rest.flatMap(c=>[c.name.trim() && (c.name!==first.name || c.amps!==first.amps)?`Also recorded here: ${c.name}${c.amps===""?"":` (${c.amps}A)`}`:"",c.notes])].filter(Boolean).join("\n")};
  for(const key of ["power_entity_id","energy_entity_id"]) {
    const linked=circuits.filter(c=>c[key]);
    if(new Set(linked.map(c=>c[key])).size>1) throw new Error(`${linked.map(c=>c.name).join(" and ")} have different ${key.split("_")[0]} sensors. Remove one before joining them.`);
    if(linked.length) merged[key]=linked[0][key];
  }
  return merged;
}
// Work out a breaker's new shape from the saved panel, without changing the
// panel. A bigger type takes over the breakers it covers, a smaller one leaves
// the rest as their own tandem, and a move needs empty spaces. `edits` are names
// and amps typed for saved circuits; `extras` are new circuits and their spots.
export function arrangeBreaker(panel,source,{type,span,slot,ties={}},{edits={},extras=[]}={}) {
  const saved=panel.breakers.some(b=>b.id===source.id), same=type===source.type && span===source.span;
  const target={...source,type,span,slot}, now=breakerSlots(target), own=breakerSlots(source), inside=n=>now.includes(n);
  if(slot<1 || now.at(-1)>panel.spaces) throw new Error("There is not enough room on this side of the panel.");
  const moving=!saved || (same && slot!==source.slot), shift=saved && moving?slot-source.slot:0;
  if(!moving && !now.every(n=>own.includes(n)) && !own.every(inside)) throw new Error("Save the new type before you move this breaker.");
  const others=panel.breakers.filter(b=>b.id!==source.id), covered=others.filter(b=>breakerSlots(b).some(inside));
  for(const b of covered) {
    const n=breakerSlots(b).find(inside);
    if(moving) throw new Error(`Space ${n} is in use.`);
    if(!breakerSlots(b).every(inside)) throw new Error(`Space ${n} is part of the breaker in ${breakerSlots(b).join("/")}.`);
  }
  const pool=[...(saved?[source]:[]),...covered].flatMap(b=>b.circuits.map(c=>({before:c,from:handleLabel(b,c.handles),c:{...c,...edits[c.id]},
    spots:spotsOf(b,c).map(([n,half])=>[n+(b===source?shift:0),half])})));
  const entered=extras.filter(x=>x.c.name.trim() || x.c.amps!=="");
  const outside=entered.find(x=>!x.spots.some(([n])=>inside(n)));
  if(outside) throw new Error(`Draft circuit "${outside.c.name || "Unnamed"}" is outside the new breaker. Clear its name and amps first, or choose a shape that includes it.`);
  pool.push(...entered.map(x=>({c:x.c,spots:x.spots})));
  const handlesFor=spots=>[...new Set(spots.filter(([n])=>inside(n)).flatMap(([n,half],_,all)=>{
    if(type==="standard") return now.map((_,i)=>i);
    if(type==="tandem") return [half ?? 0];
    const k=now.indexOf(n); // A double-pole breaker's circuit goes to the tied middle handles of a quad.
    return half===null?(all.length>1?[1,2]:[2*k]):[2*k+half];
  }))].sort((a,b)=>a-b);
  const kept=pool.map(x=>({...x,handles:handlesFor(x.spots)})).filter(x=>x.handles.length).sort((a,b)=>a.handles[0]-b.handles[0]);
  const tied=pair=>kept.some(x=>pair.every(i=>x.handles.includes(i)));
  const inner=type==="quad" && (ties.inner ?? tied([1,2])), outer=type==="quad" && (ties.outer ?? tied([0,3]));
  const groups=type==="standard"?[now.map((_,i)=>i)]:type==="tandem"?[[0],[1]]:[...(outer?[[0,3]]:[[0],[3]]),...(inner?[[1,2]]:[[1],[2]])];
  const merged=[], ratingConflicts=[], circuits=groups.sort((a,b)=>a[0]-b[0]).map(handles=>{
    // Saved circuits come first, so a join keeps the ID that fixtures and history belong to.
    const here=kept.filter(x=>handles.includes(x.handles[0])).sort((a,b)=>!a.before-!b.before);
    if(!here.length) return blankCircuit(handles);
    const c={...mergeCircuits(here.map(x=>x.c)),handles};
    const records=here.flatMap(x=>{
      const position=x.from || x.spots.map(([n,h])=>n+(h===null?"":h?"B":"A")).join("/");
      const current={name:x.c.name,position,amps:x.c.amps};
      return x.before && x.before.amps!==x.c.amps?[{name:x.before.name,position,amps:x.before.amps},current]:[current];
    }).filter(x=>x.amps!=="");
    if(here.length>1 && new Set(records.map(x=>x.amps)).size>1) {
      ratingConflicts.push({id:c.id,records});
      c.notes=[c.notes,`Recorded ratings before joining: ${records.map(x=>`${x.name || "Unnamed"} (${x.position}): ${x.amps}A`).join("; ")}`].filter(Boolean).join("\n");
    }
    if(here.length>1 || (here[0].before && here[0].from!==handleLabel(target,handles))) c.verified="";
    for(const x of here.slice(1)) if(x.before) merged.push({name:x.before.name,from:x.from,into:c.id});
    return c;
  });
  const split=new Map();
  // Both halves of a quad are real hardware, so the other one stays even without a labeled circuit.
  if(saved && !moving && source.type==="quad") for(const n of own) if(!inside(n)) split.set(n,newBreaker(n,"tandem"));
  for(const x of pool) if(x.before && !x.spots.some(([n])=>inside(n))) {
    const [n,half]=x.spots[0];
    if(!split.has(n)) split.set(n,newBreaker(n,"tandem"));
    split.get(n).circuits.push({...x.c,handles:[half ?? 0]});
  }
  return {breaker:{...target,...breakerMetadata(source,covered),circuits},others:[...others.filter(b=>!covered.includes(b)),...split.values()],covered,split:[...split.values()],merged,ratingConflicts,ties:{inner,outer}};
}
// Edit the selected breaker's metadata separately from inherited details. Never
// overwrite the other breakers' history when the editor changes shape.
export function breakerMetadata(source,covered) {
  let {part_number,notes}=source;
  for(const b of covered) {
    if(b.part_number && part_number && b.part_number!==part_number) notes=[notes,`Part number recorded in ${breakerSlots(b).join("/")}: ${b.part_number}`].filter(Boolean).join("\n");
    part_number=part_number || b.part_number; notes=[notes,b.notes].filter(Boolean).join("\n");
  }
  return {part_number,notes};
}
// Every starting space where this breaker could have the given type, or why there is none.
export function breakerStarts(panel,source,type,span) {
  const starts=[]; let reason="";
  for(let slot=1;slot<=panel.spaces;slot++) {
    try { arrangeBreaker(panel,source,{type,span,slot}); starts.push(slot); }
    catch(err) { if(slot===source.slot) reason=err.message; }
  }
  return {starts,reason};
}
// Turn a draft into a record: unused handles hold no circuit, and a named one needs its rating.
export function finishBreaker(b,savedIds=[]) {
  const circuits=[];
  for(const c of b.circuits) {
    const name=c.name.trim(), at=handleLabel(b,c.handles);
    if(!name && c.amps==="" && !savedIds.includes(c.id)) continue;
    if(!name) throw new Error(savedIds.includes(c.id)?`${at} needs a name. To remove its circuit, open Details and choose Delete circuit.`:`Enter what ${at} powers.`);
    if(!Number.isInteger(c.amps) || c.amps<1 || c.amps>1200) throw new Error(`Enter the amps marked on the handle for ${at}.`);
    circuits.push({...c,name});
  }
  return {...b,circuits};
}
export function validate(document, legacy=false) {
  const check = (ok,text) => { if (!ok) throw new Error(text); };
  const text = (s,n,required=false) => typeof s==="string" && Array.from(s).length<=n && (!required || s.trim());
  const integer = (n,min,max) => Number.isInteger(n) && n>=min && n<=max;
  const keys = (o,expected,optional=[]) => o && typeof o==="object" && !Array.isArray(o)
    && expected.every(k=>Object.hasOwn(o,k)) && Object.keys(o).every(k=>expected.includes(k) || optional.includes(k));
  const entity = id=>text(id,255) && (!id || /^[a-z_][a-z0-9_]*\.[a-z0-9_]+$/.test(id));
  check(keys(document,["schema_version","revision","panels"]),"Invalid directory file.");
  check((legacy?[1,2].includes(document.schema_version):document.schema_version===SCHEMA_VERSION)
    && integer(document.revision,0,Number.MAX_SAFE_INTEGER),"Unsupported directory version.");
  check(Array.isArray(document.panels) && document.panels.length<=50,"Use at most 50 panels.");
  const ids=new Set();
  const id=s=>{check(typeof s==="string" && /^[a-zA-Z0-9_-]{1,64}$/.test(s) && !ids.has(s),"Invalid or duplicate ID.");ids.add(s);};
  const circuit=(c,placement)=>{
    check(keys(c,["id","amps","name","notes","verified","fixtures",...placement],["power_entity_id","energy_entity_id"]),"Invalid circuit fields.");id(c.id);
    for(const key of ["power_entity_id","energy_entity_id"]) if(Object.hasOwn(c,key)) check(entity(c[key]) && (!c[key] || c[key].startsWith("sensor.")),"Circuit monitors must be sensor entity IDs.");
    check(integer(c.amps,1,1200) && text(c.name,200,true) && text(c.notes,5000),"Enter a circuit name and valid rating.");
    check(text(c.verified,10) && (!c.verified || (/^\d{4}-\d{2}-\d{2}$/.test(c.verified) && !Number.isNaN(Date.parse(c.verified)) && new Date(c.verified).toISOString().slice(0,10)===c.verified && !c.verified.startsWith("0000"))),"Enter a valid verification date.");
    check(Array.isArray(c.fixtures) && c.fixtures.length<=300,"Too many fixtures.");
    for(const f of c.fixtures) {
      check(keys(f,["id","room","name","kind","notes"],["device_id","entity_id","photo_id",...(document.schema_version>1?["area_id"]:[])]),"Invalid fixture fields.");id(f.id);
      check(text(f.room,200,true) && text(f.name,200,true) && kinds.includes(f.kind) && text(f.notes,2000),"Each fixture needs a room and name.");
      if(Object.hasOwn(f,"entity_id")) check(entity(f.entity_id),"Invalid entity ID.");
      if(Object.hasOwn(f,"device_id")) check(text(f.device_id,64) && (!f.device_id || /^[a-zA-Z0-9_-]{1,64}$/.test(f.device_id)),"Invalid device ID.");
      if(Object.hasOwn(f,"photo_id")) check(text(f.photo_id,64) && (!f.photo_id || /^[0-9a-f]{64}$/.test(f.photo_id)),"Invalid photo ID.");
      if(Object.hasOwn(f,"area_id")) check(text(f.area_id,255) && (!f.area_id || areaPattern.test(f.area_id)),"Invalid area ID.");
    }
  };
  for(const p of document.panels) {
    check(keys(p,["id","name","location","spaces","main_amps",legacy?"circuits":"breakers"]),"Invalid panel fields.");id(p.id);
    check(text(p.name,200,true) && text(p.location,200),"Enter a panel name and valid location.");
    check(integer(p.spaces,2,120) && p.spaces%2===0 && integer(p.main_amps,0,2000),"Panel spaces must be an even number from 2 to 120; check main rating.");
    const occupied=new Set();
    if(legacy) {
      check(Array.isArray(p.circuits) && p.circuits.length<=240,"Too many circuits.");
      for(const c of p.circuits) {
        circuit(c,["slot","poles","tandem"]);
        check(integer(c.slot,1,p.spaces) && integer(c.poles,1,3),"Check starting space and poles.");
        check(["","A","B"].includes(c.tandem) && (!c.tandem || c.poles===1),"Tandem halves must be single pole.");
        for(let i=0;i<c.poles;i++) {
          const slot=c.slot+i*2;check(slot<=p.spaces,"Breaker extends past the panel.");
          for(const lane of c.tandem?[c.tandem]:["A","B"]) {
            const key=slot+lane;check(!occupied.has(key),`Overlapping breakers at space ${key}.`);occupied.add(key);
          }
        }
      }
      continue;
    }
    check(Array.isArray(p.breakers) && p.breakers.length<=120,"Too many breakers.");
    let count=0;
    for(const b of p.breakers) {
      check(keys(b,["id","slot","type","span","part_number","notes","circuits"]),"Invalid breaker fields.");id(b.id);
      check(integer(b.slot,1,p.spaces) && integer(b.span,1,3),"Check starting space and breaker size.");
      check(["standard","tandem","quad"].includes(b.type) && (b.type==="standard" || b.span===(b.type==="tandem"?1:2)),"Tandems occupy one space and quads occupy two same-side spaces.");
      check(text(b.part_number,200) && text(b.notes,5000),"Invalid breaker details.");
      for(const slot of breakerSlots(b)) {check(slot<=p.spaces,"Breaker extends past the panel.");check(!occupied.has(slot),`Overlapping breakers at space ${slot}.`);occupied.add(slot);}
      check(Array.isArray(b.circuits) && b.circuits.length<=(b.type==="standard"?1:b.type==="tandem"?2:4),"Too many circuits for this breaker.");
      count+=b.circuits.length;
      const used=new Set(), allowed=handleSets(b.type,b.span).map(h=>h.join(","));
      for(const c of b.circuits) {
        circuit(c,["handles"]);
        check(Array.isArray(c.handles) && c.handles.every(Number.isInteger) && allowed.includes(c.handles.join(",")),"Invalid handle assignment.");
        check(c.handles.every(h=>!used.has(h)),"Overlapping breaker handles.");c.handles.forEach(h=>used.add(h));
      }
    }
    check(count<=240,"Too many circuits.");
  }
  check(new TextEncoder().encode(JSON.stringify(document)).length<=(legacy?LEGACY_MAX_BYTES:MAX_BYTES),`Directory exceeds ${legacy?2:4} MB.`);
  return document;
}

// Keep an existing ID when stale room text or the current name is unchanged.
// Unlinked existing text is not silently re-associated on an unrelated edit.
export function areaFor(room, areas={}, previous={}) {
  const named=id=>typeof areas[id]==="string" && areas[id].trim() && same(areas[id],room), kept=previous.area_id;
  if(kept && ((typeof previous.room==="string" && same(previous.room,room)) || named(kept))) return kept;
  if(previous.persisted && !kept && same(previous.room,room)) return "";
  const ids=Object.keys(areas).filter(id=>areaPattern.test(id) && named(id));
  return ids.length===1?ids[0]:"";
}
export function migrate(document,areas={}) {
  if(document?.schema_version===SCHEMA_VERSION) return document;
  const old=structuredClone(validate(document,true)), version=old.schema_version;
  const ids=new Set(old.panels.flatMap(p=>[p.id,...p.circuits.flatMap(c=>[c.id,...c.fixtures.map(f=>f.id)])]));
  let next=0;
  const newId=()=>{let id;do{id=`physical-${++next}`;}while(ids.has(id));ids.add(id);return id;};
  for(const p of old.panels) {
    const breakers=[], tandems=new Map();
    for(const {slot,poles,tandem,...c} of p.circuits) {
      let b=tandem?tandems.get(slot):undefined;
      if(!b){
        b={id:newId(),slot,span:tandem?1:poles,type:tandem?"tandem":"standard",part_number:"",notes:"",circuits:[]};
        breakers.push(b);if(tandem)tandems.set(slot,b);
      }
      b.circuits.push({...c,handles:tandem?[tandem==="A"?0:1]:Array.from({length:poles},(_,i)=>i)});
    }
    delete p.circuits;p.breakers=breakers;
  }
  old.schema_version=SCHEMA_VERSION;
  const plain=validate(old);
  if(version===2)return plain;
  const linked=structuredClone(plain);
  for(const f of allFixtures(linked)){const area=areaFor(f.room,areas);if(area)f.area_id=area;}
  try{return validate(linked);}catch{return plain;}
}
// Display the current area name, retaining the last known name if unavailable.
export function areaRooms(document,areas={}) {
  const encoder=new TextEncoder();
  let size=encoder.encode(JSON.stringify(document)).length;
  for(const f of allFixtures(document)) if(f.area_id && typeof areas[f.area_id]==="string" && areas[f.area_id].trim()) {
    const name=Array.from(areas[f.area_id].trim()).slice(0,200).join("");
    const delta=encoder.encode(JSON.stringify(name)).length-encoder.encode(JSON.stringify(f.room)).length;
    if(size+delta<=MAX_BYTES){f.room=name;size+=delta;}
  }
  return document;
}

export function printHTML(panel, options={}) {
  const {width,font,details,paper,orientation,cutline} = printOptions(options);
  const h = escapeHTML;
  const description = c => `<strong>${h(c.name)}</strong> · ${c.amps}A${details && c.fixtures.length ? `<ul>${c.fixtures.map(f=>`<li>${h(f.room)}: ${h(f.name)}${f.notes ? ` — ${h(f.notes)}` : ""}</li>`).join("")}</ul>` : ""}${details && c.notes ? `<p>${h(c.notes)}</p>` : ""}${details ? `<small>${c.verified ? `Verified ${h(c.verified)}` : "Not verified"}</small>` : ""}`;
  const cell = slot => {
    const b=panel.breakers.find(b=>breakerSlots(b).includes(slot));
    if(!b)return `<td>${slot}</td><td>Unassigned</td>`;
    const cs=b.circuits.filter(c=>c.handles.some(h=>b.slot+2*(b.type==="standard"?h:Math.floor(h/2))===slot))
      .map(c=>projectCircuit(b,c)).sort((a,z)=>a.handles[0]-z.handles[0]);
    if(!cs.length)return `<td>${slot}</td><td>Unlabeled ${h(b.type)} breaker</td>`;
    const content=c=>c.slot===slot?description(c):`Part of ${h(label(c))}`;
    if(cs.length>1)return `<td colspan="2" class="tandem-cell"><table class="tandem"><tbody>${cs.map(c=>`<tr><td>${h(label(c))}</td><td>${content(c)}</td></tr>`).join("")}</tbody></table></td>`;
    return `<td>${cs[0].slot===slot?h(label(cs[0])):slot}</td><td>${content(cs[0])}</td>`;
  };
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${h(panel.name)} — BreakerBoard</title>
  <style>body{font-family:Arial,sans-serif;margin:0.3in;color:#111}main{width:${width}in;max-width:100%;${cutline ? "outline:1px dashed #888;outline-offset:5px;" : ""}}h1{font-size:1.6em;margin:0 0 6px}p{margin:4px 0}table{border-collapse:collapse;width:100%;font-size:${font}pt;margin-top:16px;table-layout:fixed}td,th{border:1px solid #555;padding:7px;vertical-align:top;overflow-wrap:anywhere}th:nth-child(1),th:nth-child(3){width:8%}tr{break-inside:avoid}.tandem-cell{padding:0}.tandem{margin:0}.tandem td{border:0}.tandem td:first-child{width:16%}.tandem tr+tr td{border-top:1px solid #aaa}ul{padding-left:15px;margin:4px 0}small,footer{font-size:8pt}footer{margin-top:12px}button{padding:12px;margin-bottom:20px}@media print{button{display:none}body{margin:0}main{max-width:none}@page{size:${{letter:"Letter",a4:"A4",legal:"Legal"}[paper]} ${orientation};margin:0.3in}}</style>
  <button onclick="window.print()">Print / Save as PDF</button><main><h1>${h(panel.name)}</h1><p>${h(panel.location)}${panel.main_amps ? ` · ${panel.main_amps}A main` : ""} · ${panel.spaces} spaces</p>
  <table><thead><tr><th scope="col" aria-label="Odd space number">#</th><th scope="col">Circuit / serves</th><th scope="col" aria-label="Even space number">#</th><th scope="col">Circuit / serves</th></tr></thead><tbody>${Array.from({length:panel.spaces/2},(_,i)=>`<tr>${cell(i*2+1)}${cell(i*2+2)}</tr>`).join("")}</tbody></table>
  <footer>BreakerBoard · Printed ${new Date().toLocaleDateString()} · Recorded assignments; verify before electrical work.</footer></main></html>`;
}
