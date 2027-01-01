import {escapeHTML as h, uid, label, rooms, matches, validate, kinds, printHTML,
  roomNames, numberedFixtures, copyFixture, needsVerification, localDate, printPresets, printOptions, areaFor, areaRooms, panelCircuits, breakerSlots, handleSets, handlePosition, handleLabel, projectCircuit, newBreaker, putCircuit, removeCircuit, arrangeBreaker, breakerStarts, finishBreaker, breakerMetadata} from "./core.js?v=0.6.1";
import {photoIds,makeBackup,parseBackup,preparePhoto,monitorCompatible,monitorReading,MAX_BACKUP_BYTES} from "./media.js?v=0.6.1";

const styleURL = new URL("./style.css?v=0.6.1", import.meta.url).href;
const clone = value => structuredClone(value);
// A breaker is the device you can pull out; a circuit is what one handle, or a tied set of handles, controls.
const breakerName = b => b.type==="standard" ? ["Single-pole","Double-pole","Triple-pole"][b.span-1] : b.type==="tandem" ? "Tandem" : "Quad";
const breakerTitle = b => `${breakerName(b)} breaker · space${b.span>1?"s":""} ${breakerSlots(b).join("/")}`;
const breakerTypes = [["standard",1,"1 handle, 1 space"],["standard",2,"2 tied handles, 2 spaces"],["standard",3,"3 tied handles, 3 spaces"],["tandem",1,"Duplex or twin: 2 handles, 1 space"],["quad",2,"4 handles, 2 spaces"]];
// Every form is a draft with the same two ways out. The footer stays in view and holds the form's errors.
const formActions = (save,remove="",more="") => `<div class="dialog-actions"><p class="form-error" role="alert"></p>${remove}${button("Cancel","cancel")}<button type="submit" class="primary">${save}</button>${more}</div>`;
const savedMessage = "Directory saved.";
const guideKey = "breakerboard-breaker-circuit-guide";
const guideBreakers = [
  ["1 breaker, 1 circuit","A double-pole breaker. Its two handles are tied, so they switch together.",{id:"g1",slot:1,type:"standard",span:2,circuits:[{id:"g1a",handles:[0,1],name:"Dryer",amps:30}]}],
  ["1 breaker, 2 circuits","A tandem: two half-size handles in one space.",{id:"g2",slot:5,type:"tandem",span:1,circuits:[{id:"g2a",handles:[0],name:"Hall lights",amps:15},{id:"g2b",handles:[1],name:"Bath fan",amps:20}]}],
  ["1 breaker, 3 circuits","A quad with its middle handles tied.",{id:"g3",slot:7,type:"quad",span:2,circuits:[{id:"g3a",handles:[0],name:"Porch",amps:15},{id:"g3b",handles:[1,2],name:"Oven",amps:50},{id:"g3c",handles:[3],name:"Den",amps:15}]}],
];
const button = (text, action, attrs="") => `<button type="button" data-action="${action}" ${attrs}>${text}</button>`;
const field = (name, title, value="", type="text", attrs="") => `<label>${title}<input name="${name}" type="${type}" value="${h(value)}" ${attrs}></label>`;
const option = (value, text, selected) => `<option value="${h(value)}" ${value === selected ? "selected" : ""}>${h(text)}</option>`;

