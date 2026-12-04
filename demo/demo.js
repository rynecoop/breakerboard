import "../custom_components/breakerboard/frontend/breakerboard.js";
import {validate} from "../custom_components/breakerboard/frontend/core.js";
import {sample} from "./sample.js";

const key="breakerboard-demo-v1", readonly=new URLSearchParams(location.search).has("readonly");
function read() { return JSON.parse(localStorage.getItem(key) || JSON.stringify(sample)); }
const app=document.querySelector("breakerboard-panel");
app.hass={
  callWS: async msg=>{
    if(msg.type === "breakerboard/get") return {document:read(),can_edit:!readonly};
    if(msg.type === "breakerboard/save") {
      if(readonly) throw new Error("Only administrators can edit.");
      const candidate=validate(structuredClone(msg.document)), current=read();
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
  if(confirm("Reset the demo to its original sample directory?")) {localStorage.removeItem(key);location.reload();}
};
