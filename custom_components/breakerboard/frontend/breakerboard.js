import {escapeHTML as h, uid, label, rooms, matches, validate, kinds, printHTML} from "./core.js";

const styleURL = new URL("./style.css", import.meta.url).href;
const clone = value => structuredClone(value);
const button = (text, action, attrs="") => `<button type="button" data-action="${action}" ${attrs}>${text}</button>`;
const field = (name, title, value="", type="text", attrs="") => `<label>${title}<input name="${name}" type="${type}" value="${h(value)}" ${attrs}></label>`;
const option = (value, text, selected) => `<option value="${h(value)}" ${value === selected ? "selected" : ""}>${h(text)}</option>`;

class BreakerBoard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:"open"});
    this.doc = null; this.view = "panel"; this.query = ""; this.dirty = false;
    this.canEdit = false; this.busy = false; this.message = "";
    this.shadowRoot.addEventListener("click", e => this.clicked(e));
    this.shadowRoot.addEventListener("submit", e => this.submitted(e));
    this.shadowRoot.addEventListener("input", e => {
      if(e.target.name === "search") {
        this.query = e.target.value;
        this.shadowRoot.querySelector("#content").innerHTML = this.content();
      }
    });
    this.shadowRoot.addEventListener("change", e => {
      if(e.target.name === "panel") { this.panelId = e.target.value; this.render(); }
      if(e.target.name === "import") this.importFile(e.target.files[0]);
    });
    this.onUnload = e => { if(this.dirty || this.editor) { e.preventDefault(); e.returnValue = ""; } };
  }
  connectedCallback() {
    window.addEventListener("beforeunload", this.onUnload);
    if(this._hass && !this.doc && !this.loading) this.load();
    else this.render();
  }
  disconnectedCallback() {
    window.removeEventListener("beforeunload", this.onUnload);
    this.unsubscribe?.(); this.unsubscribe = null;
  }
  set hass(value) {
    this._hass = value;
    if(this.isConnected && !this.doc && !this.loading) this.load();
    else if(this.isConnected && this.doc && !this.unsubscribe && !this.subscribing) this.subscribe();
  }
  setConfig(config) { this.config = config; if(config.panel_id) this.panelId = config.panel_id; }
  getCardSize() { return 12; }
  getGridOptions() { return {columns:24, min_columns:12, rows:12}; }
  static getStubConfig() { return {}; }
  async subscribe() {
    if(this.unsubscribe || this.subscribing || !this._hass?.connection) return;
    this.subscribing = true;
    try {
      const unsub = await this._hass.connection.subscribeMessage(event => {
        if(event.revision === -1) { this.message = "Integration unloaded. Reload after adding it again."; this.render(); return; }
        if(!this.doc || event.revision <= this.doc.revision || this.busy) return;
        if(this.dirty || this.editor) {
          this.message = "Another device saved changes. Export your work before reloading.";
          this.showMessage();
        } else this.load();
      }, {type:"breakerboard/subscribe"});
      if(this.isConnected) this.unsubscribe = unsub; else unsub();
    } catch(err) {
      this.message = `Live updates unavailable: ${err.message || err}. Use Reload to refresh.`;
      this.showMessage();
    } finally { this.subscribing = false; }
  }
  async load() {
    this.loading = true;
    try {
      const result = await this._hass.callWS({type:"breakerboard/get"});
      this.doc = validate(result.document); this.canEdit = result.can_edit;
      this.dirty = false; this.message = "";
      if(!this.doc.panels.some(p => p.id === this.panelId)) this.panelId = this.doc.panels[0]?.id;
      await this.subscribe();
    } catch(err) { this.message = `Could not load BreakerBoard: ${err.message || err}`; }
    finally { this.loading = false; if(this.isConnected) this.render(); }
  }
  get panel() { return this.doc?.panels.find(p => p.id === this.panelId); }
  get editable() { return this.canEdit && !this.config?.read_only; }
  showMessage() {
    const el = this.shadowRoot.querySelector("#message");
    if(el) { el.textContent = this.message; el.hidden = !this.message; }
  }
  render() {
    // Keep the circuit form intact when a background event arrives.
    if(this.editor) { this.showMessage(); return; }
    const p = this.panel;
    this.shadowRoot.innerHTML = `<link rel="stylesheet" href="${styleURL}">
      <main class="app">${this._hass?.panels && this.tagName === "BREAKERBOARD-PANEL" ? button("☰ Home Assistant", "ha-menu", 'aria-label="Open Home Assistant sidebar" class="ha-menu"') : ""}<header><div class="brand"><span class="brand-icon" aria-hidden="true">▥</span><div><span class="eyebrow">YOUR HOME, CIRCUIT BY CIRCUIT</span><h1>BreakerBoard<span class="version">ALPHA</span></h1></div></div>
      <div class="save-status">${this.dirty ? "Unsaved changes" : "Local to Home Assistant"}${this.editable && this.dirty ? button(this.busy ? "Saving…" : "Save changes", "save", `class="primary" ${this.busy ? "disabled" : ""}`) : ""}</div></header>
      <div id="message" role="status" class="notice" ${this.message ? "" : "hidden"}>${h(this.message)}</div>
      ${!this.doc ? `<section class="empty"><h2>${this.loading ? "Opening your directory…" : "Connect to your directory"}</h2>${button("Retry", "reload")}</section>` : `
      <section class="toolbar"><label class="panel-picker">Panel<select name="panel" aria-label="Panel">${this.doc.panels.map(x=>option(x.id,x.name,this.panelId)).join("")}</select></label>
      <div class="actions">${this.editable ? button("+ New panel", "new-panel") : ""}${button("Export backup", "export")}${this.editable ? button("Import", "import") : ""}${button("Reload", "reload")}${p ? button("Print sheet", "print", 'class="primary"') : ""}</div></section>
      <nav aria-label="Directory views">${[ ["panel","Panel"],["rooms","Rooms & fixtures"],["search","Find a circuit"] ].map(([key,title])=>button(title, `view-${key}`, `aria-pressed="${this.view === key}"`)).join("")}</nav>
      <div class="searchbar"><input type="search" name="search" aria-label="Search circuits, rooms and fixtures" placeholder="Find a room, outlet, appliance, or breaker…" value="${h(this.query)}"><span>Search ${this.view === "panel" ? "this panel" : "all panels"}</span></div>
      <div id="content">${this.content()}</div><footer>Free & open source · Your directory, under your control.<br>Recorded assignments only. Breaker positions do not indicate live power or switching.</footer>
      <input type="file" name="import" accept="application/json,.json" hidden>`}
      </main><dialog aria-labelledby="dialog-title"></dialog>`;
  }
  content() {
    if(!this.panel) return `<section class="empty"><span class="empty-icon">▥</span><h2>Every circuit deserves a clear label.</h2><p>Start with a panel. Add breakers as you map your home.</p>${this.editable ? button("Create your first panel", "new-panel", 'class="primary"') : "Ask a Home Assistant administrator to create a panel."}</section>`;
    if(this.view !== "panel") return this.directoryList();
    const p = this.panel, mapped = p.circuits.length, verified = p.circuits.filter(c=>c.verified).length;
    return `<div class="panel-title"><div><span class="eyebrow">${h(p.location || "ELECTRICAL DIRECTORY")}</span><h2>${h(p.name)}</h2><p>${p.main_amps ? `${p.main_amps}A main · ` : ""}${p.spaces} spaces · ${mapped} circuits · ${verified} verified</p></div>${this.editable ? button("Panel settings", "edit-panel") : ""}</div>
    <div class="board"><div class="board-top"><span class="screw"></span><span>PANEL DIRECTORY <small>ODD / EVEN</small></span><span class="screw"></span></div>
    <div class="board-grid">${Array.from({length:p.spaces},(_,i)=>this.slot(i+1)).join("")}</div>
    <div class="board-bottom"><span class="screw"></span><span>Tap a circuit to see what it serves</span><span class="screw"></span></div></div>
    <div class="legend"><span><i class="dot"></i>Verified mapping</span><span><i class="dot pending"></i>Needs verification</span></div>`;
  }
  slot(n) {
    const p = this.panel;
    const cs = p.circuits.filter(c=>c.slot === n).sort((a,b)=>a.tandem.localeCompare(b.tandem));
    const covered = p.circuits.find(c=>c.slot < n && Array.from({length:c.poles-1},(_,i)=>c.slot+(i+1)*2).includes(n));
    if(covered) return "";
    const poles = cs[0]?.poles || 1;
    const row = Math.ceil(n/2), col = n % 2 ? 1 : 2;
    return `<div class="slot ${col===2 ? "right" : "left"}" style="grid-row:${row} / span ${poles};grid-column:${col}">${cs.length ? cs.map(c=>`<button class="breaker ${this.query && !matches(c,this.query) ? "dimmed" : ""}" data-action="circuit" data-id="${h(c.id)}" aria-label="Breaker ${h(label(c))}: ${h(c.name)}">
      <span class="number">${h(label(c))}</span><span class="circuit-label"><strong>${h(c.name)}</strong><small>${h(rooms(c) || (c.fixtures.length ? "" : "No fixtures recorded"))}</small><span class="mapping"><i class="dot ${c.verified ? "" : "pending"}"></i>${c.verified ? "Verified" : "Check mapping"}${c.fixtures.length ? ` · ${c.fixtures.length} fixtures` : ""}</span></span><span class="handle" aria-hidden="true"><b>${c.amps}</b><i></i><small>AMP</small></span></button>`).join("") : `<button class="unassigned" data-action="empty-slot" data-slot="${n}" ${this.editable ? "" : "disabled"}><span class="number">${n}</span><span>${this.editable ? "+ Add breaker" : "Unassigned"}</span></button>`}${cs.length===1 && cs[0].tandem && this.editable ? button(`+ Add half ${cs[0].tandem === "A" ? "B" : "A"}`, "empty-slot", `class="add-half" data-slot="${n}" data-half="${cs[0].tandem === "A" ? "B" : "A"}"`) : ""}</div>`;
  }
  directoryList() {
    const results = this.doc.panels.flatMap(p=>p.circuits.filter(c=>matches(c,this.query)).map(c=>({p,c})));
    if(this.view === "search") return `<h2 class="list-heading">${results.length} matching circuits</h2><div class="results">${results.map(({p,c})=>this.resultCard(p,c)).join("") || '<p class="empty">No matches. Try a room name, fixture or breaker number.</p>'}</div>`;
    const groups = new Map();
    for(const {p,c} of results) for(const f of c.fixtures) {
      if(!matches({...c,fixtures:[f]}, this.query)) continue;
      if(!groups.has(f.room)) groups.set(f.room,[]);
      groups.get(f.room).push({p,c,f});
    }
    return `<h2 class="list-heading">Rooms & fixtures</h2>${[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([room,items])=>`<section class="room"><h3>${h(room)} <small>${items.length} fixtures</small></h3>${items.map(({p,c,f})=>`<button class="fixture-row" data-action="circuit" data-panel="${h(p.id)}" data-id="${h(c.id)}"><span class="fixture-kind">${h(f.kind)}</span><span><strong>${h(f.name)}</strong><small>${h(f.notes)}</small></span><span>${h(p.name)}<b>Breaker ${h(label(c))}</b></span></button>`).join("")}</section>`).join("") || '<section class="empty"><h3>No fixtures recorded yet.</h3><p>Open a breaker and add the rooms, lights and outlets it serves.</p></section>'}`;
  }
  resultCard(p,c) {
    return `<button class="result" data-action="circuit" data-panel="${h(p.id)}" data-id="${h(c.id)}"><span class="result-number">${h(label(c))}</span><span><strong>${h(c.name)}</strong><small>${h(p.name)} · ${c.amps}A · ${h(rooms(c) || "No rooms recorded")}</small><small>${h(c.fixtures.map(f=>f.name).join(" · "))}</small></span><span class="tag">${c.verified ? "Verified" : "Unverified"}</span></button>`;
  }
  async clicked(event) {
    if(this.busy) return;
    const target = event.target.closest("[data-action]");
    if(!target) return;
    const action = target.dataset.action;
    try {
      if(action === "ha-menu") this.dispatchEvent(new CustomEvent("hass-toggle-menu",{bubbles:true,composed:true}));
      else if(action.startsWith("view-")) { this.view = action.slice(5); this.render(); }
      else if(action === "new-panel") this.panelDialog();
      else if(action === "edit-panel") this.panelDialog(this.panel);
      else if(action === "circuit") {
        if(target.dataset.panel) this.panelId = target.dataset.panel;
        this.circuitDialog(this.panel.circuits.find(c=>c.id===target.dataset.id));
      }
      else if(action === "empty-slot" && this.editable) this.circuitDialog({id:uid(),slot:Number(target.dataset.slot),poles:1,tandem:target.dataset.half || "",amps:15,name:"",notes:"",verified:"",fixtures:[]});
      else if(action === "cancel") this.closeDialog();
      else if(action === "save") await this.save();
      else if(action === "reload") {
        if(!this.dirty || confirm("Discard unsaved changes and reload the saved directory?")) await this.load();
      }
      else if(action === "export") this.download();
      else if(action === "import") this.shadowRoot.querySelector('[name="import"]').click();
      else if(action === "print") this.printDialog();
      else if(action === "add-fixture") { this.readCircuitForm(); this.editor.value.fixtures.push({id:uid(),room:"",name:"",kind:"outlet",notes:""}); this.drawCircuitForm(); }
      else if(action === "remove-fixture") { this.readCircuitForm(); this.editor.value.fixtures.splice(Number(target.dataset.index),1); this.drawCircuitForm(); }
      else if(action === "remove-circuit") {
        if(confirm("Remove this circuit and all its fixture records? Save changes to commit the removal.")) {
          this.panel.circuits = this.panel.circuits.filter(c=>c.id!==this.editor.value.id); this.dirty = true; this.closeDialog();
        }
      }
      else if(action === "remove-panel") {
        if(confirm("Remove this panel and all of its circuit records? Export a backup first if needed.")) {
          this.doc.panels = this.doc.panels.filter(p=>p.id!==this.panelId); this.panelId = this.doc.panels[0]?.id; this.dirty = true; this.closeDialog();
        }
      }
    } catch(err) { this.error(err); }
  }
  openDialog(markup, mode) {
    const d = this.shadowRoot.querySelector("dialog");
    d.innerHTML = markup;
    d.addEventListener("cancel", e=>{ e.preventDefault(); this.closeDialog(); }, {once:true});
    if(!d.open) d.showModal();
    this.dialogMode = mode;
  }
  closeDialog() {
    this.shadowRoot.querySelector("dialog")?.close(); this.editor = null; this.dialogMode = null; this.render();
  }
  panelDialog(p) {
    this.editor = {type:"panel",value:p ? clone(p) : {id:uid(),name:"",location:"",spaces:30,main_amps:0,circuits:[]}};
    const v = this.editor.value;
    this.openDialog(`<form id="panel-form"><div class="dialog-head"><div><span class="eyebrow">MAKE IT YOURS</span><h2 id="dialog-title">${p ? "Panel settings" : "Create a panel"}</h2></div>${button("Close", "cancel")}</div>
      ${field("name","Panel name",v.name,"text",'required maxlength="200" placeholder="Main panel"')}${field("location","Location",v.location,"text",'maxlength="200" placeholder="Basement"')}
      <div class="form-grid">${field("spaces","Numbered spaces",v.spaces,"number",'min="2" max="120" step="2" required')}${field("main_amps","Main rating (A; 0 if unknown)",v.main_amps,"number",'min="0" max="2000" required')}</div>
      <p class="hint">US layout: odd spaces left, even spaces right. Resizing keeps existing breakers and rejects layouts that no longer fit.</p><p class="form-error" role="alert"></p><div class="dialog-actions">${p ? button("Delete panel", "remove-panel", 'class="danger"') : ""}<button class="primary" type="submit">Apply panel</button></div></form>`,"panel");
  }
  circuitDialog(c) {
    this.editor = {type:"circuit",value:clone(c)};
    if(!this.editable) {
      this.openDialog(`<div class="dialog-head"><div><span class="eyebrow">BREAKER ${h(label(c))} · ${c.amps}A</span><h2 id="dialog-title">${h(c.name)}</h2></div>${button("Close","cancel")}</div><p>${h(c.notes)}</p><p>${c.verified ? `Verified ${h(c.verified)}` : "Mapping not verified"}</p>${c.fixtures.map(f=>`<section class="fixture-view"><strong>${h(f.room)} · ${h(f.name)}</strong><p>${h(f.kind)}${f.notes ? ` · ${h(f.notes)}` : ""}</p></section>`).join("") || "<p>No fixtures recorded.</p>"}`,"view");
      return;
    }
    this.drawCircuitForm();
  }
  drawCircuitForm() {
    const c = this.editor.value;
    this.openDialog(`<form id="circuit-form"><div class="dialog-head"><div><span class="eyebrow">${h(this.panel.name)} · BREAKER ${h(label(c))}</span><h2 id="dialog-title">What does this circuit serve?</h2></div>${button("Close","cancel")}</div>
      ${field("name","Circuit name",c.name,"text",'required maxlength="200" placeholder="Kitchen lights"')}
      <div class="form-grid four">${field("slot","Starting space",c.slot,"number",`required min="1" max="${this.panel.spaces}"`)}${field("amps","Rating (A)",c.amps,"number",'required min="1" max="1200"')}<label>Poles<select name="poles">${[1,2,3].map(n=>option(String(n),String(n),String(c.poles))).join("")}</select></label><label>Tandem half<select name="tandem">${[["","Full space"],["A","Half A"],["B","Half B"]].map(([v,t])=>option(v,t,c.tandem)).join("")}</select></label></div>
      <p class="hint">Two-pole breakers occupy spaces on the same side, such as 2/4. Tandem A and B are separate circuits in one space.</p>
      <label>Circuit notes<textarea name="notes" maxlength="5000" rows="2" placeholder="Anything useful to know">${h(c.notes)}</textarea></label>
      ${field("verified","Mapping verified on (leave blank until checked)",c.verified,"date")}
      <div class="section-head"><h3>Rooms & fixtures <small>${c.fixtures.length}</small></h3>${button("+ Add fixture","add-fixture")}</div>
      <div class="fixtures">${c.fixtures.map((f,i)=>`<fieldset><legend>Fixture ${i+1}</legend><div class="form-grid">${field(`room-${i}`,"Room",f.room,"text",'required maxlength="200" placeholder="Kitchen"')}${field(`fixture-${i}`,"Fixture / location",f.name,"text",'required maxlength="200" placeholder="Outlet beside refrigerator"')}</div><div class="form-grid"><label>Type<select name="kind-${i}">${kinds.map(k=>option(k,k,f.kind)).join("")}</select></label>${field(`fixture-notes-${i}`,"Notes",f.notes,"text",'maxlength="2000" placeholder="GFCI protected, etc."')}</div>${button("Remove fixture","remove-fixture",`class="text-button danger" data-index="${i}"`)}</fieldset>`).join("") || '<p class="hint">Add individual lights, outlets or equipment so anyone can find the right breaker.</p>'}</div>
      <p class="form-error" role="alert"></p><div class="dialog-actions">${this.panel.circuits.some(x=>x.id===c.id) ? button("Delete circuit","remove-circuit",'class="danger"') : ""}<button type="submit" class="primary">Apply circuit</button></div><p class="hint">Apply stages your edit. Use Save changes to store it in Home Assistant.</p></form>`,"circuit");
  }
  readCircuitForm() {
    const form = this.shadowRoot.querySelector("#circuit-form"), data = new FormData(form), c = this.editor.value;
    Object.assign(c,{name:data.get("name"),slot:Number(data.get("slot")),amps:Number(data.get("amps")),poles:Number(data.get("poles")),tandem:data.get("tandem"),notes:data.get("notes"),verified:data.get("verified")});
    c.fixtures.forEach((f,i)=>Object.assign(f,{room:data.get(`room-${i}`),name:data.get(`fixture-${i}`),kind:data.get(`kind-${i}`),notes:data.get(`fixture-notes-${i}`)}));
  }
  submitted(event) {
    event.preventDefault();
    if(this.busy) return;
    try {
      if(event.target.id === "panel-form") {
        const data = new FormData(event.target), p = this.editor.value;
        Object.assign(p,{name:data.get("name"),location:data.get("location"),spaces:Number(data.get("spaces")),main_amps:Number(data.get("main_amps"))});
        const candidate = clone(this.doc), i = candidate.panels.findIndex(x=>x.id===p.id);
        if(i<0) candidate.panels.push(p); else candidate.panels[i]=p;
        this.doc = validate(candidate); this.panelId = p.id; this.dirty = true; this.closeDialog();
      } else if(event.target.id === "circuit-form") {
        this.readCircuitForm();
        const candidate = clone(this.doc), p = candidate.panels.find(x=>x.id===this.panelId), c = this.editor.value;
        const i = p.circuits.findIndex(x=>x.id===c.id);
        if(i<0) p.circuits.push(c); else p.circuits[i]=c;
        this.doc=validate(candidate); this.dirty=true; this.closeDialog();
      } else if(event.target.id === "print-form") {
        const data=new FormData(event.target);
        const popup=window.open("", "_blank");
        if(!popup) throw new Error("Allow popups to open the print sheet.");
        popup.opener=null;
        popup.document.open(); popup.document.write(printHTML(this.panel,{width:data.get("width"),font:data.get("font"),details:data.has("details")})); popup.document.close();
        this.closeDialog();
      }
    } catch(err) { this.error(err); }
  }
  error(err) {
    const text = err.message || String(err);
    const field = this.shadowRoot.querySelector(".form-error");
    if(this.editor && field) field.textContent=text;
    else { this.message=text; this.showMessage(); }
  }
  async save() {
    if(!this.editable || this.busy) return;
    this.busy=true; this.render();
    try {
      const result=await this._hass.callWS({type:"breakerboard/save",document:validate(clone(this.doc))});
      this.doc=validate(result.document); this.canEdit=result.can_edit; this.dirty=false; this.message="Directory saved.";
    } catch(err) { this.message=err.message || String(err); }
    finally { this.busy=false; this.render(); }
  }
  download() {
    const blob=new Blob([JSON.stringify(this.doc,null,2)],{type:"application/json"}), url=URL.createObjectURL(blob);
    const a=document.createElement("a"); a.href=url; a.download="breakerboard-backup.json"; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async importFile(file) {
    try {
      if(!file) return;
      if(file.size>2000000) throw new Error("Backup exceeds 2 MB.");
      const candidate=validate(JSON.parse(await file.text()));
      if(!confirm("Replace this directory with the imported backup? Changes remain unsaved until you choose Save changes.")) return;
      candidate.revision=this.doc.revision;
      this.doc=candidate; this.panelId=candidate.panels[0]?.id; this.dirty=true; this.message="Backup imported. Review it, then Save changes."; this.render();
    } catch(err) { this.error(err); }
    finally { const f=this.shadowRoot.querySelector('[name="import"]'); if(f) f.value=""; }
  }
  printDialog() {
    this.editor={type:"print"};
    this.openDialog(`<form id="print-form"><div class="dialog-head"><div><span class="eyebrow">READY FOR THE PANEL DOOR</span><h2 id="dialog-title">Print your directory</h2></div>${button("Close","cancel")}</div><p>Make a compact legend or a detailed reference sheet. Your browser can print it or save it as a PDF.</p><div class="form-grid">${field("width","Legend width (inches)",7.5,"number",'min="2" max="11" step="0.1" required')}${field("font","Label font size (pt)",10,"number",'min="7" max="16" required')}</div><label class="checkbox"><input type="checkbox" name="details" checked> Include fixtures, notes and verification dates</label><p class="hint">Choose a paper size that fits your legend width. In the print dialog use 100% scale; long directories may span multiple sheets. Unsaved edits are included.</p><p class="form-error" role="alert"></p><div class="dialog-actions"><button class="primary" type="submit">Open print sheet</button></div></form>`,"print");
  }
}

if(!customElements.get("breakerboard-card")) customElements.define("breakerboard-card",BreakerBoard);
if(!customElements.get("breakerboard-panel")) customElements.define("breakerboard-panel",class extends BreakerBoard {});
window.customCards=window.customCards || [];
if(!window.customCards.some(c=>c.type==="breakerboard-card")) window.customCards.push({type:"breakerboard-card",name:"BreakerBoard",description:"A visual, searchable panel directory. Free, local and editable."});
