import {escapeHTML as h, uid, label, rooms, matches, validate, kinds, printHTML,
  roomNames, numberedFixtures, copyFixture, needsVerification, localDate, printPresets, printOptions} from "./core.js?v=0.4.3";
import {photoIds,makeBackup,parseBackup,preparePhoto,monitorCompatible,monitorReading,MAX_BACKUP_BYTES} from "./media.js?v=0.4.3";

const styleURL = new URL("./style.css?v=0.4.3", import.meta.url).href;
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
    this.inventory={devices:[],entities:[]}; this.photoCache=new Map(); this.photoRequests=new Map(); this.pendingPhotos={};
    this.shadowRoot.addEventListener("click", e => this.clicked(e));
    this.shadowRoot.addEventListener("submit", e => this.submitted(e));
    this.shadowRoot.addEventListener("input", e => {
      if(e.target.name === "search") {
        this.query = e.target.value;
        this.shadowRoot.querySelector("#content").innerHTML = this.content();
        this.hydrate();
      }
      if(e.target.matches("[data-entity-input]")) this.showEntityResults(e.target,e.target.value);
      if(e.target.closest("#circuit-form") && /^(name|slot|amps|poles|tandem|room-\d+|fixture-\d+|kind-\d+|entity-\d+)$/.test(e.target.name)) this.invalidateVerification();
      if(e.target.closest("#print-form") && ["width","font"].includes(e.target.name)) this.shadowRoot.querySelector('[name="preset"]').value="custom";
    });
    this.shadowRoot.addEventListener("change", e => {
      if(e.target.name === "panel") { this.panelId = e.target.value; this.render(); }
      if(e.target.name === "import") this.importFile(e.target.files[0]);
      if(e.target.matches('[data-photo-input]')) this.attachPhoto(e.target.files[0],Number(e.target.dataset.photoInput));
      if(e.target.closest("#circuit-form") && ["poles","tandem"].includes(e.target.name)) this.invalidateVerification();
      if(/^(device|entity)-\d+$/.test(e.target.name)) this.bindingChanged(e.target);
      if(e.target.closest("#print-form")) {
        if(e.target.name === "preset") this.applyPrintPreset(e.target.value);
        else if(e.target.name === "units") this.changePrintUnits(e.target.value);
        else this.shadowRoot.querySelector('[name="preset"]').value="custom";
      }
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
    this.updateReadings();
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
      this.pendingPhotos={};
      if(this.canEdit) {
        try { this.inventory=await this._hass.callWS({type:"breakerboard/inventory"}); this.inventoryError=""; }
        catch { this.inventoryError="Device suggestions could not be loaded. You can still enter an entity ID."; }
      }
      this.dirty = false; this.message = ""; this.undoSnapshot=null; this.savedSnapshot=clone(this.doc);
      if(!this.doc.panels.some(p => p.id === this.panelId)) this.panelId = this.doc.panels[0]?.id;
      await this.subscribe();
    } catch(err) { this.message = `Could not load BreakerBoard: ${err.message || err}`; }
    finally { this.loading = false; if(this.isConnected) this.render(); }
  }
  get selectedPanel() { return this.doc?.panels.find(p => p.id === this.panelId); }
  get editable() { return this.canEdit && !this.config?.read_only; }
  showMessage() {
    const el = this.shadowRoot.querySelector("#message");
    if(el) { el.textContent = this.message; el.hidden = !this.message; }
  }
  render() {
    // Keep the circuit form intact when a background event arrives.
    if(this.editor) { this.showMessage(); return; }
    const p = this.selectedPanel;
    this.shadowRoot.innerHTML = `<link rel="stylesheet" href="${styleURL}">
      <main class="app">${this._hass?.panels && this.tagName === "BREAKERBOARD-PANEL" ? button("☰ Home Assistant", "ha-menu", 'aria-label="Open Home Assistant sidebar" class="ha-menu"') : ""}<header><div class="brand"><span class="brand-icon" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="40" height="40"><rect width="100" height="100" rx="23" fill="#35d5b2"/><rect x="22" y="16" width="56" height="68" rx="8" fill="#101820"/><rect x="29" y="28" width="17" height="11" rx="3" fill="#35d5b2"/><rect x="54" y="28" width="17" height="11" rx="3" fill="#35d5b2"/><rect x="29" y="45" width="17" height="11" rx="3" fill="#35d5b2"/><rect x="54" y="45" width="17" height="11" rx="3" fill="#35d5b2"/><rect x="29" y="62" width="17" height="11" rx="3" fill="#35d5b2"/><rect x="54" y="62" width="17" height="11" rx="3" fill="#35d5b2"/><path d="M50 24V77" stroke="#35d5b2" stroke-width="2"/></svg></span><div><span class="eyebrow">YOUR ELECTRICAL DIRECTORY</span><h1>BreakerBoard</h1></div></div>
      <div class="save-status">${this.dirty ? "Unsaved changes" : "Saved locally"}${this.editable && this.dirty ? button(this.busy ? "Saving…" : "Save changes", "save", `class="primary" ${this.busy ? "disabled" : ""}`) : ""}</div></header>
      <div id="message" role="status" class="notice" ${this.message ? "" : "hidden"}>${h(this.message)}</div>
      ${!this.doc ? `<section class="empty"><h2>${this.loading ? "Opening your directory…" : "Connect to your directory"}</h2>${button("Retry", "reload")}</section>` : `
      <section class="toolbar"><label class="panel-picker">Panel<select name="panel" aria-label="Panel">${this.doc.panels.map(x=>option(x.id,x.name,this.panelId)).join("")}</select></label>
      <div class="actions">${p ? button("Print sheet", "print", 'class="primary"') : ""}<details class="more-actions"><summary>More options</summary><div>${this.editable ? button("+ New panel", "new-panel") : ""}${button("Back up directory", "export")}${this.editable ? button("Restore directory", "import") : ""}${this.editable && !this.dirty && this.undoSnapshot ? button("Undo last saved change","undo") : ""}${button("Reload", "reload")}</div></details></div></section>
      <nav aria-label="Directory views">${[ ["panel","Panel"],["rooms","Rooms"],["search","Find a breaker"],["mapping","Check labels"],["energy","Energy"] ].map(([key,title])=>button(title, `view-${key}`, `aria-pressed="${this.view === key}"`)).join("")}</nav>
      <div class="searchbar"><input type="search" name="search" aria-label="Search circuits, rooms and fixtures" placeholder="Search lights, outlets, rooms…" value="${h(this.query)}"><span>Search ${["panel","mapping"].includes(this.view) ? "this panel" : "all panels"}</span></div>
      <div id="content">${this.content()}</div><footer>Free & open source · Your directory, under your control.<br>Recorded assignments only. Breaker positions do not indicate live power or switching.</footer>
      <input type="file" name="import" accept="application/json,.json" hidden>`}
      </main><dialog aria-labelledby="dialog-title"></dialog>`;
    this.hydrate();
  }
  content() {
    if(!this.selectedPanel) return `<section class="empty"><span class="empty-icon">▥</span><h2>Let’s set up your breaker box.</h2><p>Add your breaker box, then label what each breaker powers.</p>${this.editable ? button("Create your first panel", "new-panel", 'class="primary"') : "Ask a Home Assistant administrator to create a panel."}</section>`;
    if(this.view === "mapping") return this.mappingContent();
    if(this.view === "energy") {
      const entries=this.doc.panels.flatMap(p=>p.circuits.filter(c=>c.power_entity_id || c.energy_entity_id).map(c=>({p,c})));
      return `<h2 class="list-heading">Energy monitoring</h2><p class="hint">Optional readings from linked whole-breaker sensors. Readings are not added together.</p><div class="results">${entries.map(({p,c})=>this.resultCard(p,c)).join("") || "<p>No energy sensors linked. Open a breaker and choose Energy monitoring to connect one.</p>"}</div>`;
    }
    if(this.view !== "panel") return this.directoryList();
    const p = this.selectedPanel, mapped = new Set(p.circuits.flatMap(c=>Array.from({length:c.poles},(_,i)=>c.slot+i*2))).size, verified = p.circuits.filter(c=>c.verified).length;
    return `<div class="panel-title"><div><span class="eyebrow">${h(p.location || "ELECTRICAL DIRECTORY")}</span><h2>${h(p.name)}</h2><p>${p.main_amps ? `${p.main_amps}A main · ` : ""}${mapped} of ${p.spaces} spaces labeled</p><progress aria-label="Spaces labeled" max="${p.spaces}" value="${mapped}"></progress></div>${this.editable ? `<div class="actions">${button("Quick label","quick-label",'class="primary"')}${button("Panel settings", "edit-panel")}</div>` : ""}</div>
    <div class="board"><div class="board-top"><span class="screw"></span><span>BREAKER DIRECTORY</span><span class="screw"></span></div>
    <div class="board-grid">${Array.from({length:p.spaces},(_,i)=>this.slot(i+1)).join("")}</div>
    <div class="board-bottom"><span class="screw"></span><span>Select a breaker to see what it powers</span><span class="screw"></span></div></div>
    <div class="legend"><span><i class="dot"></i>Checked</span><span><i class="dot pending"></i>Not checked</span></div>`;
  }
  slot(n) {
    const p = this.selectedPanel;
    const cs = p.circuits.filter(c=>c.slot === n).sort((a,b)=>a.tandem.localeCompare(b.tandem));
    const covered = p.circuits.find(c=>c.slot < n && Array.from({length:c.poles-1},(_,i)=>c.slot+(i+1)*2).includes(n));
    if(covered) return "";
    const poles = cs[0]?.poles || 1;
    const row = Math.ceil(n/2), col = n % 2 ? 1 : 2;
    return `<div class="slot ${cs.length===2 && cs.every(c=>c.tandem) ? "split-slot" : ""} ${col===2 ? "right" : "left"}" style="grid-row:${row} / span ${poles};grid-column:${col}">${cs.length ? cs.map(c=>`<button class="breaker ${this.query && !this.matchesCircuit(c,this.query) ? "dimmed" : ""}" data-action="circuit" data-id="${h(c.id)}" aria-label="Breaker ${h(label(c))}: ${h(c.name)}">
      <span class="number">${h(label(c))}</span><span class="circuit-label"><strong>${h(c.name)}</strong><small>${h(rooms(c) || (c.fixtures.length ? "" : ""))}</small><span class="mapping"><i class="dot ${c.verified ? "" : "pending"}"></i>${c.verified ? "Verified" : "Not checked"}${c.fixtures.length ? ` · ${c.fixtures.length} fixtures` : ""}</span>${this.monitorMarkup(c)}</span><span class="handle" aria-hidden="true"><b>${c.amps}</b><i></i><small>AMP</small></span></button>`).join("") : `<button class="unassigned" data-action="empty-slot" data-slot="${n}" ${this.editable ? "" : "disabled"}><span class="number">${n}</span><span>${this.editable ? "+ Add breaker" : "Unassigned"}</span></button>`}${cs.length===1 && cs[0].tandem && this.editable ? button(`+ Add half ${cs[0].tandem === "A" ? "B" : "A"}`, "empty-slot", `class="add-half" data-slot="${n}" data-half="${cs[0].tandem === "A" ? "B" : "A"}"`) : ""}</div>`;
  }
  directoryList() {
    const results = this.doc.panels.flatMap(p=>p.circuits.filter(c=>this.matchesCircuit(c,this.query)).map(c=>({p,c})));
    if(this.view === "search") return `<h2 class="list-heading">${results.length} matching circuits</h2><div class="results">${results.map(({p,c})=>this.resultCard(p,c)).join("") || '<p class="empty">No matches. Try a room name, fixture or breaker number.</p>'}</div>`;
    const groups = new Map();
    for(const {p,c} of results) for(const f of c.fixtures) {
      if(!this.matchesCircuit({...c,fixtures:[f]}, this.query)) continue;
      if(!groups.has(f.room)) groups.set(f.room,[]);
      groups.get(f.room).push({p,c,f});
    }
    return `<h2 class="list-heading">Rooms & fixtures</h2>${[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([room,items])=>`<section class="room"><h3>${h(room)} <small>${items.length} fixtures</small></h3>${items.map(({p,c,f})=>`<div class="fixture-row"><button class="fixture-open" data-action="circuit" data-panel="${h(p.id)}" data-id="${h(c.id)}"><span class="fixture-kind">${h(f.kind)}</span><span><strong>${h(f.name)}</strong><small>${h(f.notes)}</small></span><span>${h(p.name)}<b>Breaker ${h(label(c))}</b></span></button>${f.photo_id ? this.photoMarkup(f,"thumbnail") : ""}${this.fixtureLinks(f)}</div>`).join("")}</section>`).join("") || '<section class="empty"><h3>No fixtures recorded yet.</h3><p>Open a breaker and add the rooms, lights and outlets it serves.</p></section>'}`;
  }
  resultCard(p,c) {
    return `<button class="result" data-action="circuit" data-panel="${h(p.id)}" data-id="${h(c.id)}"><span class="result-number">${h(label(c))}</span><span><strong>${h(c.name)}</strong><small>${h(p.name)} · ${c.amps}A · ${h(rooms(c) || "No rooms recorded")}</small><small>${h(c.fixtures.map(f=>f.name).join(" · "))}</small></span><span class="tag">${c.verified ? "Verified" : "Unverified"}</span></button>`;
  }
  mappingContent() {
    const p=this.selectedPanel, verified=p.circuits.filter(c=>c.verified).length, pending=needsVerification(p).filter(c=>this.matchesCircuit(c,this.query));
    return `<section class="mapping-progress"><div><span class="eyebrow">ONE CIRCUIT AT A TIME</span><h2>Map ${h(p.name)}</h2><p>${verified} of ${p.circuits.length} recorded circuits have a verification date.</p><progress aria-label="Verified circuits" max="${p.circuits.length || 1}" value="${verified}"></progress></div>${this.editable && pending.length ? button("Review next circuit","next-circuit",'class="primary"') : ""}</section>
      <p class="hint">Open a circuit, add the fixtures you identify, and confirm the date after checking its mapping. Adding or changing an assignment clears its earlier verification date.</p>
      <h3>${pending.length} ${this.query ? "matching " : ""}circuits to check</h3>${pending.map(c=>this.resultCard(p,c)).join("") || `<section class="empty"><h3>${this.query ? "No unchecked circuits match this search." : p.circuits.length ? "Every recorded circuit has a verification date." : "Add your breakers to start mapping."}</h3>${p.circuits.length ? "" : button("Open panel","view-panel")}</section>`}`;
  }
  reviewNext(exclude="") {
    const next=needsVerification(this.selectedPanel).find(c=>c.id!==exclude && this.matchesCircuit(c,this.query));
    if(next) this.circuitDialog(next);
    else { this.message="No other unchecked circuits in this view. Save changes to keep your progress."; this.showMessage(); }
  }
  invalidateVerification() {
    if(this.editor?.type !== "circuit") return;
    this.editor.value.verified="";
    const input=this.shadowRoot.querySelector('[name="verified"]');
    if(input) input.value="";
  }
  fixturesForDraft() {
    return [...this.doc.panels.flatMap(p=>p.circuits.filter(c=>c.id!==this.editor.value.id).flatMap(c=>c.fixtures)),...this.editor.value.fixtures];
  }
  matchesCircuit(c,query) {
    const extra=c.fixtures.flatMap(f=>[this._hass?.states?.[f.entity_id]?.attributes?.friendly_name || "",this.inventory.devices.find(d=>d.id===f.device_id)?.name || ""]).join(" ");
    return matches(c,query,extra);
  }
  monitorMarkup(c) {
    return `<span class="monitor-readings">${["power","energy"].filter(kind=>c[`${kind}_entity_id`]).map(kind=>`<span>${kind==="power" ? "Whole circuit" : "Energy counter"}: <b data-monitor-id="${h(c[`${kind}_entity_id`])}" data-monitor-kind="${kind}">${h(monitorReading(this._hass?.states,c[`${kind}_entity_id`],kind))}</b></span>`).join("")}</span>`;
  }
  monitorLinks(c) {
    return `<div class="linked-fixture">${["power","energy"].filter(kind=>c[`${kind}_entity_id`]).map(kind=>button(`${kind==="power" ? "Power" : "Energy"} sensor details`,"entity-info",`class="entity-link" data-entity="${h(c[`${kind}_entity_id`])}" ${this._hass?.states?.[c[`${kind}_entity_id`]] ? "" : "disabled"}`)).join("")}</div>`;
  }
  fixtureLinks(f) {
    const state=this._hass?.states?.[f.entity_id], device=this.inventory.devices.find(d=>d.id===f.device_id);
    if(!f.entity_id && !f.device_id) return "";
    return `<div class="linked-fixture">${f.device_id ? `<span class="device-tag">${h(device?.name || "Linked device")}</span>${this.editable ? `<a href="/config/devices/device/${encodeURIComponent(f.device_id)}" class="device-link">Device details</a>` : ""}` : ""}${f.entity_id ? button(h(state?.attributes?.friendly_name || f.entity_id),"entity-info",`class="entity-link" data-entity="${h(f.entity_id)}" ${state ? "" : "disabled"}`)+`<span class="entity-status" data-linked-entity="${h(f.entity_id)}">${h(state?.state || "Not available")}</span>` : ""}</div>`;
  }
  photoMarkup(f,style="") {
    return `<img class="fixture-photo ${style}" data-photo-id="${h(f.photo_id)}" alt="Photo of ${h(f.name)}" loading="lazy">`;
  }
  updateReadings() {
    for(const element of this.shadowRoot.querySelectorAll("[data-monitor-id]")) element.textContent=monitorReading(this._hass?.states,element.dataset.monitorId,element.dataset.monitorKind);
    for(const element of this.shadowRoot.querySelectorAll("[data-linked-entity]")) element.textContent=this._hass?.states?.[element.dataset.linkedEntity]?.state || "Not available";
    for(const element of this.shadowRoot.querySelectorAll('button[data-entity]')) element.disabled=!this._hass?.states?.[element.dataset.entity];
  }
  async getPhoto(id) {
    if(this.pendingPhotos[id]) return this.pendingPhotos[id];
    if(this.photoCache.has(id)) return this.photoCache.get(id);
    if(!this.photoRequests.has(id)) this.photoRequests.set(id,this._hass.callWS({type:"breakerboard/photo/get",photo_id:id}).then(result=>{this.photoCache.set(id,result.data);return result.data;}).finally(()=>this.photoRequests.delete(id)));
    return this.photoRequests.get(id);
  }
  hydrate() {
    this.updateReadings();
    for(const img of this.shadowRoot.querySelectorAll("img[data-photo-id]")) {
      if(img.dataset.requested) continue;
      img.dataset.requested="true";
      this.getPhoto(img.dataset.photoId).then(data=>{if(img.isConnected) img.src=`data:image/jpeg;base64,${data}`;}).catch(err=>{if(img.isConnected) {img.alt="Photo unavailable";img.title=err.message || "Restore the photo from a backup";}});
    }
  }
  bindingChanged(element) {
    const index=element.name.split("-").at(-1), form=this.shadowRoot.querySelector("#circuit-form");
    const device=form.elements.namedItem(`device-${index}`), entity=form.elements.namedItem(`entity-${index}`);
    const linked=this.inventory.entities.find(e=>e.entity_id===entity.value.trim());
    if(element===device) {
      if(device.value && entity.value && linked?.device_id!==device.value) entity.value="";
      this.showEntityResults(entity,"");
    }
    if(element===entity && linked?.device_id && !device.value) device.value=linked.device_id;
    this.invalidateVerification();
  }
  entityChoices(deviceId="") {
    const choices=new Map(this.inventory.entities.filter(e=>!deviceId || e.device_id===deviceId).map(e=>[e.entity_id,e.name]));
    for(const [id,state] of Object.entries(this._hass?.states || {})) {
      if(!deviceId || choices.has(id)) choices.set(id,state.attributes?.friendly_name || choices.get(id) || id);
    }
    return [...choices].map(([id,name])=>({id,name:name || id})).sort((a,b)=>a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }
  monitorChoices(kind) {
    return Object.entries(this._hass?.states || {}).filter(([id,state])=>monitorCompatible(id,state,kind))
      .map(([id,state])=>({id,name:state.attributes?.friendly_name || id})).sort((a,b)=>a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }
  entityResults(choices,query="",selected="") {
    const normalize=value=>value.toLowerCase().replace(/[._-]+/g," ");
    const terms=normalize(query.trim()).split(/\s+/).filter(Boolean);
    const matches=choices.filter(({id,name})=>terms.every(term=>normalize(name+" "+id).includes(term)));
    return matches.slice(0,60).map(({id,name})=>`<button type="button" class="entity-choice" data-action="pick-entity" data-entity-id="${h(id)}" aria-pressed="${id===selected}"><strong>${h(name)}</strong><small>${h(id)}</small></button>`).join("")+
      (matches.length>60 ? '<p class="hint entity-result-note">Showing 60 matches. Type to narrow the list.</p>' : !matches.length ? '<p class="hint entity-result-note">No matching entities. Try another name or enter the entity ID manually.</p>' : "");
  }
  entityPicker(name,title,value,placeholder,choices=null) {
    return `<div class="entity-picker">${field(name,title,value,"text",`data-entity-input maxlength="255" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" placeholder="${h(placeholder)}"`)}
      ${button(choices ? "Hide entities" : "Browse entities","browse-entities",`class="entity-browse" aria-expanded="${!!choices}"`)}
      <div class="entity-results" role="group" aria-label="${h(title)} matches" ${choices ? "" : "hidden"}>${choices ? this.entityResults(choices,"",value) : ""}</div></div>`;
  }
  showEntityResults(input,query="") {
    const picker=input.closest(".entity-picker"), results=picker.querySelector(".entity-results"), browse=picker.querySelector(".entity-browse");
    const choices=input.name.startsWith("entity-") ? this.entityChoices(input.form.elements.namedItem(input.name.replace("entity-","device-")).value) : this.monitorChoices(input.name.split("_")[0]);
    results.innerHTML=this.entityResults(choices,query,input.value);
    results.hidden=false; browse.textContent="Hide entities"; browse.setAttribute("aria-expanded","true");
  }
  hideEntityResults(picker) {
    picker.querySelector(".entity-results").hidden=true;
    const browse=picker.querySelector(".entity-browse");
    browse.textContent="Browse entities"; browse.setAttribute("aria-expanded","false");
  }
  connectionFields(f,i) {
    const missing=f.device_id && !this.inventory.devices.some(d=>d.id===f.device_id);
    return `<details class="fixture-connections" ${f.device_id || f.entity_id ? "open" : ""}><summary>Home Assistant link (optional)</summary><p class="hint">Optional: connect this item to a device in Home Assistant.</p>
      <label>Home Assistant device<select name="device-${i}" aria-label="Home Assistant device">${option("","No device",f.device_id || "")}${missing ? option(f.device_id,"Saved device (not available)",f.device_id) : ""}${this.inventory.devices.map(d=>option(d.id,d.name,f.device_id)).join("")}</select></label>
      ${this.entityPicker(`entity-${i}`,"Home Assistant entity",f.entity_id || "","Search by name or entity ID",f.device_id && !f.entity_id ? this.entityChoices(f.device_id) : null)}${this.inventoryError ? `<p class="hint">${h(this.inventoryError)}</p>` : ""}${this.fixtureLinks(f)}</details>`;
  }
  monitoringFields(c) {
    return `<details class="energy-options" ${c.power_entity_id || c.energy_entity_id ? "open" : ""}><summary>Energy monitoring (optional)</summary><p class="hint">Link sensors that measure this entire circuit. A smart plug measures its appliance only; attach it to that fixture instead. Readings are shown as reported and are never added together.</p>
      <div class="form-grid">${this.entityPicker("power_entity_id","Whole-circuit power sensor",c.power_entity_id || "","Search power sensors")}${this.entityPicker("energy_entity_id","Whole-circuit energy sensor",c.energy_entity_id || "","Search energy sensors")}</div>${this.monitorMarkup(c)}${this.monitorLinks(c)}<p class="hint">Power is the current reading. Energy is the sensor counter, not a calculated daily total. Open the sensor in Home Assistant for its history.</p></details>`;
  }
  async attachPhoto(file,index) {
    if(!file || this.busy || this.editor?.type!=="circuit") return;
    const editor=this.editor;
    this.busy=true;
    const status=this.shadowRoot.querySelector(`[data-photo-status="${index}"]`);
    if(status) status.textContent="Preparing photo…";
    try {
      const data=await preparePhoto(file);
      const result=await this._hass.callWS({type:"breakerboard/photo/upload",data});
      const stored=await this._hass.callWS({type:"breakerboard/photo/get",photo_id:result.photo_id});
      this.photoCache.set(result.photo_id,stored.data);
      if(this.editor!==editor) return;
      this.readCircuitForm(); this.editor.value.fixtures[index].photo_id=result.photo_id; this.drawCircuitForm();
    } catch(err) {this.error(err);}
    finally {this.busy=false;if(status?.isConnected) status.textContent="";}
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
      else if(action === "quick-label" && this.editable) this.quickLabelDialog();
      else if(action === "edit-panel") this.panelDialog(this.selectedPanel);
      else if(action === "circuit") {
        if(target.dataset.panel) this.panelId = target.dataset.panel;
        this.circuitDialog(this.selectedPanel.circuits.find(c=>c.id===target.dataset.id));
      }
      else if(action === "empty-slot" && this.editable) this.circuitDialog({id:uid(),slot:Number(target.dataset.slot),poles:1,tandem:target.dataset.half || "",amps:15,name:"",notes:"",verified:"",fixtures:[]});
      else if(action === "cancel") this.closeDialog();
      else if(action === "save") await this.save();
      else if(action === "undo" && this.editable && !this.dirty && this.undoSnapshot) {
        const previous=clone(this.undoSnapshot);
        previous.revision=this.doc.revision;
        this.doc=validate(previous); this.dirty=true;
        if(!this.selectedPanel) this.panelId=this.doc.panels[0]?.id;
        await this.save();
      }
      else if(action === "reload") {
        if(!this.dirty || confirm("Discard unsaved changes and reload the saved directory?")) await this.load();
      }
      else if(action === "export") await this.download();
      else if(action === "import") this.shadowRoot.querySelector('[name="import"]').click();
      else if(action === "print") this.printDialog();
      else if(action === "next-circuit") this.reviewNext();
      else if(action === "verify-today") this.shadowRoot.querySelector('[name="verified"]').value=localDate();
      else if(action === "browse-entities") {
        const picker=target.closest(".entity-picker");
        if(picker.querySelector(".entity-results").hidden) this.showEntityResults(picker.querySelector("[data-entity-input]"));
        else this.hideEntityResults(picker);
      }
      else if(action === "pick-entity") {
        const picker=target.closest(".entity-picker"), input=picker.querySelector("[data-entity-input]");
        input.value=target.dataset.entityId;
        if(input.name.startsWith("entity-")) this.bindingChanged(input);
        this.hideEntityResults(picker);
        picker.querySelector(".entity-browse").focus();
      }
      else if(action === "entity-info") {
        if(this._hass?.states?.[target.dataset.entity]) this.dispatchEvent(new CustomEvent("hass-more-info",{detail:{entityId:target.dataset.entity},bubbles:true,composed:true}));
      }
      else if(action === "choose-photo") {const input=this.shadowRoot.querySelector(`[data-photo-input="${Number(target.dataset.index)}"]`);input.value="";input.click();}
      else if(action === "remove-photo") {this.readCircuitForm();delete this.editor.value.fixtures[Number(target.dataset.index)].photo_id;this.drawCircuitForm();}
      else if(action === "add-fixture") {
        this.readCircuitForm();
        if(this.editor.value.fixtures.length>=300) throw new Error("Use at most 300 fixtures per circuit.");
        const previous=this.editor.value.fixtures.at(-1);
        this.editor.value.fixtures.push({id:uid(),room:previous?.room || this.lastRoom || "",name:"",kind:previous?.kind || "outlet",notes:""});
        this.invalidateVerification(); this.drawCircuitForm();
      }
      else if(action === "add-numbered") this.addNumbered();
      else if(action === "duplicate-fixture") {
        this.readCircuitForm();
        if(this.editor.value.fixtures.length>=300) throw new Error("Use at most 300 fixtures per circuit.");
        const fixture=this.editor.value.fixtures[Number(target.dataset.index)];
        if(!fixture.room.trim() || !fixture.name.trim()) throw new Error("Give this fixture a room and name before duplicating it.");
        this.editor.value.fixtures.push(copyFixture(this.fixturesForDraft(),fixture));
        this.invalidateVerification(); this.drawCircuitForm();
      }
      else if(action === "remove-fixture") { this.readCircuitForm(); this.editor.value.fixtures.splice(Number(target.dataset.index),1); this.invalidateVerification(); this.drawCircuitForm(); }
      else if(action === "remove-circuit") {
        if(confirm("Remove this circuit and all its fixture records? Save changes to commit the removal.")) {
          this.selectedPanel.circuits = this.selectedPanel.circuits.filter(c=>c.id!==this.editor.value.id); this.dirty = true; this.closeDialog();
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
    d.oncancel=e=>{ e.preventDefault(); this.closeDialog(); };
    if(!d.open) d.showModal();
    this.dialogMode = mode;
    this.hydrate();
  }
  closeDialog() {
    this.shadowRoot.querySelector("dialog")?.close(); this.editor = null; this.dialogMode = null; this.render();
  }
  quickLabelDialog() {
    const p=this.selectedPanel;
    if(!p || !this.editable) return;
    const occupied=new Set(p.circuits.flatMap(c=>Array.from({length:c.poles},(_,i)=>c.slot+i*2)));
    const slots=Array.from({length:p.spaces},(_,i)=>i+1).filter(n=>!occupied.has(n));
    this.editor={type:"quick-label",slots};
    this.openDialog(`<form id="quick-label-form"><div class="dialog-head"><div><h2 id="dialog-title">Label your breakers</h2><p class="hint">Enter names for standard single-space breakers. Leave unknown or empty spaces blank. Use the panel editor for double-pole or tandem breakers.</p></div>${button("Close","cancel")}</div><div class="quick-label-grid">${slots.map(n=>`<div class="quick-label-row"><strong>${n}</strong>${field("name-"+n,"Breaker name","","text",'maxlength="200" placeholder="Kitchen lights"')}${field("amps-"+n,"Amps","","number",'min="1" max="1200" placeholder="15"') }</div>`).join("") || "<p>No empty spaces remain.</p>"}</div><p class="form-error" role="alert"></p><div class="dialog-actions"><button type="submit" class="primary">Apply labels</button></div><p class="hint">Labels are saved when you apply them.</p></form>`,"quick-label");
  }
  panelDialog(p) {
    this.editor = {type:"panel",value:p ? clone(p) : {id:uid(),name:"Main panel",location:"",spaces:30,main_amps:0,circuits:[]}};
    const v = this.editor.value;
    this.openDialog(`<form id="panel-form"><div class="dialog-head"><div><span class="eyebrow">MAKE IT YOURS</span><h2 id="dialog-title">${p ? "Panel settings" : "Create a panel"}</h2></div>${button("Close", "cancel")}</div>
      ${field("name","Panel name",v.name,"text",'required maxlength="200" placeholder="Main panel"')}${field("location","Location",v.location,"text",'maxlength="200" placeholder="Basement"')}
      <div class="form-grid">${field("spaces","How many breaker spaces?",v.spaces,"number",'min="2" max="120" step="2" required')}${field("main_amps","Main breaker amps (0 if unknown)",v.main_amps,"number",'min="0" max="2000" required')}</div>
      <p class="hint">US layout: odd spaces left, even spaces right. Resizing keeps existing breakers and rejects layouts that no longer fit.</p><p class="form-error" role="alert"></p><div class="dialog-actions">${p ? button("Delete panel", "remove-panel", 'class="danger"') : ""}<button class="primary" type="submit">Save panel</button></div></form>`,"panel");
  }
  circuitDialog(c) {
    this.editor = {type:"circuit",value:clone(c)};
    this.batch={room:this.lastRoom || c.fixtures.at(-1)?.room || "",prefix:"Outlet",kind:"outlet",count:4,start:""};
    if(!this.editable) {
      this.openDialog(`<div class="dialog-head"><div><span class="eyebrow">BREAKER ${h(label(c))} · ${c.amps}A</span><h2 id="dialog-title">${h(c.name)}</h2></div>${button("Close","cancel")}</div><p>${h(c.notes)}</p>${this.monitorMarkup(c)}${this.monitorLinks(c)}<p>${c.verified ? `Verified ${h(c.verified)}` : "Mapping not verified"}</p>${c.fixtures.map(f=>`<section class="fixture-view"><strong>${h(f.room)} · ${h(f.name)}</strong><p>${h(f.kind)}${f.notes ? ` · ${h(f.notes)}` : ""}</p>${f.photo_id ? this.photoMarkup(f) : ""}${this.fixtureLinks(f)}</section>`).join("") || "<p>No fixtures recorded.</p>"}`,"view");
      return;
    }
    this.drawCircuitForm();
  }
  drawCircuitForm() {
    const c = this.editor.value;
    const choices=roomNames(this.doc);
    for(const area of Object.values(this._hass?.areas || {})) if(typeof area?.name==="string" && !choices.some(r=>r.toLowerCase()===area.name.toLowerCase())) choices.push(area.name);
    for(const f of c.fixtures) if(f.room.trim() && !choices.some(r=>r.toLowerCase()===f.room.trim().toLowerCase())) choices.push(f.room.trim());
    const b=this.batch;
    this.openDialog(`<form id="circuit-form"><div class="dialog-head"><div><span class="eyebrow">${h(this.selectedPanel.name)} · BREAKER ${h(label(c))}</span><h2 id="dialog-title">What does this breaker power?</h2></div>${button("Close","cancel")}</div>
      ${field("name","Circuit name",c.name,"text",'required maxlength="200" placeholder="Kitchen lights"')}
      <div class="form-grid four">${field("slot","Starting space",c.slot,"number",`required min="1" max="${this.selectedPanel.spaces}"`)}${field("amps","Breaker size (amps)",c.amps,"number",'required min="1" max="1200"')}<label>Breaker type<select name="poles" aria-label="Poles">${[1,2,3].map(n=>option(String(n),["Standard (single-pole)","Double-pole","Triple-pole"][n-1],String(c.poles))).join("")}</select></label><label>Shared breaker space<select name="tandem" aria-label="Tandem half">${[["","Full space"],["A","Half A"],["B","Half B"]].map(([v,t])=>option(v,t,c.tandem)).join("")}</select></label></div>
      <p class="hint">Two-pole breakers occupy spaces on the same side, such as 2/4. Tandem A and B are separate circuits in one space.</p>
      <details class="energy-options"><summary>Notes and checked date</summary><label>Circuit notes<textarea name="notes" maxlength="5000" rows="2" placeholder="Anything useful to know">${h(c.notes)}</textarea></label>
      <div class="verification-row">${field("verified","Mapping verified on (leave blank until checked)",c.verified,"date")}${button("I checked this today","verify-today")}</div></details>${this.monitoringFields(c)}
      <datalist id="room-options">${choices.sort((a,b)=>a.localeCompare(b)).map(r=>`<option value="${h(r)}"></option>`).join("")}</datalist>
      <details class="batch-add"><summary>Add numbered fixtures in a batch</summary><p class="hint">For example, add Outlet #1 through #6 together. Numbering continues across circuits in the same room.</p><div class="form-grid">${field("batch-room","Batch room",b.room,"text",'maxlength="200" list="room-options" placeholder="Kitchen"')}${field("batch-prefix","Fixture label",b.prefix,"text",'maxlength="180" placeholder="Outlet"')}</div><div class="form-grid three"><label>Batch type<select name="batch-kind" aria-label="Batch type">${kinds.map(k=>option(k,k,b.kind)).join("")}</select></label>${field("batch-count","How many?",b.count,"number",'min="1" max="100"')}${field("batch-start","Start at (blank = next)",b.start,"number",'min="1" max="99999"')}</div>${button("Add numbered fixtures","add-numbered")}</details>
      <div class="section-head"><h3>Connected items <small>${c.fixtures.length}</small></h3>${button("+ Add fixture","add-fixture")}</div>
      <div class="fixtures">${c.fixtures.map((f,i)=>`<fieldset><legend>Fixture ${i+1}</legend><div class="form-grid">${field(`room-${i}`,"Room",f.room,"text",'required maxlength="200" list="room-options" placeholder="Kitchen"')}${field(`fixture-${i}`,"Fixture / location",f.name,"text",'required maxlength="200" placeholder="Outlet beside refrigerator"')}</div><div class="form-grid"><label>Type<select name="kind-${i}">${kinds.map(k=>option(k,k,f.kind)).join("")}</select></label>${field(`fixture-notes-${i}`,"Notes",f.notes,"text",'maxlength="2000" placeholder="GFCI protected, etc."')}</div>${this.connectionFields(f,i)}<div class="photo-editor">${f.photo_id ? this.photoMarkup(f) : ""}<input type="file" accept="image/*" data-photo-input="${i}" hidden><div class="photo-actions">${button(f.photo_id ? "Replace photo" : "Add photo","choose-photo",`data-index="${i}"`)}${f.photo_id ? button("Remove photo","remove-photo",`data-index="${i}" class="text-button danger"`) : ""}<span class="photo-status" data-photo-status="${i}" role="status"></span></div></div><div class="fixture-actions">${button("Duplicate fixture","duplicate-fixture",`class="text-button" data-index="${i}"`)}${button("Remove fixture","remove-fixture",`class="text-button danger" data-index="${i}"`)}</div></fieldset>`).join("") || '<p class="hint">Add lights, outlets or appliances to make this breaker easier to find.</p>'}</div>
      <p class="form-error" role="alert"></p><div class="dialog-actions">${this.selectedPanel.circuits.some(x=>x.id===c.id) ? button("Delete circuit","remove-circuit",'class="danger"') : ""}<button type="submit" class="primary">Save breaker</button>${this.view==="mapping" ? '<button type="submit" name="flow" value="next">Apply & next unchecked</button>' : ""}</div><p class="hint">Changes are saved automatically. If saving fails, your edits remain available to retry.</p></form>`,"circuit");
  }
  addNumbered() {
    this.readCircuitForm();
    const data=new FormData(this.shadowRoot.querySelector("#circuit-form"));
    const settings={room:data.get("batch-room"),prefix:data.get("batch-prefix"),kind:data.get("batch-kind"),count:Number(data.get("batch-count")),start:data.get("batch-start")};
    const additions=numberedFixtures(this.fixturesForDraft(),settings);
    if(this.editor.value.fixtures.length+additions.length>300) throw new Error("Use at most 300 fixtures per circuit.");
    this.editor.value.fixtures.push(...additions);
    this.batch={...settings,room:additions[0].room,start:""}; this.lastRoom=additions[0].room;
    this.invalidateVerification(); this.drawCircuitForm();
  }
  readCircuitForm() {
    const form = this.shadowRoot.querySelector("#circuit-form"), data = new FormData(form), c = this.editor.value;
    Object.assign(c,{name:data.get("name"),slot:Number(data.get("slot")),amps:Number(data.get("amps")),poles:Number(data.get("poles")),tandem:data.get("tandem"),notes:data.get("notes"),verified:data.get("verified")});
    const optional=(target,key,value)=>{if(value) target[key]=value;else delete target[key];};
    for(const kind of ["power","energy"]) {
      const id=String(data.get(`${kind}_entity_id`) || "").trim(), state=this._hass?.states?.[id];
      if(id && state && !monitorCompatible(id,state,kind)) throw new Error(`Choose a ${kind} sensor with matching units.`);
      optional(c,`${kind}_entity_id`,id);
    }
    c.fixtures.forEach((f,i)=>{
      Object.assign(f,{room:data.get(`room-${i}`),name:data.get(`fixture-${i}`),kind:data.get(`kind-${i}`),notes:data.get(`fixture-notes-${i}`)});
      const entity=String(data.get(`entity-${i}`) || "").trim(), device=String(data.get(`device-${i}`) || "");
      const known=this.inventory.entities.find(e=>e.entity_id===entity);
      if(device && known?.device_id && device!==known.device_id) throw new Error("The selected entity belongs to a different Home Assistant device.");
      optional(f,"entity_id",entity);optional(f,"device_id",device || known?.device_id || "");
    });
  }
  async submitted(event) {
    event.preventDefault();
    if(this.busy) return;
    try {
      if(event.target.id === "quick-label-form") {
        const data=new FormData(event.target), candidate=clone(this.doc), p=candidate.panels.find(x=>x.id===this.panelId);
        for(const slot of this.editor.slots) {
          const name=String(data.get("name-"+slot)||"").trim(), amps=Number(data.get("amps-"+slot));
          if(!name) continue;
          if(!Number.isInteger(amps)||amps<1||amps>1200) throw new Error("Enter the marked amperage for breaker "+slot+".");
          p.circuits.push({id:uid(),slot,poles:1,tandem:"",amps,name,notes:"",verified:"",fixtures:[]});
        }
        this.doc=validate(candidate); this.dirty=true; this.closeDialog();
        await this.save();
      } else if(event.target.id === "panel-form") {
        const data = new FormData(event.target), p = this.editor.value;
        Object.assign(p,{name:data.get("name"),location:data.get("location"),spaces:Number(data.get("spaces")),main_amps:Number(data.get("main_amps"))});
        const candidate = clone(this.doc), i = candidate.panels.findIndex(x=>x.id===p.id);
        if(i<0) candidate.panels.push(p); else candidate.panels[i]=p;
        this.doc = validate(candidate); this.panelId = p.id; this.dirty = true; this.closeDialog();
        await this.save();
        if(i<0 && !this.dirty) this.quickLabelDialog();
      } else if(event.target.id === "circuit-form") {
        this.readCircuitForm();
        const candidate = clone(this.doc), p = candidate.panels.find(x=>x.id===this.panelId), c = this.editor.value;
        const i = p.circuits.findIndex(x=>x.id===c.id);
        if(i<0) p.circuits.push(c); else p.circuits[i]=c;
        this.doc=validate(candidate); this.dirty=true;
        this.lastRoom=c.fixtures.at(-1)?.room || this.lastRoom;
        const advance=event.submitter?.value === "next", previousId=c.id;
        this.closeDialog();
        await this.save();
        if(advance && !this.dirty) this.reviewNext(previousId);
      } else if(event.target.id === "print-form") {
        const data=new FormData(event.target);
        const units=data.get("units"), settings=printOptions({width:Number(data.get("width"))/(units==="mm" ? 25.4 : 1),font:data.get("font"),details:data.has("details"),paper:data.get("paper"),orientation:data.get("orientation"),cutline:data.has("cutline")});
        const popup=window.open("", "_blank");
        if(!popup) throw new Error("Allow popups to open the print sheet.");
        popup.opener=null;
        popup.document.open(); popup.document.write(printHTML(this.selectedPanel,settings)); popup.document.close();
        try { localStorage.setItem(`breakerboard-print-v1:${this.selectedPanel.id}`,JSON.stringify({settings,units,preset:data.get("preset")})); } catch { /* Printing still works without browser storage. */ }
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
      const candidate=validate(clone(this.doc));
      for(const id of photoIds(candidate)) if(this.pendingPhotos[id]) {
        const result=await this._hass.callWS({type:"breakerboard/photo/upload",expected_id:id,data:this.pendingPhotos[id]});
        if(result.photo_id!==id) throw new Error("Restored photo ID does not match its backup.");
      }
      const result=await this._hass.callWS({type:"breakerboard/save",document:candidate});
      this.doc=validate(result.document); this.undoSnapshot=this.savedSnapshot || null; this.savedSnapshot=clone(this.doc); this.canEdit=result.can_edit; this.dirty=false; this.pendingPhotos={}; this.message="Directory saved.";
    } catch(err) { this.message=err.message || String(err); }
    finally { this.busy=false; this.render(); }
  }
  async download() {
    this.busy=true;this.message="Preparing backup…";this.render();
    try {
      const photos={}; for(const id of photoIds(this.doc)) photos[id]=await this.getPhoto(id);
      const backup=makeBackup(this.doc,photos), blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"});
      if(blob.size>MAX_BACKUP_BYTES) throw new Error("Photo backup exceeds 64 MB. Use a full Home Assistant backup for larger collections.");
      const url=URL.createObjectURL(blob), a=document.createElement("a");
      a.href=url; a.download="breakerboard-backup.json"; a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);this.message="Backup prepared.";
    } finally {this.busy=false;this.render();}
  }
  async importFile(file) {
    try {
      if(!file) return;
      if(file.size>MAX_BACKUP_BYTES) throw new Error("Backup exceeds 64 MB.");
      const imported=parseBackup(JSON.parse(await file.text())), candidate=imported.document;
      if(!confirm("Replace this directory with the imported backup? Changes remain unsaved until you choose Save changes.")) return;
      candidate.revision=this.doc.revision;
      this.doc=candidate;this.pendingPhotos=imported.photos; this.panelId=candidate.panels[0]?.id; this.dirty=true; this.message="Backup imported. Review it, then Save changes."; this.render();
    } catch(err) { this.error(err); }
    finally { const f=this.shadowRoot.querySelector('[name="import"]'); if(f) f.value=""; }
  }
  printDialog() {
    this.editor={type:"print"};
    let settings=printPresets.reference, units="in", preset="reference";
    try {
      const saved=JSON.parse(localStorage.getItem(`breakerboard-print-v1:${this.selectedPanel.id}`));
      if(saved) { settings=printOptions(saved.settings); units=saved.units==="mm" ? "mm" : "in"; preset=Object.hasOwn(printPresets,saved.preset) ? saved.preset : "custom"; }
    } catch { /* Use defaults for unavailable or damaged browser preferences. */ }
    this.printUnits=units;
    this.openDialog(`<form id="print-form"><div class="dialog-head"><div><span class="eyebrow">READY FOR THE PANEL DOOR</span><h2 id="dialog-title">Print your directory</h2></div>${button("Close","cancel")}</div><p>Start with a label or reference template, then adjust it for your box. Your browser can print it or save it as a PDF.</p>
      <div class="form-grid"><label>Print template<select name="preset" aria-label="Print template">${Object.entries(printPresets).map(([key,p])=>option(key,p.name,preset)).join("")}${option("custom","Custom",preset)}</select></label><label>Measurement units<select name="units" aria-label="Measurement units">${option("in","Inches",units)}${option("mm","Millimeters",units)}</select></label></div>
      <div class="form-grid">${field("width",`<span id="width-label">Legend width (${units==="mm" ? "mm" : "inches"})</span>`,units==="mm" ? settings.width*25.4 : settings.width,"number",`min="${units==="mm" ? 50.8 : 2}" max="${units==="mm" ? 279.4 : 11}" step="any" required`)}${field("font","Label font size (pt)",settings.font,"number",'min="7" max="16" required')}</div>
      <div class="form-grid"><label>Paper size<select name="paper" aria-label="Paper size">${[["letter","US Letter"],["a4","A4"],["legal","US Legal"]].map(([v,t])=>option(v,t,settings.paper)).join("")}</select></label><label>Orientation<select name="orientation" aria-label="Orientation">${option("portrait","Portrait",settings.orientation)}${option("landscape","Landscape",settings.orientation)}</select></label></div>
      <label class="checkbox"><input type="checkbox" name="details" ${settings.details ? "checked" : ""}> Include fixtures, notes and verification dates</label><label class="checkbox"><input type="checkbox" name="cutline" ${settings.cutline ? "checked" : ""}> Add a cut guide around the legend</label>
      <p class="hint">Print at 100% scale. Long directories may span multiple sheets. Your choices are remembered for this panel on this browser. Unsaved directory edits are included.</p><p class="form-error" role="alert"></p><div class="dialog-actions"><button class="primary" type="submit">Open print sheet</button></div></form>`,"print");
  }
  applyPrintPreset(key) {
    if(!Object.hasOwn(printPresets,key)) return;
    const p=printPresets[key];
    const form=this.shadowRoot.querySelector("#print-form"), el=name=>form.elements.namedItem(name);
    el("width").value=this.printUnits==="mm" ? p.width*25.4 : p.width;
    el("font").value=p.font; el("details").checked=p.details; el("cutline").checked=p.cutline;
    el("paper").value=p.paper; el("orientation").value=p.orientation;
  }
  changePrintUnits(units) {
    const input=this.shadowRoot.querySelector('[name="width"]');
    const inches=Number(input.value)/(this.printUnits==="mm" ? 25.4 : 1);
    input.value=Number((units==="mm" ? inches*25.4 : inches).toFixed(6));
    input.min=units==="mm" ? 50.8 : 2; input.max=units==="mm" ? 279.4 : 11;
    this.shadowRoot.querySelector("#width-label").textContent=`Legend width (${units==="mm" ? "mm" : "inches"})`;
    this.printUnits=units;
  }
}

if(!customElements.get("breakerboard-card")) customElements.define("breakerboard-card",BreakerBoard);
if(!customElements.get("breakerboard-panel")) customElements.define("breakerboard-panel",class extends BreakerBoard {});
window.customCards=window.customCards || [];
if(!window.customCards.some(c=>c.type==="breakerboard-card")) window.customCards.push({type:"breakerboard-card",name:"BreakerBoard",description:"A visual, searchable panel directory. Free, local and editable."});
