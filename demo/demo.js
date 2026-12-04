import "../custom_components/breakerboard/frontend/breakerboard.js";
import {validate} from "../custom_components/breakerboard/frontend/core.js";
import {sample} from "./sample.js";
import {photoIds} from "../custom_components/breakerboard/frontend/media.js";

const key="breakerboard-demo-v1", readonly=new URLSearchParams(location.search).has("readonly");
const photoKey="breakerboard-demo-photos-v1";
function read() { return JSON.parse(localStorage.getItem(key) || JSON.stringify(sample)); }
const app=document.querySelector("breakerboard-panel");
app.hass={
  states:{
    "switch.counter_plug":{state:"on",attributes:{friendly_name:"Counter smart plug"}},
    "sensor.kitchen_circuit_power":{state:"350",attributes:{friendly_name:"Kitchen circuit power",device_class:"power",unit_of_measurement:"W"}},
    "sensor.kitchen_circuit_energy":{state:"4567.8",attributes:{friendly_name:"Kitchen circuit energy",device_class:"energy",unit_of_measurement:"kWh"}},
    "sensor.counter_plug_power":{state:"30",attributes:{friendly_name:"Counter plug power",device_class:"power",unit_of_measurement:"W"}},
  },
  callWS: async msg=>{
    if(msg.type === "breakerboard/get") return {document:read(),can_edit:!readonly};
    if(msg.type === "breakerboard/inventory") {
      if(readonly) throw new Error("Only administrators can browse device inventory.");
      return {devices:[{id:"sample-plug",name:"Kitchen counter plug"}],entities:[{entity_id:"switch.counter_plug",name:"Counter smart plug",device_id:"sample-plug"},{entity_id:"sensor.counter_plug_power",name:"Counter plug power",device_id:"sample-plug"}]};
    }
    if(msg.type === "breakerboard/photo/upload") {
      if(readonly) throw new Error("Only administrators can upload photos.");
      const bytes=Uint8Array.from(atob(msg.data),c=>c.charCodeAt(0));
      const hash=[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(n=>n.toString(16).padStart(2,"0")).join("");
      if(msg.expected_id && hash!==msg.expected_id) throw new Error("Backup photo does not match its ID.");
      const photos=JSON.parse(localStorage.getItem(photoKey)||"{}"); photos[hash]=msg.data;localStorage.setItem(photoKey,JSON.stringify(photos));return {photo_id:hash};
    }
    if(msg.type === "breakerboard/photo/get") {
      if(readonly && !photoIds(read()).includes(msg.photo_id)) throw new Error("Photo is not linked to this directory.");
      const photos=JSON.parse(localStorage.getItem(photoKey)||"{}");
      if(!photos[msg.photo_id]) throw new Error("Photo not found.");
      return {data:photos[msg.photo_id],mime_type:"image/jpeg"};
    }
    if(msg.type === "breakerboard/save") {
      if(readonly) throw new Error("Only administrators can edit.");
      const candidate=validate(structuredClone(msg.document)), current=read();
      const photos=JSON.parse(localStorage.getItem(photoKey)||"{}");
      if(photoIds(candidate).some(id=>!photos[id])) throw new Error("A linked photo is missing.");
      if(current.revision !== candidate.revision) throw new Error("Someone else saved changes. Export your work, then reload.");
      candidate.revision++;
      localStorage.setItem(key,JSON.stringify(candidate));
      return {document:candidate,can_edit:true};
    }
    throw new Error("Unsupported demo command");
  },
  connection:{subscribeMessage:async callback=>{
    const listener=e=>{if(e.key===key) callback({revision:read().revision});};
    window.addEventListener("storage",listener);
    return ()=>window.removeEventListener("storage",listener);
  }},
};
document.querySelector("#reset").onclick=()=>{
  if(confirm("Reset the demo to its original sample directory?")) {localStorage.removeItem(key);localStorage.removeItem(photoKey);location.reload();}
};
