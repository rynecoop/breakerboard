/* Original directory UI and data helpers. No runtime dependencies or remote assets. */
export const kinds = ["outlet", "light", "switch", "appliance", "equipment", "other"];
export const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g,
  char => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[char]);
export const uid = () => crypto.randomUUID();
export const label = c => Array.from({length:c.poles}, (_, i) => c.slot + i * 2).join("/") + c.tandem;
export const rooms = c => [...new Set(c.fixtures.map(f => f.room))].join(", ");
export function matches(c, query) {
  const haystack = [label(c), c.name, c.notes, ...c.fixtures.flatMap(f => [f.room, f.name, f.kind, f.notes])].join(" ").toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(word => haystack.includes(word));
}
export function validate(document) {
  const check = (ok, text) => { if (!ok) throw new Error(text); };
  const text = (s, n, required=false) => typeof s === "string" && s.length <= n && (!required || s.trim());
  const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const keys = (o, expected) => o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).sort().join() === expected.sort().join();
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
      check(keys(c,["id","slot","poles","tandem","amps","name","notes","verified","fixtures"]), "Invalid circuit fields."); id(c.id);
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
        check(keys(f,["id","room","name","kind","notes"]), "Invalid fixture fields."); id(f.id);
        check(text(f.room,200,true) && text(f.name,200,true) && kinds.includes(f.kind) && text(f.notes,2000), "Each fixture needs a room and name.");
      }
    }
  }
  check(new TextEncoder().encode(JSON.stringify(document)).length <= 2000000, "Directory exceeds 2 MB.");
  return document;
}

export function printHTML(panel, {width=7.5, font=10, details=true}={}) {
  width = Math.min(11, Math.max(2, Number(width) || 7.5));
  font = Math.min(16, Math.max(7, Number(font) || 10));
  const h = escapeHTML;
  const cell = slot => {
    const cs = panel.circuits.filter(c => c.slot === slot).sort((a,b)=>a.tandem.localeCompare(b.tandem));
    if (!cs.length) {
      const parent = panel.circuits.find(c => c.slot < slot && Array.from({length:c.poles-1},(_,i)=>c.slot+(i+1)*2).includes(slot));
      return `<td>${slot}</td><td>${parent ? `Part of ${h(label(parent))}` : "Unassigned"}</td>`;
    }
    return `<td>${cs.map(c=>h(label(c))).join("<hr>")}</td><td>${cs.map(c=>`<strong>${h(c.name)}</strong> · ${c.amps}A${details && c.fixtures.length ? `<ul>${c.fixtures.map(f=>`<li>${h(f.room)}: ${h(f.name)}${f.notes ? ` — ${h(f.notes)}` : ""}</li>`).join("")}</ul>` : ""}${details && c.notes ? `<p>${h(c.notes)}</p>` : ""}${details ? `<small>${c.verified ? `Verified ${h(c.verified)}` : "Not verified"}</small>` : ""}`).join("<hr>")}</td>`;
  };
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${h(panel.name)} — BreakerBoard</title>
  <style>body{font-family:Arial,sans-serif;margin:0.3in;color:#111}main{width:${width}in;max-width:100%}h1{font-size:1.6em;margin:0 0 6px}p{margin:4px 0}table{border-collapse:collapse;width:100%;font-size:${font}pt;margin-top:16px;table-layout:fixed}td,th{border:1px solid #555;padding:7px;vertical-align:top;overflow-wrap:anywhere}th:nth-child(1),th:nth-child(3){width:8%}tr{break-inside:avoid}ul{padding-left:15px;margin:4px 0}small,footer{font-size:8pt}footer{margin-top:12px}button{padding:12px;margin-bottom:20px}@media print{button{display:none}@page{margin:0.3in}}</style>
  <button onclick="window.print()">Print / Save as PDF</button><main><h1>${h(panel.name)}</h1><p>${h(panel.location)}${panel.main_amps ? ` · ${panel.main_amps}A main` : ""} · ${panel.spaces} spaces</p>
  <table><thead><tr><th>Left</th><th>Circuit / serves</th><th>Right</th><th>Circuit / serves</th></tr></thead><tbody>${Array.from({length:panel.spaces/2},(_,i)=>`<tr>${cell(i*2+1)}${cell(i*2+2)}</tr>`).join("")}</tbody></table>
  <footer>BreakerBoard · Printed ${new Date().toLocaleDateString()} · Recorded assignments; verify before electrical work.</footer></main></html>`;
}
