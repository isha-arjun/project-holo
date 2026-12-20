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
  if (feature.profile === "circle" && (axis === "width" || axis === "depth")) {
    feature.diameter = value;
  } else feature[axis] = value;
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
      } else if (block.type === "select-object") {
        const query=String(block.objectId||block.name||"").trim();
        const object=scene.objects.find(item=>item.id===query||item.name===query);
        if(!object)throw new Error("Block "+(index+1)+": object not found: "+query);
        activeObjectId=object.id;selectedObjectIds=[object.id];
        selected=features.map((feature,j)=>feature.objectId===object.id?j:-1).filter(j=>j>=0);lastCreated=selected.at(-1)??lastCreated;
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
        if (lastCreated < 0) throw new Error("Block " + (index + 1) + ": add a shape before copying it.");
        const original = features[lastCreated], source=scene.objects.find(object=>object.id===original.objectId);
        if(!source)throw new Error("Block "+(index+1)+": selected object no longer exists.");
        const objectId="object-"+(++objectCount),dx=n("offsetX",10),dy=n("offsetY",0),dz=n("offsetZ",0);
        const sourceFeatures=features.filter(feature=>feature.objectId===source.id);
        const duplicates=sourceFeatures.map((feature,copyIndex)=>{
          const clone={...feature,id:"codeblock-"+(features.length+copyIndex+1),objectId,name:(feature.name||source.name)+" Copy"};
          if(Number.isFinite(feature.x))clone.x=feature.x+dx;
          if(Number.isFinite(feature.y))clone.y=feature.y+dy;
          if(Number.isFinite(feature.z))clone.z=feature.z+dz;
          return clone;
        });
        const base=duplicates.find(feature=>feature.type==="extrude")||duplicates[0];
        addSceneObject(scene,{...source,id:objectId,name:source.name+" Copy",groupId:null,features:duplicates,
          position:{x:base.x||0,y:base.y||0,z:base.z||0}});
        const firstIndex=features.length;features.push(...duplicates);lastCreated=features.length-1;
        selected=duplicates.map((feature,j)=>firstIndex+j);selectedObjectIds=[objectId];activeObjectId=objectId;
        updateReporters(base,variables);
      } else if (block.type === "move" || block.type === "move-to") {
        const ids = targets();
        if (!ids.length) throw new Error("Block " + (index + 1) + ": add a shape before modifying it.");
        ids.forEach(j => {
          const f = features[j];
          for (const axis of AXES) f[axis] = block.type === "move-to" ? n(axis, f[axis] || 0) : (f[axis] || 0) + n(axis, 0);
          updateReporters(f, variables);
        });
      } else if (block.type === "rotate") {
        const ids = targets();
        if (!ids.length) throw new Error("Block " + (index + 1) + ": add a shape before rotating it.");
        const axis = String(block.axis || "z").toLowerCase();
        if (!AXES.includes(axis)) throw new Error("Block " + (index + 1) + ": rotation axis must be X, Y or Z.");
        ids.forEach(j => { const key = "rotation" + axis.toUpperCase(); features[j][key] = (features[j][key] || 0) + n("angle", 90); });
      } else if (block.type === "scale" || block.type === "scale-xyz") {
        const ids = targets();
        if (!ids.length) throw new Error("Block " + (index + 1) + ": add a shape before scaling it.");
        ids.forEach(j => {
          const f = features[j], factors = block.type === "scale" ? [n("factor", 1), n("factor", 1), n("factor", 1)] : [n("x", 1), n("y", 1), n("z", 1)];
          if (factors.some(v => v <= 0)) throw new Error("Block " + (index + 1) + ": scale factors must be greater than zero.");
          f.scaleX = (f.scaleX || 1) * factors[0]; f.scaleY = (f.scaleY || 1) * factors[1]; f.scaleZ = (f.scaleZ || 1) * factors[2];
          if (f.profile === "circle") f.diameter *= (factors[0] + factors[1]) / 2;
          else { f.width *= factors[0]; f.depth *= factors[1]; }
          f.height *= factors[2]; updateReporters(f, variables);
        });
      } else if (block.type === "set-size") {
        const ids = targets();
        if (!ids.length) throw new Error("Block " + (index + 1) + ": add a shape before setting its size.");
        ids.forEach(j => {
          const f = features[j];
          if (f.profile === "circle") f.diameter = n("diameter", f.diameter);
          else { f.width = n("width", f.width); f.depth = n("depth", f.depth); }
          f.height = n("height", f.height); updateReporters(f, variables);
        });
      } else if (block.type === "set-color") {
        const ids = targets(); if (!ids.length) throw new Error("Add a shape before setting its color.");
        ids.forEach(j => { features[j].color = String(block.color || "#35e0c1"); });
      } else if (block.type === "set-color-rgb") {
        const ids = targets(); if (!ids.length) throw new Error("Add a shape before setting its color.");
        const rgb = ["r","g","b"].map(k => Math.max(0, Math.min(255, n(k, 100))) / 255);
        const hex = "#" + rgb.map(v => Math.round(v * 255).toString(16).padStart(2,"0")).join("");
        ids.forEach(j => { features[j].color = hex; });
      } else if (block.type === "set-color-hsb") {
        const ids = targets(); if (!ids.length) throw new Error("Add a shape before setting its color.");
        const h = ((n("h", 180) % 360) + 360) % 360, s = Math.max(0,Math.min(100,n("s",100)))/100, v = Math.max(0,Math.min(100,n("b",100)))/100;
        const c=v*s, x=c*(1-Math.abs((h/60)%2-1)), m=v-c, parts=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
        const hex="#"+parts.map(q=>Math.round((q+m)*255).toString(16).padStart(2,"0")).join("");
        ids.forEach(j => { features[j].color = hex; });
      } else if (block.type === "position-reporter" || block.type === "size-reporter") {
        const f = features[lastCreated];
        if (!f) throw new Error("Add a shape before using a reporter block.");
        updateReporters(f, variables);
        const axis = String(block.axis || "x").toLowerCase();
        const edge = String(block.edge || "min").toLowerCase();
        const key = block.type === "size-reporter" ? "size_" + axis : "position_" + axis + (edge === "max" ? "_max" : "_min");
        variables[key] = variables[key];
      }
      if (features.length > MAX_FEATURES) throw new Error("Program creates too many generated features (limit " + MAX_FEATURES + ").");
    }
  }
  execute(0, blocks.length);
  scene.objects.forEach(object=>{
    object.features=features.filter(feature=>feature.objectId===object.id).map(feature=>({...feature}));
    const base=object.features.find(feature=>feature.type==="extrude")||object.features[0];
    if(base){object.position={x:base.x||0,y:base.y||0,z:base.z||0};object.rotation={x:base.rotationX||0,y:base.rotationY||0,z:base.rotationZ||0};object.scale={x:base.scaleX||1,y:base.scaleY||1,z:base.scaleZ||1};object.color=base.color||object.color;}
  });
  const result = features;
  result.reporters = Object.fromEntries(Object.entries(variables).filter(([k]) => k.startsWith("position_") || k.startsWith("size_")));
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