class BreakerBoard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:"open"});
    this.doc = null; this.view = "panel";
    try { this.realistic=localStorage.getItem("breakerboard-realistic")==="true"; } catch { this.realistic=false; } this.query = ""; this.dirty = false;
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
      if(e.target.closest("#breaker-form") && e.target.name.startsWith("amps-")) for(const x of this.shadowRoot.querySelectorAll(`[data-same="${e.target.name}"]`)) x.textContent=e.target.value;
      if(e.target.closest("#circuit-form") && /^(name|amps|handles|room-\d+|fixture-\d+|kind-\d+|entity-\d+)$/.test(e.target.name)) this.invalidateVerification();
      if(/^room-\d+$/.test(e.target.name)) {const select=this.shadowRoot.querySelector(`[name="area-${e.target.name.split("-")[1]}"]`);if(select)select.value=":auto:";}
      if(e.target.closest("#print-form") && ["width","font"].includes(e.target.name)) this.shadowRoot.querySelector('[name="preset"]').value="custom";
    });
    this.shadowRoot.addEventListener("change", e => {
      if(e.target.closest("#breaker-form") && ["type","slot","tie"].includes(e.target.name)) this.changeBreaker(e.target);
      if(e.target.name === "panel") { this.panelId = e.target.value; this.render(); }
      if(e.target.name === "import") this.importFile(e.target.files[0]);
      if(e.target.matches('[data-photo-input]')) this.attachPhoto(e.target.files[0],Number(e.target.dataset.photoInput));
      if(/^area-\d+$/.test(e.target.name)) {
        const id=e.target.value, area=this.areaNames()[id], input=this.shadowRoot.querySelector(`[name="room-${e.target.name.split("-")[1]}"]`);
        if(area && input) input.value=Array.from(area).slice(0,200).join("");
        this.invalidateVerification();
      }
      if(e.target.closest("#circuit-form") && e.target.name==="handles") this.invalidateVerification();
      if(/^(device|entity)-\d+$/.test(e.target.name)) this.bindingChanged(e.target);
      if(e.target.closest("#print-form")) {
        if(e.target.name === "preset") this.applyPrintPreset(e.target.value);
        else if(e.target.name === "units") this.changePrintUnits(e.target.value);
        else this.shadowRoot.querySelector('[name="preset"]').value="custom";
      }
    });
    this.onUnload = e => { if(this.dirty || this.changed()) { e.preventDefault(); e.returnValue = ""; } };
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
    const signature=JSON.stringify(Object.entries(this.areaNames()).sort(([a],[b])=>a.localeCompare(b)));
    if(signature!==this.areaSignature) {
      this.areaSignature=signature;
      if(this.doc && !this.editor && !this.loading) {areaRooms(this.doc,this.areaNames()); this.render();}
    }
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
      this.doc = areaRooms(validate(result.document),this.areaNames()); this.canEdit = result.can_edit;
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
  areaNames() { return Object.fromEntries(Object.entries(this._hass?.areas || {}).map(([id,a])=>[id,a?.name])); }
  get selectedPanel() { return this.doc?.panels.find(p => p.id === this.panelId); }
  get editable() { return this.canEdit && !this.config?.read_only; }
  showMessage() {
    const el = this.shadowRoot.querySelector("#message");
    if(el) { el.innerHTML = this.messageMarkup(); el.hidden = !this.message; el.classList.toggle("toast",this.message===savedMessage); }
  }
  messageMarkup() { return `<span>${h(this.message)}</span>${this.message===savedMessage && this.editable && !this.dirty && this.undoSnapshot ? button("Undo","undo") : ""}`; }
  render() {
    // Keep the circuit form intact when a background event arrives.
    if(this.editor) { this.showMessage(); return; }
    const p = this.selectedPanel;
    this.shadowRoot.innerHTML = `<link rel="stylesheet" href="${styleURL}">
      <main class="app">${this._hass?.panels && this.tagName === "BREAKERBOARD-PANEL" ? button("☰ Home Assistant", "ha-menu", 'aria-label="Open Home Assistant sidebar" class="ha-menu"') : ""}<header><div class="brand"><span class="brand-icon" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="40" height="40"><rect width="100" height="100" rx="23" fill="#35d5b2"/><rect x="22" y="16" width="56" height="68" rx="8" fill="#101820"/><rect x="29" y="28" width="17" height="11" rx="3" fill="#35d5b2"/><rect x="54" y="28" width="17" height="11" rx="3" fill="#35d5b2"/><rect x="29" y="45" width="17" height="11" rx="3" fill="#35d5b2"/><rect x="54" y="45" width="17" height="11" rx="3" fill="#35d5b2"/><rect x="29" y="62" width="17" height="11" rx="3" fill="#35d5b2"/><rect x="54" y="62" width="17" height="11" rx="3" fill="#35d5b2"/><path d="M50 24V77" stroke="#35d5b2" stroke-width="2"/></svg></span><div><span class="eyebrow">YOUR ELECTRICAL DIRECTORY</span><h1>BreakerBoard</h1></div></div>
      <div class="save-status">${this.dirty ? "Unsaved changes" : "Saved locally"}${this.editable && this.dirty ? button(this.busy ? "Saving…" : "Save changes", "save", `class="primary" ${this.busy ? "disabled" : ""}`) : ""}</div></header>
      <div id="message" role="status" class="notice ${this.message===savedMessage ? "toast" : ""}" ${this.message ? "" : "hidden"}>${this.messageMarkup()}</div>
      ${!this.doc ? `<section class="empty"><h2>${this.loading ? "Opening your directory…" : "Connect to your directory"}</h2>${button("Retry", "reload")}</section>` : `
      <section class="toolbar"><label class="panel-picker">Panel<select name="panel" aria-label="Panel">${this.doc.panels.map(x=>option(x.id,x.name,this.panelId)).join("")}</select></label>
      <div class="actions">${p ? button("Print sheet", "print", 'class="primary"') : ""}<details class="more-actions"><summary>More options</summary><div>${this.editable ? button("+ New panel", "new-panel") : ""}${button("Back up directory", "export")}${this.editable ? button("Restore directory", "import") : ""}${this.editable && !this.dirty && this.undoSnapshot ? button("Undo last saved change","undo") : ""}${p ? button("Breakers and circuits","open-guide") : ""}${button("Reload", "reload")}</div></details></div></section>
      <nav aria-label="Directory views">${[ ["panel","Panel"],["rooms","Rooms"],["search","Find a circuit"],["mapping","Check labels"],["energy","Energy"] ].map(([key,title])=>button(title, `view-${key}`, `aria-pressed="${this.view === key}"`)).join("")}</nav>
      <div class="searchbar"><input type="search" name="search" aria-label="Search circuits, rooms and fixtures" placeholder="Search lights, outlets, rooms…" value="${h(this.query)}"><span>Search ${["panel","mapping"].includes(this.view) ? "this panel" : "all panels"}</span></div>
      <div id="content">${this.content()}</div><footer>Free & open source · Your directory, under your control.<br>Recorded assignments only. Breaker positions do not indicate live power or switching.</footer>
      <input type="file" name="import" accept="application/json,.json" hidden>`}
      </main><dialog aria-labelledby="dialog-title"></dialog>`;
    this.hydrate();
  }
  content() {
    if(!this.selectedPanel) return `<section class="empty"><span class="empty-icon">▥</span><h2>Let’s set up your breaker box.</h2><p>Add your breaker box, then label what each circuit powers.</p>${this.editable ? button("Create your first panel", "new-panel", 'class="primary"') : "Ask a Home Assistant administrator to create a panel."}</section>`;
    if(this.view === "mapping") return this.mappingContent();
    if(this.view === "energy") {
      const entries=this.doc.panels.flatMap(p=>panelCircuits(p).filter(c=>c.power_entity_id || c.energy_entity_id).map(c=>({p,c})));
      return `<h2 class="list-heading">Energy monitoring</h2><p class="hint">Optional readings from linked whole-circuit sensors. Readings are not added together.</p><div class="results">${entries.map(({p,c})=>this.resultCard(p,c)).join("") || "<p>No energy sensors linked. Open a circuit and choose Energy monitoring to connect one.</p>"}</div>`;
    }
    if(this.view !== "panel") return this.directoryList();
    const p = this.selectedPanel, mapped = new Set(p.breakers.flatMap(breakerSlots)).size, verified = panelCircuits(p).filter(c=>c.verified).length;
    return `<div class="panel-title"><div><span class="eyebrow">${h(p.location || "ELECTRICAL DIRECTORY")}</span><h2>${h(p.name)}</h2><p>${p.main_amps ? `${p.main_amps}A main · ` : ""}${mapped} of ${p.spaces} spaces occupied</p><progress aria-label="Spaces occupied" max="${p.spaces}" value="${mapped}"></progress></div>${this.editable ? `<div class="actions">${button("Quick label","quick-label",'class="primary"')}${button("+ Add breaker","new-breaker")}${button("Panel settings", "edit-panel")}</div>` : ""}</div>
    ${this.guideOpen ? this.guideMarkup() : ""}
    <div class="board ${this.realistic?"realistic":""}"><div class="board-top"><span class="screw"></span><span>${p.main_amps?`${p.main_amps}A MAIN`:"BREAKER DIRECTORY"}</span>${button(this.realistic?"Theme look":"Realistic look","toggle-realistic",'class="appearance-toggle"')}</div>
    <div class="board-grid">${Array.from({length:p.spaces},(_,i)=>this.slot(i+1)).join("")}</div>
    <div class="board-bottom"><span class="screw"></span><span>Select a circuit to see what it powers, or its breaker to see the device</span><span class="screw"></span></div></div>
    <div class="legend"><span><i class="dot"></i>Checked</span><span><i class="dot pending"></i>Not checked</span></div>`;
  }
  slot(n) {
    const p=this.selectedPanel, b=p.breakers.find(b=>breakerSlots(b).includes(n));
    if(b && b.slot!==n) return "";
    const row=Math.ceil(n/2), right=n%2===0, col=right?2:1;
    const layout=`grid-row:${row} / span ${b?.span||1};grid-column:${col}`;
    if(!b) return `<div class="slot ${right?"right":"left"}" style="${layout}"><div class="physical-device"><button class="unassigned" data-action="empty-slot" data-slot="${n}" ${this.editable?"":"disabled"}><span class="number">${n}</span><span>${this.editable?"+ Add breaker":"Unassigned"}</span></button><span class="blank" aria-hidden="true"></span></div></div>`;
    return `<div class="slot physical-slot ${right?"right":"left"} ${b.type}" style="${layout}">${this.drawBreaker(b)}</div>`;
  }
  // One breaker, to scale: every space is the same height and a tandem or quad
  // handle gets half of one. A tie joins the handles of a multi-handle circuit.
  // "picture" is the same drawing without buttons, and "edit" has a field on each label and handle.
  drawBreaker(b,mode="live") {
    const count=b.type==="standard"?b.span:b.type==="tandem"?2:4, circuits=b.circuits.map(c=>projectCircuit(b,c));
    const consecutive=c=>c.handles.every((v,k)=>v===c.handles[0]+k);
    const labels=Array.from({length:count},(_,i)=>{
      const c=circuits.find(c=>c.handles.includes(i));
      if(!c) return `<button class="unmapped-handle" style="grid-row:${i+1}" data-action="breaker" data-id="${h(b.id)}" data-handle="${i}">${h(handlePosition(b,i))} · Unlabeled</button>`;
      if(c.handles[0]!==i) return consecutive(c)?"":`<span class="continuation-label" style="grid-row:${i+1}">↳ ${h(label(c))}</span>`;
      const style=`style="grid-row:${i+1} / span ${consecutive(c)?c.handles.length:1}"`, number=`<span class="number">${h(label(c))}</span>`;
      if(mode==="edit") {
        const n=circuits.indexOf(c), at=h(label(c));
        return `<div class="breaker circuit-edit" ${style}>${number}<input name="name-${n}" aria-label="Circuit name for ${at}" value="${h(c.name)}" maxlength="200" placeholder="What it powers" autocomplete="off">${this.editor.savedIds.includes(c.id)?button("Details","circuit",`class="text-button" data-id="${h(c.id)}" aria-label="Details for ${at}: rooms, fixtures and notes"`):""}</div>`;
      }
      if(mode==="picture") return `<span class="breaker circuit-button" ${style}>${number}<span class="circuit-label"><strong>${h(c.name)}</strong></span></span>`;
      return `<button class="breaker circuit-button ${this.query && !this.matchesCircuit(c,this.query)?"dimmed":""}" ${style} data-action="circuit" data-id="${h(c.id)}" aria-label="Circuit ${h(label(c))}: ${h(c.name)}">
        ${number}<span class="circuit-label"><strong>${h(c.name)}</strong><small>${h(rooms(c))}</small><span class="mapping"><i class="dot ${c.verified?"":"pending"}"></i>${c.verified?"Verified":"Not checked"}</span>${this.monitorMarkup(c)}</span></button>`;
    }).join("");
    const handles=Array.from({length:count},(_,i)=>{
      const c=circuits.find(c=>c.handles.includes(i)), next=c?.handles[c.handles.indexOf(i)+1];
      return `<span class="physical-handle ${c?"":"free"}" title="${h(c?label(c):handlePosition(b,i))}">${mode!=="edit"?`<b>${c?c.amps:""}</b>`:c.handles[0]===i?`<b><input name="amps-${circuits.indexOf(c)}" aria-label="Amps for ${h(label(c))}" value="${h(c.amps)}" type="number" inputmode="numeric" min="1" max="1200" placeholder="Amps"></b>`:`<b data-same="amps-${circuits.indexOf(c)}">${h(c.amps)}</b>`}${next===undefined?"":`<i class="tie ${next===i+1?"":"around"}"></i>`}</span>`;
    }).join("");
    const body=mode==="live"?`<button class="physical-body" data-action="breaker" data-id="${h(b.id)}" aria-label="${h(breakerTitle(b))}" title="${h(breakerTitle(b)+(b.part_number?` · ${b.part_number}`:""))}">${handles}</button>`:`<span class="physical-body">${handles}</span>`;
    return `<div class="physical-device" style="--handle-count:${count}"><div class="physical-labels">${labels}</div>${body}</div>`;
  }
  // Shown once in the sidebar page of each browser, and any time from More options.
  get guideOpen() {
    if(this.guide===undefined) try { this.guide=this.tagName==="BREAKERBOARD-PANEL" && !localStorage.getItem(guideKey); } catch { this.guide=false; }
    return this.guide;
  }
  guideMarkup() {
    return `<section class="guide" aria-labelledby="guide-title"><h2 id="guide-title" tabindex="-1">Breakers and circuits</h2>
      <p>A <strong>breaker</strong> is the device you can pull out of the panel. A <strong>circuit</strong> is what one handle controls, or two or three handles that are tied together. So one breaker can hold several circuits.</p>
      <div class="guide-pictures">${guideBreakers.map(([title,text,b])=>`<figure><div class="slot physical-slot left ${b.type}" style="--spaces:${b.span}" aria-hidden="true">${this.drawBreaker(b,"picture")}</div><figcaption><strong>${title}</strong>${text}</figcaption></figure>`).join("")}</div>
      <h3>What changed in BreakerBoard</h3>
      <ul><li>Select a <strong>label</strong> for its circuit: name, amps, rooms and fixtures.</li><li>Select the <strong>handles</strong> for their breaker: type, tied handles, part number and notes. This was called “physical breaker” or “hardware”.</li><li>Handles are drawn to scale, and a bar joins the ones that are tied.</li></ul>
      <p>Only the words and the drawing changed. Your directory is the same.</p>${button("Got it","close-guide",'class="primary"')}</section>`;
  }
  breakerDialog(b,handle) {
    const p=this.selectedPanel, saved=p.breakers.some(x=>x.id===b.id);
    if(!this.editable) {
      const list=b.circuits.map(c=>projectCircuit(b,c)).map(c=>`<button type="button" class="breaker-circuit" data-action="circuit" data-id="${h(c.id)}"><strong>${h(label(c))} · ${h(c.name)}</strong><span>${c.amps}A</span></button>`).join("");
      this.editor={type:"view"};
      this.openDialog(`<div class="dialog-head"><h2 id="dialog-title">${h(breakerTitle(b))}</h2>${button("Close","cancel")}</div><p>${b.part_number?`Part ${h(b.part_number)}`:"No part number"}</p><p>${h(b.notes)}</p><h3>Circuits</h3>${list || '<p class="hint">No circuits recorded.</p>'}`,"view");
      return;
    }
    // The draft is always worked out from the saved panel, so trying a type and going back loses nothing.
    this.editor={type:"breaker",saved,source:clone(b),savedIds:p.breakers.flatMap(x=>x.circuits.map(c=>c.id)),shape:{type:b.type,span:b.span,slot:b.slot,ties:{}},edits:{},extras:[],fields:{}};
    this.arrange();
    this.drawBreakerForm();
    if(handle!==undefined) this.shadowRoot.querySelector(`#breaker-form [name="name-${this.editor.value.circuits.findIndex(c=>c.handles.includes(handle))}"]`)?.focus();
  }
  arrange() {
    const e=this.editor, plan=arrangeBreaker(this.selectedPanel,{...e.source,...e.fields},e.shape,e);
    Object.assign(e,{plan,value:plan.breaker});
  }
  drawBreakerForm() {
    const e=this.editor, p=this.selectedPanel, v=e.value, d=this.shadowRoot.querySelector("dialog"), scroll=d.scrollTop, moreOpen=d.querySelector("#breaker-form details")?.open ?? Boolean(v.part_number || v.notes);
    const own={...e.source,...e.fields};
    const current=breakerStarts(p,e.source,v.type,v.span).starts, tie=(key,hs,where)=>`<label class="checkbox"><input type="checkbox" name="tie" value="${key}" ${e.plan.ties[key]?"checked":""}><span>Tie ${h(handleLabel(v,hs).replace("/"," and "))} <small>(${where})</small></span></label>`;
    const changes=this.breakerChanges();
    this.openDialog(`<form id="breaker-form" novalidate><div class="dialog-head"><div><span class="eyebrow">${h(p.name)} · ${e.saved?"EDIT BREAKER":"NEW BREAKER"}</span><h2 id="dialog-title">${h(breakerTitle(v))}</h2></div></div>
      <fieldset class="breaker-types"><legend>Breaker type</legend>${breakerTypes.map(([type,span,about])=>{
        const chosen=type===v.type && span===v.span, {starts,reason}=breakerStarts(p,e.source,type,span), usable=chosen || starts.length;
        return `<label class="breaker-type"><input type="radio" name="type" value="${type}-${span}" ${chosen?"checked":""} ${usable?"":"disabled"}><span class="type-picture ${type}" aria-hidden="true">${"<i></i>".repeat(type==="standard"?span:span*2)}</span><span><strong>${breakerName({type,span})}</strong><small>${h(usable?about:reason || "No room for this type here.")}</small></span></label>`;
      }).join("")}</fieldset>
      <label class="breaker-spaces">${v.span>1?"Spaces":"Space"}<select name="slot" aria-label="Spaces">${current.map(n=>option(String(n),breakerSlots({...v,slot:n}).join("/"),String(v.slot))).join("")}</select></label>
      <div class="draft ${this.realistic?"realistic":""}"><div class="slot physical-slot left ${v.type}">${this.drawBreaker(v,"edit")}</div></div>
      ${v.type==="quad"?`<fieldset class="breaker-ties"><legend>Handle ties</legend>${tie("inner",[1,2],"inner two")}${tie("outer",[0,3],"outer two")}<p class="hint">Tied handles switch together and are one circuit, such as an oven or a dryer.</p></fieldset>`:""}
      <div class="breaker-changes" role="status">${changes.length?`<strong>When you save</strong><ul>${changes.map(x=>`<li>${h(x)}</li>`).join("")}</ul>`:""}</div>
      <details class="energy-options" ${moreOpen?"open":""}><summary>Part number and notes</summary>${e.plan.covered.length?'<p class="hint">Edit the selected breaker’s details here. Notes and part numbers from the covered breakers are preserved when saving.</p>':""}${field("part_number","Part number",own.part_number,"text",'maxlength="200" placeholder="Manufacturer part number"')}<label>Breaker notes<textarea name="breaker_notes" aria-label="Breaker notes" maxlength="5000" rows="3">${h(own.notes)}</textarea></label></details>
      ${formActions(e.saved?"Save breaker":"Add breaker",e.saved?button("Delete breaker","delete-breaker",'class="danger"'):"")}</form>`,"breaker");
    d.scrollTop=scroll;
  }
  // What saving does besides what the drawing shows.
  breakerChanges() {
    const {plan,source,value:v,saved}=this.editor, spaces=b=>`space${b.span>1?"s":""} ${breakerSlots(b).join("/")}`, now=breakerSlots(v);
    const before=new Map(this.selectedPanel.breakers.flatMap(b=>b.circuits).map(c=>[c.id,c]));
    const freed=saved?breakerSlots(source).filter(n=>!now.includes(n) && !plan.split.some(b=>b.slot===n)):[];
    return [...plan.covered.map(b=>`The ${breakerName(b).toLowerCase()} breaker in ${spaces(b)} becomes part of this one.`),
      ...plan.split.map(b=>b.circuits.length?`The circuits in ${spaces(b)} move to their own tandem breaker.`:`An unlabeled tandem breaker stays in ${spaces(b)}.`),
      ...(freed.length?[`Space${freed.length>1?"s":""} ${freed.join(" and ")} will be empty.`]:[]),
      ...plan.merged.map(m=>{const c=v.circuits.find(c=>c.id===m.into);return `“${m.name}” on ${m.from} joins “${c.name}” on ${handleLabel(v,c.handles)}. Its fixtures and notes are kept.`;}),
      ...plan.ratingConflicts.map(m=>`Different recorded ratings for ${handleLabel(v,v.circuits.find(c=>c.id===m.id).handles)}: ${m.records.map(r=>`${r.position}: ${r.amps}A`).join(", ")}. Confirm the correct recorded rating before saving; the original ratings are kept in notes.`),
      ...v.circuits.filter(c=>before.get(c.id)?.verified && !c.verified).map(c=>`“${c.name}” will need checking again.`)];
  }
  readBreakerForm() {
    const e=this.editor, data=new FormData(this.shadowRoot.querySelector("#breaker-form"));
    e.value.circuits.forEach((c,i)=>{
      const name=String(data.get(`name-${i}`) ?? ""), typed=String(data.get(`amps-${i}`) ?? "").trim(), amps=typed?Number(typed):"";
      if(name===c.name && amps===c.amps) return;
      // A changed label or rating needs to be checked again. Keep the cleared
      // date in the edits as well as the draft so arrange() cannot restore it.
      const edit={name,amps,verified:""}, extra=e.extras.find(x=>x.c.id===c.id);
      if(e.savedIds.includes(c.id)) e.edits[c.id]=edit;
      else if(extra) Object.assign(extra.c,edit);
      else e.extras.push({c:{...c,...edit},spots:e.value.type==="standard"?breakerSlots(e.value).map(n=>[n,null]):c.handles.map(n=>[e.value.slot+2*Math.floor(n/2),n%2])});
      Object.assign(c,edit);
    });
    for(const [key,name] of [["part_number","part_number"],["notes","breaker_notes"]]) {
      const text=String(data.get(name) ?? "");
      if(text!==(e.fields[key] ?? e.source[key])) e.fields[key]=text;
    }
    Object.assign(e.value,breakerMetadata({...e.source,...e.fields},e.plan.covered));
  }
  changeBreaker(input) {
    const e=this.editor, {name,value,checked}=input; let problem;
    this.readBreakerForm();
    const before=clone({shape:e.shape,extras:e.extras});
    try {
      if(name==="type") {
        const [type,n]=value.split("-"), span=Number(n), {starts,reason}=breakerStarts(this.selectedPanel,e.source,type,span);
        if(!starts.length) throw new Error(reason);
        e.shape={type,span,slot:[e.shape.slot,e.source.slot].find(n=>starts.includes(n)) ?? starts[0],ties:{}};
      } else if(name==="slot") {
        // New circuits move with a breaker that moves, but stay put when a saved one grows around them.
        const slot=Number(value), shift=!e.saved || (e.shape.type===e.source.type && e.shape.span===e.source.span)?slot-e.shape.slot:0;
        for(const x of e.extras) x.spots=x.spots.map(([n,half])=>[n+shift,half]);
        e.shape={...e.shape,slot};
      } else e.shape={...e.shape,ties:{...e.plan.ties,[value]:checked}};
      this.arrange();
    } catch(err) { problem=err; Object.assign(e,before); }
    this.drawBreakerForm();
    this.shadowRoot.querySelector(`#breaker-form [name="${name}"]${name==="slot"?"":`[value="${value}"]`}`)?.focus({preventScroll:true});
    if(problem) this.error(problem);
  }
  async saveBreaker() {
    this.readBreakerForm();
    const candidate=clone(this.doc), p=candidate.panels.find(x=>x.id===this.panelId);
    const {plan,value,savedIds}=this.editor, finished=finishBreaker(value,savedIds);
    if(plan.ratingConflicts.length) {
      const details=plan.ratingConflicts.map(m=>{
        const c=finished.circuits.find(x=>x.id===m.id);
        return `${handleLabel(finished,c.handles)}: recorded ${m.records.map(r=>`${r.position} ${r.amps}A`).join(", ")}; save as ${c.amps}A.`;
      }).join("\n");
      if(!confirm(`Different recorded amperage ratings. Check the directory entry against the marked rating before confirming. Original ratings will be kept in the notes.\n\n${details}`)) return false;
    }
    p.breakers=[...clone(plan.others),finished].sort((a,b)=>a.slot-b.slot);
    return this.commit(candidate);
  }
  directoryList() {
    const results = this.doc.panels.flatMap(p=>panelCircuits(p).filter(c=>this.matchesCircuit(c,this.query)).map(c=>({p,c})));
    if(this.view === "search") return `<h2 class="list-heading">${results.length} matching circuits</h2><div class="results">${results.map(({p,c})=>this.resultCard(p,c)).join("") || '<p class="empty">No matches. Try a room name, fixture or circuit number.</p>'}</div>`;
    const groups = new Map();
    for(const {p,c} of results) for(const f of c.fixtures) {
      if(!this.matchesCircuit({...c,fixtures:[f]}, this.query)) continue;
      const key=f.area_id?`area:${f.area_id}`:`room:${f.room.trim().toLowerCase()}`;
      if(!groups.has(key))groups.set(key,{room:f.room,items:[]});
      groups.get(key).items.push({p,c,f});
    }
    return `<h2 class="list-heading">Rooms & fixtures</h2>${[...groups.values()].sort((a,b)=>a.room.localeCompare(b.room)).map(({room,items})=>`<section class="room"><h3>${h(room)} <small>${items.length} fixtures</small></h3>${items.map(({p,c,f})=>`<div class="fixture-row"><button class="fixture-open" data-action="circuit" data-panel="${h(p.id)}" data-id="${h(c.id)}"><span class="fixture-kind">${h(f.kind)}</span><span><strong>${h(f.name)}</strong><small>${h(f.notes)}</small></span><span>${h(p.name)}<b>Circuit ${h(label(c))}</b></span></button>${f.photo_id ? this.photoMarkup(f,"thumbnail") : ""}${this.fixtureLinks(f)}</div>`).join("")}</section>`).join("") || '<section class="empty"><h3>No fixtures recorded yet.</h3><p>Open a circuit and add the rooms, lights and outlets it serves.</p></section>'}`;
  }
  resultCard(p,c) {
    return `<button class="result" data-action="circuit" data-panel="${h(p.id)}" data-id="${h(c.id)}"><span class="result-number">${h(label(c))}</span><span><strong>${h(c.name)}</strong><small>${h(p.name)} · ${c.amps}A · ${h(rooms(c) || "No rooms recorded")}</small><small>${h(c.fixtures.map(f=>f.name).join(" · "))}</small></span><span class="tag">${c.verified ? "Verified" : "Unverified"}</span></button>`;
  }
  mappingContent() {
    const p=this.selectedPanel, verified=panelCircuits(p).filter(c=>c.verified).length, pending=needsVerification(p).filter(c=>this.matchesCircuit(c,this.query));
    return `<section class="mapping-progress"><div><span class="eyebrow">ONE CIRCUIT AT A TIME</span><h2>Map ${h(p.name)}</h2><p>${verified} of ${panelCircuits(p).length} recorded circuits have a verification date.</p><progress aria-label="Verified circuits" max="${panelCircuits(p).length || 1}" value="${verified}"></progress></div>${this.editable && pending.length ? button("Review next circuit","next-circuit",'class="primary"') : ""}</section>
      <p class="hint">Open a circuit, add the fixtures you identify, and confirm the date after checking its mapping. Adding or changing an assignment clears its earlier verification date.</p>
      <h3>${pending.length} ${this.query ? "matching " : ""}circuits to check</h3>${pending.map(c=>this.resultCard(p,c)).join("") || `<section class="empty"><h3>${this.query ? "No unchecked circuits match this search." : panelCircuits(p).length ? "Every recorded circuit has a verification date." : "Add your breakers to start mapping."}</h3>${panelCircuits(p).length ? "" : button("Open panel","view-panel")}</section>`}`;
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
    return [...this.doc.panels.flatMap(p=>panelCircuits(p).filter(c=>c.id!==this.editor.value.id).flatMap(c=>c.fixtures)),...this.editor.value.fixtures];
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
      else if(action === "open-guide") {this.guide=true;this.view="panel";this.render();const title=this.shadowRoot.querySelector("#guide-title");title.focus();title.scrollIntoView({block:"center"});}
      else if(action === "close-guide") {this.guide=false;try{localStorage.setItem(guideKey,"seen");}catch{ /* It can show again without browser storage. */ }this.render();}
      else if(action === "toggle-realistic") {this.realistic=!this.realistic;try{localStorage.setItem("breakerboard-realistic",String(this.realistic));}catch{}this.render();}
      else if(action === "new-breaker" && this.editable) {const taken=new Set(this.selectedPanel.breakers.flatMap(breakerSlots));const n=Array.from({length:this.selectedPanel.spaces},(_,i)=>i+1).find(n=>!taken.has(n));if(!n)throw new Error("No empty spaces remain.");this.breakerDialog(newBreaker(n));}
      else if(action === "empty-slot" && this.editable) this.breakerDialog(newBreaker(Number(target.dataset.slot)));
      else if(action === "breaker") {
        const id=target.dataset.id;
        if(this.editor?.type==="circuit" && this.changed() && (!confirm("Save this circuit and open its breaker?") || !await this.saveCircuit())) return;
        this.breakerDialog(this.selectedPanel.breakers.find(b=>b.id===id),target.dataset.handle && Number(target.dataset.handle));
      }
      else if(action === "delete-breaker" && this.editable) {
        if(confirm("Delete this breaker and all its circuit and fixture records?")) {const candidate=clone(this.doc), p=candidate.panels.find(x=>x.id===this.panelId);p.breakers=p.breakers.filter(b=>b.id!==this.editor.value.id);await this.commit(candidate);}
      }
      else if(action === "new-panel") this.panelDialog();
      else if(action === "quick-label" && this.editable) this.quickLabelDialog();
      else if(action === "edit-panel") this.panelDialog(this.selectedPanel);
      else if(action === "circuit") {
        const {id,panel}=target.dataset;
        if(this.editor?.type==="breaker" && this.changed() && (!confirm("Save this breaker and open the circuit?") || !await this.saveBreaker())) return;
        if(panel) this.panelId = panel;
        const c=panelCircuits(this.selectedPanel).find(c=>c.id===id);
        if(c) this.circuitDialog(c); // Saving can join this circuit with another one.
      }
      else if(action === "cancel") this.cancelDialog();
      else if(action === "save") await this.save();
      else if(action === "undo" && this.editable && !this.dirty && this.undoSnapshot) {
        const previous=clone(this.undoSnapshot);
        previous.revision=this.doc.revision;
        this.doc=areaRooms(validate(previous),this.areaNames()); this.dirty=true;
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
        this.editor.value.fixtures.push({id:uid(),room:previous?.room || this.lastRoom || "",name:"",kind:previous?.kind || "outlet",notes:"",...(previous?.area_id?{area_id:previous.area_id}:{})});
        this.invalidateVerification(); this.drawCircuitForm();
      }
      else if(action === "add-numbered") this.addNumbered();
      else if(action === "duplicate-fixture") {
        this.readCircuitForm();
        if(this.editor.value.fixtures.length>=300) throw new Error("Use at most 300 fixtures per circuit.");
        const fixture=this.editor.value.fixtures[Number(target.dataset.index)];
        if(!fixture.room.trim() || !fixture.name.trim()) throw new Error("Give this fixture a room and name before duplicating it.");
        const copied=copyFixture(this.fixturesForDraft(),fixture);
        if(!copied.area_id)this.editor.unlinkedCopies.add(copied.id);
        this.editor.value.fixtures.push(copied);
        this.invalidateVerification(); this.drawCircuitForm();
      }
      else if(action === "remove-fixture") { this.readCircuitForm(); this.editor.value.fixtures.splice(Number(target.dataset.index),1); this.invalidateVerification(); this.drawCircuitForm(); }
      else if(action === "remove-circuit") {
        if(confirm("Delete this circuit and all its fixture records?")) {
          const candidate=clone(this.doc); removeCircuit(candidate.panels.find(p=>p.id===this.panelId),this.editor.value.id);
          await this.commit(candidate);
        }
      }
      else if(action === "remove-panel") {
        if(confirm("Delete this panel and all of its circuit records? Back up the directory first if you may need them.")) {
          const candidate=clone(this.doc); candidate.panels=candidate.panels.filter(p=>p.id!==this.panelId); this.panelId=candidate.panels[0]?.id;
          await this.commit(candidate);
        }
      }
    } catch(err) { this.error(err); }
  }
  openDialog(markup, mode) {
    const d = this.shadowRoot.querySelector("dialog");
    d.innerHTML = markup;
    d.oncancel=e=>{ e.preventDefault(); this.cancelDialog(); };
    d.onkeydown=e=>{ if(e.key==="Escape") { e.preventDefault(); this.cancelDialog(); } };
    // A browser can close a dialog without asking, for example on a second Back gesture.
    d.onclose=()=>{ if(d.isConnected && !d.open && this.editor) this.closeDialog(); };
    if(!d.open) {
      const title=d.querySelector("#dialog-title");
      if(title) { title.tabIndex=-1; title.autofocus=true; }
      d.showModal();
    }
    this.dialogMode = mode;
    this.hydrate();
    if(this.editor && this.editor.opened===undefined) this.editor.opened=this.formState();
  }
  formState() {
    const form=this.shadowRoot.querySelector("#circuit-form,#breaker-form,#panel-form,#quick-label-form");
    return form ? JSON.stringify([[...new FormData(form)].filter(([key,value])=>typeof value==="string" && !key.startsWith("batch-")),this.editor.value?.fixtures?.map(f=>f.photo_id)]) : "";
  }
  changed() { return Boolean(this.editor) && this.editor.opened!==undefined && this.formState()!==this.editor.opened; }
  cancelDialog() { if(!this.changed() || confirm("Discard your changes?")) this.closeDialog(); }
  // Every edit ends here: check it, close its form and save. If saving fails, the page keeps the edit and offers Save changes.
  async commit(candidate) {
    this.doc=validate(candidate); this.dirty=true; this.closeDialog();
    await this.save();
    return !this.dirty;
  }
  async saveCircuit() {
    this.readCircuitForm();
    const candidate=clone(this.doc), c=this.editor.value;
    putCircuit(candidate.panels.find(x=>x.id===this.panelId),c);
    validate(candidate); this.lastRoom=c.fixtures.at(-1)?.room || this.lastRoom;
    return this.commit(candidate);
  }
  closeDialog() {
    this.shadowRoot.querySelector("dialog")?.close(); this.editor = null; this.dialogMode = null; if(this.doc) areaRooms(this.doc,this.areaNames()); this.render();
  }
  quickLabelDialog() {
    const p=this.selectedPanel;
    if(!p || !this.editable) return;
    const occupied=new Set(p.breakers.flatMap(breakerSlots));
    const slots=Array.from({length:p.spaces},(_,i)=>i+1).filter(n=>!occupied.has(n));
    this.editor={type:"quick-label",slots};
    this.openDialog(`<form id="quick-label-form"><div class="dialog-head"><div><h2 id="dialog-title">Label your circuits</h2><p class="hint">For single-pole breakers: enter what each one powers. Leave unknown or empty spaces blank. Add double-pole, tandem and quad breakers from the panel.</p></div></div><div class="quick-label-grid">${slots.map(n=>`<div class="quick-label-row"><strong>${n}</strong>${field("name-"+n,"Circuit name","","text",'maxlength="200" placeholder="Kitchen lights"')}${field("amps-"+n,"Amps","","number",'min="1" max="1200" placeholder="15"') }</div>`).join("") || "<p>No empty spaces remain.</p>"}</div>${formActions("Save labels")}</form>`,"quick-label");
  }
  panelDialog(p) {
    this.editor = {type:"panel",value:p ? clone(p) : {id:uid(),name:"Main panel",location:"",spaces:30,main_amps:0,breakers:[]}};
    const v = this.editor.value;
    this.openDialog(`<form id="panel-form"><div class="dialog-head"><div><span class="eyebrow">MAKE IT YOURS</span><h2 id="dialog-title">${p ? "Panel settings" : "Create a panel"}</h2></div></div>
      ${field("name","Panel name",v.name,"text",'required maxlength="200" placeholder="Main panel"')}${field("location","Location",v.location,"text",'maxlength="200" placeholder="Basement"')}
      <div class="form-grid">${field("spaces","How many breaker spaces?",v.spaces,"number",'min="2" max="120" step="2" required')}${field("main_amps","Main breaker amps (0 if unknown)",v.main_amps,"number",'min="0" max="2000" required')}</div>
      <p class="hint">US layout: odd spaces left, even spaces right. Resizing keeps existing breakers and rejects layouts that no longer fit.</p>${formActions("Save panel",p ? button("Delete panel", "remove-panel", 'class="danger"') : "")}</form>`,"panel");
  }
  circuitDialog(c) {
    this.editor = {type:"circuit",value:clone(c),originalFixtureIds:new Set(c.fixtures.map(f=>f.id)),unlinkedCopies:new Set()};
    this.batch={room:this.lastRoom || c.fixtures.at(-1)?.room || "",prefix:"Outlet",kind:"outlet",count:4,start:""};
    if(!this.editable) {
      this.openDialog(`<div class="dialog-head"><div><span class="eyebrow">CIRCUIT ${h(label(c))} · ${c.amps}A</span><h2 id="dialog-title">${h(c.name)}</h2></div>${button("Close","cancel")}</div><p>${h(c.notes)}</p>${this.monitorMarkup(c)}${this.monitorLinks(c)}<p>${c.verified ? `Verified ${h(c.verified)}` : "Mapping not verified"}</p>${c.fixtures.map(f=>`<section class="fixture-view"><strong>${h(f.room)} · ${h(f.name)}</strong><p>${h(f.kind)}${f.notes ? ` · ${h(f.notes)}` : ""}</p>${f.photo_id ? this.photoMarkup(f) : ""}${this.fixtureLinks(f)}</section>`).join("") || "<p>No fixtures recorded.</p>"}`,"view");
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
    this.openDialog(`<form id="circuit-form"><div class="dialog-head"><div><span class="eyebrow">${h(this.selectedPanel.name)} · CIRCUIT ${h(label(c))}</span><h2 id="dialog-title">What does this circuit power?</h2></div></div>
      ${field("name","Circuit name",c.name,"text",'required maxlength="200" placeholder="Kitchen lights"')}
      ${this.handleFields(c)}
      <details class="energy-options"><summary>Notes and checked date</summary><label>Circuit notes<textarea name="notes" maxlength="5000" rows="2" placeholder="Anything useful to know">${h(c.notes)}</textarea></label>
      <div class="verification-row">${field("verified","Mapping verified on (leave blank until checked)",c.verified,"date")}${button("I checked this today","verify-today")}</div></details>${this.monitoringFields(c)}
      <datalist id="room-options">${choices.sort((a,b)=>a.localeCompare(b)).map(r=>`<option value="${h(r)}"></option>`).join("")}</datalist>
      <details class="batch-add"><summary>Add numbered fixtures in a batch</summary><p class="hint">For example, add Outlet #1 through #6 together. Numbering continues across circuits in the same room.</p><div class="form-grid">${field("batch-room","Batch room",b.room,"text",'maxlength="200" list="room-options" placeholder="Kitchen"')}${field("batch-prefix","Fixture label",b.prefix,"text",'maxlength="180" placeholder="Outlet"')}</div><div class="form-grid three"><label>Batch type<select name="batch-kind" aria-label="Batch type">${kinds.map(k=>option(k,k,b.kind)).join("")}</select></label>${field("batch-count","How many?",b.count,"number",'min="1" max="100"')}${field("batch-start","Start at (blank = next)",b.start,"number",'min="1" max="99999"')}</div>${button("Add numbered fixtures","add-numbered")}</details>
      <div class="section-head"><h3>Connected items <small>${c.fixtures.length}</small></h3>${button("+ Add fixture","add-fixture")}</div>
      <div class="fixtures">${c.fixtures.map((f,i)=>`<fieldset><legend>Fixture ${i+1}</legend><div class="form-grid">${field(`room-${i}`,"Room",f.room,"text",'required maxlength="200" list="room-options" placeholder="Kitchen"')}${field(`fixture-${i}`,"Fixture / location",f.name,"text",'required maxlength="200" placeholder="Outlet beside refrigerator"')}</div><div class="form-grid"><label>Type<select name="kind-${i}">${kinds.map(k=>option(k,k,f.kind)).join("")}</select></label>${field(`fixture-notes-${i}`,"Notes",f.notes,"text",'maxlength="2000" placeholder="GFCI protected, etc."')}</div>${this.areaField(f,i)}${this.connectionFields(f,i)}<div class="photo-editor">${f.photo_id ? this.photoMarkup(f) : ""}<input type="file" accept="image/*" data-photo-input="${i}" hidden><div class="photo-actions">${button(f.photo_id ? "Replace photo" : "Add photo","choose-photo",`data-index="${i}"`)}${f.photo_id ? button("Remove photo","remove-photo",`data-index="${i}" class="text-button danger"`) : ""}<span class="photo-status" data-photo-status="${i}" role="status"></span></div></div><div class="fixture-actions">${button("Duplicate fixture","duplicate-fixture",`class="text-button" data-index="${i}"`)}${button("Remove fixture","remove-fixture",`class="text-button danger" data-index="${i}"`)}</div></fieldset>`).join("") || '<p class="hint">Add lights, outlets or appliances to make this circuit easier to find.</p>'}</div>
      ${formActions("Save circuit",button("Delete circuit","remove-circuit",'class="danger"'),this.view==="mapping" ? '<button type="submit" name="flow" value="next">Save and check next</button>' : "")}</form>`,"circuit");
  }
  handleFields(c) {
    const b=this.selectedPanel.breakers.find(b=>b.id===c.breakerId);
    if(!b)throw new Error("The breaker no longer exists.");
    const choices=handleSets(b.type,b.span).filter(hs=>hs.every(h=>!b.circuits.some(x=>x.id!==c.id&&x.handles.includes(h))));
    return `<div class="form-grid">${field("amps","Amps (marked on the handle)",c.amps,"number",'required min="1" max="1200"')}<label>Assigned handles<select name="handles" aria-label="Assigned handles">${choices.map(hs=>option(hs.join(","),handleLabel(b,hs),c.handles.join(","))).join("")}</select></label></div><p class="on-breaker">On the ${h(breakerTitle(b).toLowerCase().replace(" ·"," in"))} ${button("Edit breaker","breaker",`data-id="${h(b.id)}"`)}</p>`;
  }
  areaField(f,i) {
    const areas=this.areaNames(), ids=Object.keys(areas).filter(id=>typeof areas[id]==="string"&&/^[a-z0-9_]{1,255}$/.test(id)).sort((a,b)=>areas[a].localeCompare(areas[b]));
    const persisted=(this.editor.originalFixtureIds.has(f.id)||this.editor.unlinkedCopies.has(f.id)), selected=f.area_id||(persisted?"":":auto:");
    return `<label>Home Assistant area<select name="area-${i}" aria-label="Home Assistant area">${option(":auto:","Match room name",selected)}${option("","Free-text room (not linked)",selected)}${f.area_id&&!ids.includes(f.area_id)?option(f.area_id,`Unavailable area · ${f.area_id}`,selected):""}${ids.map(id=>option(id,areas[id],selected)).join("")}</select></label>`;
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
    Object.assign(c,{name:data.get("name"),amps:Number(data.get("amps")),notes:data.get("notes"),verified:data.get("verified")});
    c.handles=String(data.get("handles")).split(",").map(Number); c.fixedBreaker=true;
    const optional=(target,key,value)=>{if(value) target[key]=value;else delete target[key];};
    for(const kind of ["power","energy"]) {
      const id=String(data.get(`${kind}_entity_id`) || "").trim(), state=this._hass?.states?.[id];
      if(id && state && !monitorCompatible(id,state,kind)) throw new Error(`Choose a ${kind} sensor with matching units.`);
      optional(c,`${kind}_entity_id`,id);
    }
    c.fixtures.forEach((f,i)=>{
      const previous={room:f.room,area_id:f.area_id};
      Object.assign(f,{room:data.get(`room-${i}`),name:data.get(`fixture-${i}`),kind:data.get(`kind-${i}`),notes:data.get(`fixture-notes-${i}`)});
      const chosen=data.get(`area-${i}`);
      const nextArea=chosen===":auto:"?areaFor(f.room,this.areaNames(),previous):chosen||"";
      optional(f,"area_id",nextArea);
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
      if(event.target.id==="breaker-form") {
        if(this.editor.saved && !this.changed()) this.closeDialog(); else await this.saveBreaker();
      } else if(event.target.id === "quick-label-form") {
        const data=new FormData(event.target), candidate=clone(this.doc), p=candidate.panels.find(x=>x.id===this.panelId);
        for(const slot of this.editor.slots) {
          const name=String(data.get("name-"+slot)||"").trim(), amps=Number(data.get("amps-"+slot));
          if(!name) continue;
          if(!Number.isInteger(amps)||amps<1||amps>1200) throw new Error("Enter the marked amperage for breaker "+slot+".");
          putCircuit(p,{id:uid(),slot,poles:1,tandem:"",amps,name,notes:"",verified:"",fixtures:[]});
        }
        await this.commit(candidate);
      } else if(event.target.id === "panel-form") {
        const data = new FormData(event.target), p = this.editor.value;
        Object.assign(p,{name:data.get("name"),location:data.get("location"),spaces:Number(data.get("spaces")),main_amps:Number(data.get("main_amps"))});
        const candidate = clone(this.doc), i = candidate.panels.findIndex(x=>x.id===p.id);
        if(i<0) candidate.panels.push(p); else candidate.panels[i]=p;
        validate(candidate); this.panelId=p.id;
        if(await this.commit(candidate) && i<0) this.quickLabelDialog();
      } else if(event.target.id === "circuit-form") {
        const advance=event.submitter?.value === "next", previousId=this.editor.value.id;
        if(await this.saveCircuit() && advance) this.reviewNext(previousId);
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
      const candidate=validate(areaRooms(clone(this.doc),this.areaNames()));
      for(const id of photoIds(candidate)) if(this.pendingPhotos[id]) {
        const result=await this._hass.callWS({type:"breakerboard/photo/upload",expected_id:id,data:this.pendingPhotos[id]});
        if(result.photo_id!==id) throw new Error("Restored photo ID does not match its backup.");
      }
      const result=await this._hass.callWS({type:"breakerboard/save",document:candidate});
      this.doc=areaRooms(validate(result.document),this.areaNames()); this.undoSnapshot=this.savedSnapshot || null; this.savedSnapshot=clone(this.doc); this.canEdit=result.can_edit; this.dirty=false; this.pendingPhotos={}; this.message=savedMessage; clearTimeout(this.toastTimer); this.toastTimer=setTimeout(()=>{ if(this.message===savedMessage) { this.message=""; this.showMessage(); } },10000);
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
      const imported=parseBackup(JSON.parse(await file.text()),this.areaNames()), candidate=areaRooms(imported.document,this.areaNames());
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
