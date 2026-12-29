import {validate,migrate,allFixtures} from "./core.js?v=0.6.0";

export const MAX_BACKUP_BYTES=64*1024*1024;
export const photoIds = document => [...new Set(allFixtures(document).map(f=>f.photo_id).filter(Boolean))];
export function makeBackup(document, photos={}) {
  validate(document);
  if(!photoIds(document).length) return structuredClone(document);
  return parseBackup({format:"breakerboard-backup",backup_version:1,document,photos}).backup;
}
// Older exports are upgraded with the current Home Assistant areas, {area_id: name}.
export function parseBackup(value, areas={}) {
  if(value?.format !== "breakerboard-backup") return {document:validate(migrate(value,areas)),photos:{}};
  if(value.backup_version!==1 || Object.keys(value).sort().join()!==["backup_version","document","format","photos"].sort().join()) throw new Error("Unsupported photo backup format.");
  const document=validate(migrate(value.document,areas)), photos=value.photos;
  if(!photos || typeof photos!=="object" || Array.isArray(photos)) throw new Error("Invalid photo backup.");
  const ids=photoIds(document);
  if(Object.keys(photos).length!==ids.length || ids.some(id=>!Object.hasOwn(photos,id))) throw new Error("The backup is missing a linked photo or contains extra photos.");
  for(const [id,data] of Object.entries(photos)) {
    if(!/^[0-9a-f]{64}$/.test(id) || typeof data!=="string" || data.length>699052
      || !data.startsWith("/9j/") || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new Error("Invalid JPEG in photo backup.");
  }
  const backup={...value,document};
  if(new TextEncoder().encode(JSON.stringify(backup)).length>MAX_BACKUP_BYTES) throw new Error("Photo backup exceeds 64 MB. Use a full Home Assistant backup for larger collections.");
  return {document,photos,backup};
}
export function monitorCompatible(entityId,state,kind) {
  if(!entityId.startsWith("sensor.") || !state) return false;
  const unit=state.attributes?.unit_of_measurement;
  const common=kind==="power" ? ["W","kW","MW"] : ["Wh","kWh","MWh","J","kJ","MJ","GJ"];
  return common.includes(unit) && (!state.attributes?.device_class || state.attributes.device_class===kind);
}
export function monitorReading(states,entityId,kind) {
  const state=states?.[entityId];
  if(!state || ["unavailable","unknown"].includes(state.state)) return "Not available";
  if(!monitorCompatible(entityId,state,kind) || state.state.trim()==="" || !Number.isFinite(Number(state.state))) return "Check sensor units";
  return `${state.state} ${state.attributes.unit_of_measurement}`;
}
export async function preparePhoto(file) {
  if(!file || file.size>15*1024*1024) throw new Error("Choose a photo smaller than 15 MB.");
  const url=URL.createObjectURL(file), image=new Image();
  try {
    image.src=url;
    await image.decode();
    if(!image.naturalWidth || !image.naturalHeight || image.naturalWidth*image.naturalHeight>50000000) throw new Error("Photo dimensions are too large.");
    const scale=Math.min(1,1280/Math.max(image.naturalWidth,image.naturalHeight)), canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale)); canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const context=canvas.getContext("2d"); context.fillStyle="white"; context.fillRect(0,0,canvas.width,canvas.height); context.drawImage(image,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL("image/jpeg",0.82).split(",")[1];
    if(data.length>2000000) throw new Error("Choose a smaller photo.");
    return data;
  } catch(err) { throw new Error(`Could not prepare this photo. Try JPEG, PNG or WebP. ${err.message || ""}`); }
  finally { URL.revokeObjectURL(url); }
}
