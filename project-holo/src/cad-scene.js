const MODES = new Set(["solid","hole"]);
const PROFILES = new Set(["rectangle","circle"]);
const finiteVector = (value, keys, label) => {
  if (!value || typeof value !== "object" || !keys.every(key => Number.isFinite(value[key] ?? 0))) {
    throw new Error("CAD object " + label + " must contain finite coordinates.");
  }
};
function normalizeObject(input) {
  if (!input || typeof input !== "object" || typeof input.id !== "string" || !input.id.trim()) {
    throw new Error("Every CAD object needs a non-empty id.");
  }
  const mode = input.mode ?? "solid";
  if (!MODES.has(mode)) throw new Error("CAD object mode must be solid or hole.");
  const profile = input.profile ?? "rectangle";
  if (!PROFILES.has(profile)) throw new Error("CAD object profile is not supported.");
  const dimensions = profile === "circle" ? [input.diameter, input.height] : [input.width, input.depth, input.height];
  if (!dimensions.every(value => Number.isFinite(value) && value > 0)) {
    throw new Error("CAD object dimensions must be positive finite numbers.");
  }
  finiteVector(input.position ?? {x:0,y:0,z:0}, ["x","y","z"], "position");
  finiteVector(input.rotation ?? {x:0,y:0,z:0}, ["x","y","z"], "rotation");
  finiteVector(input.scale ?? {x:1,y:1,z:1}, ["x","y","z"], "scale");
  const scale = input.scale ?? {x:1,y:1,z:1};
  if (![scale.x ?? 1, scale.y ?? 1, scale.z ?? 1].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error("CAD object scale factors must be positive.");
  }
  return {
    id: input.id, name: String(input.name ?? input.id), mode,
    visible: input.visible !== false, profile,
    ...(profile === "circle" ? {diameter:input.diameter} : {width:input.width,depth:input.depth}),
    height:input.height,
    position:{x:0,y:0,z:0,...input.position},
    rotation:{x:0,y:0,z:0,...input.rotation},
    scale:{x:1,y:1,z:1,...input.scale},
    color:input.color ?? "#8adce8",
    groupId:input.groupId ?? null,
    features:Array.isArray(input.features) ? input.features.map(feature=>({...feature})) : []
  };
}
export function validateCADScene(scene) {
  if (!scene || scene.format !== "HOLO-SCENE" || scene.version !== 1 || !Array.isArray(scene.objects)) {
    throw new Error("Unsupported Holo CAD scene.");
  }
  const ids = new Set();
  scene.objects.forEach(object => {
    const normalized = normalizeObject(object);
    if (ids.has(normalized.id)) throw new Error("CAD object ids must be unique.");
    ids.add(normalized.id);
  });
  if (!Array.isArray(scene.selection) || scene.selection.some(id => !ids.has(id))) {
    throw new Error("CAD scene selection references a missing object.");
  }
  return true;
}
export function createCADScene(objects=[]) {
  const scene={format:"HOLO-SCENE",version:1,objects:objects.map(normalizeObject),selection:[]};
  validateCADScene(scene);
  return scene;
}
export function addSceneObject(scene, input) {
  const object=normalizeObject(input);
  if (scene.objects.some(item=>item.id===object.id)) throw new Error("CAD object ids must be unique.");
  scene.objects.push(object);
  validateCADScene(scene);
  return object;
}
export function selectSceneObjects(scene, ids) {
  const available=new Set(scene.objects.map(object=>object.id));
  const unique=[...new Set(ids)];
  if (unique.some(id=>!available.has(id))) throw new Error("Cannot select a missing CAD object.");
  scene.selection=unique;
  return scene.selection;
}
export function updateSceneObject(scene,id,patch) {
  const object=scene.objects.find(item=>item.id===id);
  if (!object) throw new Error("CAD object not found: "+id);
  const next={...object,...patch,
    position:patch.position?{...object.position,...patch.position}:object.position,
    rotation:patch.rotation?{...object.rotation,...patch.rotation}:object.rotation,
    scale:patch.scale?{...object.scale,...patch.scale}:object.scale};
  const normalized=normalizeObject(next);
  Object.assign(object,normalized);
  return object;
}
export function groupSceneObjects(scene,ids,groupId) {
  const unique=[...new Set(ids)];
  if (unique.length<2) throw new Error("Select at least two objects to create a group.");
  if (typeof groupId!=="string"||!groupId.trim()) throw new Error("A group needs an id.");
  selectSceneObjects(scene,unique);
  unique.forEach(id=>updateSceneObject(scene,id,{groupId}));
  return groupId;
}
export function ungroupSceneObjects(scene,groupId) {
  scene.objects.filter(object=>object.groupId===groupId).forEach(object=>{object.groupId=null;});
}
export function setSceneVisibility(scene,ids,visible) {
  if (typeof visible!=="boolean") throw new Error("Visibility must be true or false.");
  ids.forEach(id=>updateSceneObject(scene,id,{visible}));
}
export function setSceneMode(scene,ids,mode) {
  if (!MODES.has(mode)) throw new Error("CAD object mode must be solid or hole.");
  ids.forEach(id=>updateSceneObject(scene,id,{mode}));
}
export function deleteSceneObjects(scene,ids) {
  const removed=new Set(ids);
  scene.objects=scene.objects.filter(object=>!removed.has(object.id));
  scene.selection=scene.selection.filter(id=>!removed.has(id));
  const counts=new Map();
  scene.objects.forEach(object=>{if(object.groupId)counts.set(object.groupId,(counts.get(object.groupId)||0)+1);});
  scene.objects.forEach(object=>{if(object.groupId&&(counts.get(object.groupId)||0)<2)object.groupId=null;});
  return scene.objects;
}
export function resolveSceneGroups(scene) {
  const grouped=new Map(),result=[];
  for(const object of scene.objects.filter(item=>item.visible)){
    const key=object.groupId ?? "object:"+object.id;
    if(!grouped.has(key))grouped.set(key,{id:object.groupId,objects:[],solids:[],holes:[]});
    const group=grouped.get(key);
    group.objects.push(object);
    group[object.mode==="hole"?"holes":"solids"].push(object);
  }
  for(const group of grouped.values()) result.push(group);
  return result;
}
export function serializeCADScene(scene) {
  validateCADScene(scene);
  return JSON.stringify(scene,null,2);
}
export function deserializeCADScene(source) {
  let parsed;
  try { parsed=JSON.parse(source); } catch { throw new Error("CAD scene is not valid JSON."); }
  validateCADScene(parsed);
  const scene=createCADScene(parsed.objects);\n  scene.selection=[...parsed.selection];\n  return scene;
}
