const TYPES = new Set(["extrude","boss","cut","fillet","chamfer"]);
const PROFILES = new Set(["rectangle","circle"]);
export function validateFeature(feature,index=0){
  if(!feature||typeof feature!=="object"||!TYPES.has(feature.type))throw new Error("Feature "+(index+1)+": unsupported operation");
  if(typeof feature.id!=="string"||!feature.id.trim())throw new Error("Feature "+(index+1)+": missing identifier");
  if(typeof feature.name!=="string"||!feature.name.trim())throw new Error("Feature "+(index+1)+": missing name");
  if(["extrude","boss","cut"].includes(feature.type)){
    if(!PROFILES.has(feature.profile))throw new Error("Feature "+(index+1)+": unsupported sketch profile");
    const dimensions=feature.profile==="rectangle"?[feature.width,feature.depth,feature.height]:[feature.diameter,feature.height];
    if(!dimensions.every(v=>Number.isFinite(v)&&v>0))throw new Error("Feature "+(index+1)+": dimensions must be positive numbers");
    if(![feature.x??0,feature.y??0,feature.z??0].every(Number.isFinite))throw new Error("Feature "+(index+1)+": placement must use finite coordinates");
  }
  if(["fillet","chamfer"].includes(feature.type)&&!(Number.isFinite(feature.radius)&&feature.radius>0))throw new Error("Feature "+(index+1)+": radius must be positive");
  return true;
}
export function validateFeatureHistory(features){
  if(!Array.isArray(features)||!features.length)throw new Error("Create a base extrusion before adding features.");
  if(features[0].type!=="extrude")throw new Error("The first feature must be a base extrusion.");
  features.forEach(validateFeature);return true;
}
export function createFeature(type,values={}){
  const names={extrude:"Base Extrusion",boss:"Additive Extrusion",cut:"Pocket Cut",fillet:"Edge Fillet",chamfer:"Edge Chamfer"};
  const feature={id:"feature-"+Date.now()+"-"+Math.random().toString(36).slice(2,8),type,name:names[type]||"Feature",...values};
  validateFeature(feature);return feature;
}
export function serializeCADDocument(features){
  validateFeatureHistory(features);
  return JSON.stringify({format:"HOLO-CAD",version:1,units:"mm",features},null,2);
}
export function deserializeCADDocument(source){
  let parsed;try{parsed=JSON.parse(source);}catch{throw new Error("CAD document is not valid JSON");}
  if(!parsed||parsed.format!=="HOLO-CAD"||parsed.version!==1||parsed.units!=="mm")throw new Error("File is not a supported HOLO CAD document");
  validateFeatureHistory(parsed.features);return parsed.features.map(feature=>({...feature}));
}
