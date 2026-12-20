import { validateFeatureHistory } from "./cad-model.js";
import { createCADScene, addSceneObject, selectSceneObjects, groupSceneObjects, ungroupSceneObjects, setSceneVisibility, setSceneMode, deleteSceneObjects } from "./cad-scene.js";

const FEATURE_TYPES = new Set(["base","boss","pocket","fillet","chamfer"]);
const CONTROL_TYPES = new Set(["repeat-start","repeat-end","setvar"]);
const MAX_REPEAT = 50;
const MAX_FEATURES = 200;
const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

function numeric(value, key, blockIndex, variables) {
  if (typeof value === "string") {
    const expression = value.trim();
    const match = expression.match(/^\$([A-Za-z_][A-Za-z0-9_]*)(?:\s*([+*/-])\s*(-?\d+(?:\.\d+)?|\$[A-Za-z_][A-Za-z0-9_]*))?$/);
    if (match) {
      if (!(match[1] in variables)) throw new Error("Block " + (blockIndex + 1) + ": variable $" + match[1] + " is not defined.");
      const base = Number(variables[match[1]]);
      const operandToken = match[3];
      const operand = operandToken === undefined
        ? null
        : operandToken.startsWith("$")
          ? (operandToken.slice(1) in variables ? Number(variables[operandToken.slice(1)]) : NaN)
          : Number(operandToken);
      if (operandToken !== undefined && !Number.isFinite(operand)) throw new Error("Block " + (blockIndex + 1) + ": variable in " + key + " is not defined.");
      const result = match[2] === "+" ? base + operand
        : match[2] === "-" ? base - operand
        : match[2] === "*" ? base * operand
        : match[2] === "/" ? base / operand
        : base;
      if (!Number.isFinite(result)) throw new Error("Block " + (blockIndex + 1) + ": " + key + " must resolve to a finite number.");
      return result;
    }
  }
  const result = Number(value);
  if (!Number.isFinite(result)) throw new Error("Block " + (blockIndex + 1) + ": " + key + " must be a number or a defined variable.");
  return result;
}

function findLoopEnd(blocks, start) {
  let depth = 0;
  for (let i = start; i < blocks.length; i++) {
    if (blocks[i]?.type === "repeat-start") depth++;
    if (blocks[i]?.type === "repeat-end" && --depth === 0) return i;
  }
  throw new Error("Block " + (start + 1) + ": missing REPEAT END block.");
}

const MODIFY_TYPES = new Set(["select-all","select-object","move","move-to","rotate","scale","scale-xyz","set-size","copy","set-color","set-color-rgb","set-color-hsb","create-group","group","ungroup","hide","show","delete-object","set-mode","position-reporter","size-reporter","new-solid","new-hole"]);
const AXES = ["x","y","z"];
function dimensionsOf(feature) {
  return feature.profile === "circle"
    ? [feature.diameter, feature.diameter, feature.height]
    : [feature.width, feature.depth, feature.height];
}
function updateReporters(feature, variables) {
  const [sx, sy, sz] = dimensionsOf(feature);
  variables.position_x_min = Number(feature.x || 0) - sx / 2;
  variables.position_x_max = Number(feature.x || 0) + sx / 2;
  variables.position_y_min = Number(feature.y || 0) - sy / 2;
  variables.position_y_max = Number(feature.y || 0) + sy / 2;
  variables.position_z_min = Number(feature.z || 0);
  variables.position_z_max = Number(feature.z || 0) + sz;
  variables.size_x = sx; variables.size_y = sy; variables.size_z = sz;
}
function setDimension(feature, axis, value) {
  if (feature.profile === "circle" && (axis === "width" || axis === "depth")) feature.diameter = value;
  else feature[axis] = value;
}
function objectFeatureIndexes(features, objectId) {
  return features.map((feature,index)=>feature.objectId===objectId?index:-1).filter(index=>index>=0);
}
function objectBaseFeature(features, objectId) {
  const indexes=objectFeatureIndexes(features,objectId);
  return features[indexes.find(index=>features[index].type==="extrude")??indexes[0]];
}
function applyObjectScale(features, objectId, factors, variables) {
  const base=objectBaseFeature(features,objectId);
  if(!base)throw new Error("Cannot scale an object without a base feature.");
  const [fx,fy,fz]=factors;
  if(factors.some(value=>!Number.isFinite(value)||value<=0))throw new Error("Scale factors must be greater than zero.");
  const origin={x:Number(base.x||0),y:Number(base.y||0),z:Number(base.z||0)};
  objectFeatureIndexes(features,objectId).forEach(index=>{
    const feature=features[index];
    feature.x=origin.x+(Number(feature.x||0)-origin.x)*fx;
    feature.y=origin.y+(Number(feature.y||0)-origin.y)*fy;
    feature.z=origin.z+(Number(feature.z||0)-origin.z)*fz;
    feature.scaleX=(feature.scaleX||1)*fx;feature.scaleY=(feature.scaleY||1)*fy;feature.scaleZ=(feature.scaleZ||1)*fz;
    if(feature.profile==="circle")feature.diameter*=((fx+fy)/2);
    else if(feature.profile==="rectangle"){feature.width*=fx;feature.depth*=fy;}
    feature.height*=fz;
  });
  updateReporters(base,variables);
}
function rotateObjectFeatures(features,objectId,axis,angle,variables) {
  const base=objectBaseFeature(features,objectId);
  if(!base)throw new Error("Cannot rotate an object without a base feature.");
  const origin={x:Number(base.x||0),y:Number(base.y||0),z:Number(base.z||0)};
  const radians=angle*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians);
  objectFeatureIndexes(features,objectId).forEach(index=>{
    const feature=features[index],dx=Number(feature.x||0)-origin.x,dy=Number(feature.y||0)-origin.y,dz=Number(feature.z||0)-origin.z;
    if(axis==="x"){feature.y=origin.y+dy*cos-dz*sin;feature.z=origin.z+dy*sin+dz*cos;}
    else if(axis==="y"){feature.x=origin.x+dx*cos+dz*sin;feature.z=origin.z-dx*sin+dz*cos;}
    else{feature.x=origin.x+dx*cos-dy*sin;feature.y=origin.y+dx*sin+dy*cos;}
    const key="rotation"+axis.toUpperCase();feature[key]=(feature[key]||0)+angle;
  });
  updateReporters(base,variables);
}
export function compileCodeblocks(blocks) {
  if (!Array.isArray(blocks) || !blocks.length) throw new Error("Add at least one block to your program.");
  const features = [], variables = Object.create(null), scene = createCADScene();
  let selected = [], selectedObjectIds = [], activeObjectId = null, lastCreated = -1, groupCount = 0, objectCount = 0;
  const targets = () => selected.length ? selected : lastCreated >= 0 ? [lastCreated] : [];
  function execute(start, end, depth = 0) {
    if (depth > 4) throw new Error("Loops can only be nested four levels deep.");
    for (let i = start; i < end; i++) {
      const block = blocks[i], index = i;
      if (!block || (!FEATURE_TYPES.has(block.type) && !CONTROL_TYPES.has(block.type) && !MODIFY_TYPES.has(block.type))) throw new Error("Block " + (index + 1) + " is not supported.");
      if (block.type === "repeat-end") throw new Error("Block " + (index + 1) + ": REPEAT END has no matching REPEAT block.");
      if (block.type === "setvar") {
        const name = String(block.name ?? "").trim();
        if (!NAME_PATTERN.test(name)) throw new Error("Block " + (index + 1) + ": use a valid variable name (letters, numbers and underscores; no spaces).");
        variables[name] = numeric(block.value, "variable value", index, variables);
        continue;
      }
      if (block.type === "repeat-start") {
        const loopEnd = findLoopEnd(blocks, i);
        if (loopEnd >= end) throw new Error("Block " + (index + 1) + ": REPEAT block is not closed inside its parent loop.");
        const count = numeric(block.count ?? 2, "repeat count", index, variables);
        if (!Number.isInteger(count) || count < 1 || count > MAX_REPEAT) throw new Error("Block " + (index + 1) + ": repeat count must be a whole number from 1 to " + MAX_REPEAT + ".");
        const variable = String(block.indexVar || "i").trim();
        if (!NAME_PATTERN.test(variable)) throw new Error("Block " + (index + 1) + ": use a valid loop variable name.");
        const previous = variables[variable], existed = Object.hasOwn(variables, variable);
        for (let iteration = 1; iteration <= count; iteration++) {
          variables[variable] = iteration;
          execute(i + 1, loopEnd, depth + 1);
          if (features.length > MAX_FEATURES) throw new Error("Program creates too many generated features (limit " + MAX_FEATURES + ").");
        }
        if (existed) variables[variable] = previous; else delete variables[variable];
        i = loopEnd;
        continue;
      }
      const n = (key, fallback) => numeric(block[key] ?? fallback, key, index, variables);
      const common = { id: "codeblock-" + (features.length + 1), name: block.label || block.type };
      if (["base","boss","pocket","new-solid","new-hole"].includes(block.type)) {
        const profile = block.profile === "circle" ? "circle" : "rectangle";
        const isNewObject = ["base","new-solid","new-hole"].includes(block.type);
        if (!isNewObject && !activeObjectId) throw new Error("Block " + (index + 1) + ": the first feature must be a base extrusion; create a base solid first.");
        const feature = { ...common, type: block.type === "boss" ? "boss" : block.type === "pocket" ? "cut" : "extrude",
          profile, height: n("height", 10), x: n("x", 0), y: n("y", 0), z: n("z", 0),
          rotationX: 0, rotationY: 0, rotationZ: 0, scaleX: 1, scaleY: 1, scaleZ: 1,
          ...(profile === "circle" ? { diameter: n("diameter", 20) } : { width: n("width", 40), depth: n("depth", 30) }) };
        if (isNewObject) {
          const objectId = "object-" + (++objectCount);
          feature.objectId = objectId;
          addSceneObject(scene, {id:objectId,name:block.name||block.label||(block.type==="new-hole"?"Hole "+objectCount:"Solid "+objectCount),
            mode:block.type==="new-hole"?"hole":"solid",profile,...(profile==="circle"?{diameter:feature.diameter}:{width:feature.width,depth:feature.depth}),
            height:feature.height,position:{x:feature.x,y:feature.y,z:feature.z},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},features:[feature]});
          activeObjectId=objectId;selectedObjectIds=[objectId];
        } else {
          feature.objectId=activeObjectId;
          const owner=scene.objects.find(object=>object.id===activeObjectId);
          owner.features.push({...feature});
        }
        features.push(feature); lastCreated=features.length-1;selected=features.map((item,j)=>item.objectId===activeObjectId?j:-1).filter(j=>j>=0);
        updateReporters(feature,variables);
      } else if (block.type === "fillet" || block.type === "chamfer") {
        if (!activeObjectId) throw new Error("Block " + (index + 1) + ": create or select an object before finishing it.");
        const feature={...common,type:block.type,radius:n("radius",1),objectId:activeObjectId};
        features.push(feature);scene.objects.find(object=>object.id===activeObjectId).features.push({...feature});
      } else if (block.type === "select-all") {
        selected = features.map((f, j) => j).filter(j => features[j].type !== "fillet" && features[j].type !== "chamfer");
        selectedObjectIds = scene.objects.map(object=>object.id);
        selectSceneObjects(scene,selectedObjectIds);
      } else if (block.type === "select-object") {
        const query=String(block.objectId||block.name||"").trim();
        const object=scene.objects.find(item=>item.id===query||item.name===query);
        if(!object)throw new Error("Block "+(index+1)+": object not found: "+query);
        activeObjectId=object.id;selectedObjectIds=[object.id];
        selected=features.map((feature,j)=>feature.objectId===object.id?j:-1).filter(j=>j>=0);lastCreated=selected.at(-1)??lastCreated;
        selectSceneObjects(scene,[object.id]);
      } else if (block.type === "group" || block.type === "create-group") {
        groupCount++;
        groupSceneObjects(scene,selectedObjectIds,"group-"+groupCount);
      } else if (block.type === "ungroup") {
        const ids=new Set(selectedObjectIds);
        scene.objects.filter(object=>ids.has(object.id)&&object.groupId).map(object=>object.groupId).forEach(id=>ungroupSceneObjects(scene,id));
      } else if (block.type === "hide" || block.type === "show") {
        setSceneVisibility(scene,selectedObjectIds,block.type==="show");
      } else if (block.type === "set-mode") {
        setSceneMode(scene,selectedObjectIds,block.mode==="hole"?"hole":"solid");
      } else if (block.type === "delete-object") {
        const removed=new Set(selectedObjectIds);
        deleteSceneObjects(scene,selectedObjectIds);
        for(let j=features.length-1;j>=0;j--)if(removed.has(features[j].objectId))features.splice(j,1);
        selected=[];selectedObjectIds=[];
        activeObjectId=scene.objects.at(-1)?.id??null;
        lastCreated=features.length-1;
      } else if (block.type === "copy") {
        const sourceIds=selectedObjectIds.length?[...selectedObjectIds]:activeObjectId?[activeObjectId]:[];
        if(!sourceIds.length)throw new Error("Block "+(index+1)+": add or select an object before copying it.");
        const dx=n("offsetX",10),dy=n("offsetY",0),dz=n("offsetZ",0);
        const copyGroupId=sourceIds.length>1?"group-"+(++groupCount):null,createdIds=[];
        let copiedBase=null;
        sourceIds.forEach(sourceId=>{
          const source=scene.objects.find(object=>object.id===sourceId);
          if(!source)throw new Error("Block "+(index+1)+": selected object no longer exists.");
          const objectId="object-"+(++objectCount);
          const sourceFeatures=features.filter(feature=>feature.objectId===source.id);
          const duplicates=sourceFeatures.map((feature,copyIndex)=>{
            const clone={...feature,id:"codeblock-"+(features.length+copyIndex+1),objectId,name:(feature.name||source.name)+" Copy"};
            clone.x=Number(feature.x||0)+dx;clone.y=Number(feature.y||0)+dy;clone.z=Number(feature.z||0)+dz;
            return clone;
          });
          const base=duplicates.find(feature=>feature.type==="extrude")||duplicates[0];
          if(!base)throw new Error("Block "+(index+1)+": selected object has no geometry to copy.");
          addSceneObject(scene,{...source,id:objectId,name:source.name+" Copy",groupId:copyGroupId,features:duplicates,
            position:{x:base.x||0,y:base.y||0,z:base.z||0}});
          const firstIndex=features.length;features.push(...duplicates);
          selected.push(...duplicates.map((feature,j)=>firstIndex+j));
          createdIds.push(objectId);copiedBase=base;lastCreated=features.length-1;
        });
        selectedObjectIds=createdIds;activeObjectId=createdIds.at(-1);
        selectSceneObjects(scene,createdIds);
        if(copiedBase)updateReporters(copiedBase,variables);
      } else if (block.type === "move" || block.type === "move-to") {
        const objectIds=selectedObjectIds.length?selectedObjectIds:activeObjectId?[activeObjectId]:[];
        if(!objectIds.length)throw new Error("Block "+(index+1)+": add or select an object before moving it.");
        objectIds.forEach(objectId=>{
          const base=objectBaseFeature(features,objectId);
          if(!base)throw new Error("Block "+(index+1)+": selected object has no base feature.");
          const delta={};
          AXES.forEach(axis=>{const target=n(axis,Number(base[axis]||0));delta[axis]=block.type==="move-to"?target-Number(base[axis]||0):n(axis,0);});
          objectFeatureIndexes(features,objectId).forEach(j=>AXES.forEach(axis=>{features[j][axis]=Number(features[j][axis]||0)+delta[axis];}));
          updateReporters(base,variables);
        });
      } else if (block.type === "rotate") {
        const objectIds=selectedObjectIds.length?selectedObjectIds:activeObjectId?[activeObjectId]:[];
        if(!objectIds.length)throw new Error("Block "+(index+1)+": add or select an object before rotating it.");
        const axis=String(block.axis||"z").toLowerCase();
        if(!AXES.includes(axis))throw new Error("Block "+(index+1)+": rotation axis must be X, Y or Z.");
        const angle=n("angle",90);
        objectIds.forEach(objectId=>rotateObjectFeatures(features,objectId,axis,angle,variables));
      } else if (block.type === "scale" || block.type === "scale-xyz") {
        const objectIds=selectedObjectIds.length?selectedObjectIds:activeObjectId?[activeObjectId]:[];
        if(!objectIds.length)throw new Error("Block "+(index+1)+": add or select an object before scaling it.");
        const factors=block.type==="scale"?[n("factor",1),n("factor",1),n("factor",1)]:[n("x",1),n("y",1),n("z",1)];
        objectIds.forEach(objectId=>applyObjectScale(features,objectId,factors,variables));
      } else if (block.type === "set-size") {
        const objectIds=selectedObjectIds.length?selectedObjectIds:activeObjectId?[activeObjectId]:[];
        if(!objectIds.length)throw new Error("Block "+(index+1)+": add or select an object before setting its size.");
        objectIds.forEach(objectId=>{
          const base=objectBaseFeature(features,objectId);
          if(!base)throw new Error("Block "+(index+1)+": selected object has no base feature.");
          const current=dimensionsOf(base);
          const target=base.profile==="circle"?[n("diameter",base.diameter),n("diameter",base.diameter),n("height",base.height)]:[n("width",base.width),n("depth",base.depth),n("height",base.height)];
          applyObjectScale(features,objectId,target.map((value,i)=>value/current[i]),variables);
        });
      } else if (block.type === "set-color" || block.type === "set-color-rgb" || block.type === "set-color-hsb") {
        const objectIds=selectedObjectIds.length?selectedObjectIds:activeObjectId?[activeObjectId]:[];
        if(!objectIds.length)throw new Error("Add or select a shape before setting its color.");
        let hex;
        if(block.type==="set-color"){
          hex=String(block.color||"#35e0c1").trim();
          if(!/^#[0-9a-fA-F]{6}$/.test(hex))throw new Error("Color must be a six-digit hex value such as #35e0c1.");
        }else if(block.type==="set-color-rgb"){
          const rgb=["r","g","b"].map(key=>Math.round(Math.max(0,Math.min(255,n(key,100)))));
          hex="#"+rgb.map(value=>value.toString(16).padStart(2,"0")).join("");
        }else{
          const h=((n("h",180)%360)+360)%360,s=Math.max(0,Math.min(100,n("s",100)))/100,v=Math.max(0,Math.min(100,n("b",100)))/100;
          const c=v*s,x=c*(1-Math.abs((h/60)%2-1)),m=v-c,parts=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
          hex="#"+parts.map(value=>Math.round((value+m)*255).toString(16).padStart(2,"0")).join("");
        }
        objectIds.forEach(objectId=>{
          const object=scene.objects.find(item=>item.id===objectId);
          if(object)object.color=hex;
          objectFeatureIndexes(features,objectId).forEach(j=>{features[j].color=hex;});
        });
      } else if (block.type === "position-reporter" || block.type === "size-reporter") {
        const objectId=selectedObjectIds.at(-1)||activeObjectId;
        const f=objectId?objectBaseFeature(features,objectId):features[lastCreated];
        if(!f)throw new Error("Add or select a shape before using a reporter block.");
        updateReporters(f,variables);
        const axis=String(block.axis||"x").toLowerCase(),edge=String(block.edge||"min").toLowerCase();
        if(!AXES.includes(axis))throw new Error("Block "+(index+1)+": reporter axis must be X, Y or Z.");
        const key=block.type==="size-reporter"?"size_"+axis:"position_"+axis+(edge==="max"?"_max":"_min");
        const name=String(block.name||key).trim();
        if(!NAME_PATTERN.test(name))throw new Error("Block "+(index+1)+": reporter needs a valid variable name.");
        variables[name]=variables[key];
      }
      if (features.length > MAX_FEATURES) throw new Error("Program creates too many generated features (limit " + MAX_FEATURES + ").");
    }
  }
  execute(0, blocks.length);
  scene.objects.forEach(object=>{
    object.features=features.filter(feature=>feature.objectId===object.id).map(feature=>({...feature}));
    const base=object.features.find(feature=>feature.type==="extrude")||object.features[0];
    if(base){
      object.position={x:base.x||0,y:base.y||0,z:base.z||0};
      object.rotation={x:base.rotationX||0,y:base.rotationY||0,z:base.rotationZ||0};
      object.scale={x:base.scaleX||1,y:base.scaleY||1,z:base.scaleZ||1};
      object.profile=base.profile;
      if(base.profile==="circle")object.diameter=base.diameter;
      else{object.width=base.width;object.depth=base.depth;}
      object.height=base.height;
      object.color=base.color||object.color;
    }
  });
  selectSceneObjects(scene,selectedObjectIds.filter(id=>scene.objects.some(object=>object.id===id)));
  const result = features;
  result.reporters = Object.fromEntries(Object.entries(variables));
  validateFeatureHistory(result);
  result.scene = scene;
  return result;
}

export function inspectCodeblockStructure(blocks) {
  const depths = [], pairs = [], errors = [], stack = [];
  for (let index = 0; index < blocks.length; index++) {
    const type = blocks[index]?.type;
    depths[index] = stack.length;
    if (type === "repeat-start") stack.push(index);
    else if (type === "repeat-end") {
      if (!stack.length) errors.push({ index, message: "END REPEAT has no matching REPEAT block." });
      else pairs.push([stack.pop(), index]);
    }
  }
  while (stack.length) {
    const index = stack.pop();
    errors.push({ index, message: "REPEAT block needs its matching END REPEAT." });
  }
  pairs.sort((a,b)=>a[0]-b[0]);
  errors.sort((a,b)=>a.index-b.index);
  return { depths, pairs, errors };
}
