import opencascade from "replicad-opencascadejs";
import opencascadeWasm from "replicad-opencascadejs/wasm?url";
import { expose } from "comlink";
import { setOC,drawRectangle,drawCircle,makeCylinder } from "replicad";
import { validateFeatureHistory } from "./cad-model.js";\nimport { validateCADScene, resolveSceneGroups } from "./cad-scene.js";
let kernelReady;
function initKernel(){
  if(!kernelReady)kernelReady=opencascade({locateFile:()=>opencascadeWasm}).then(OC=>{setOC(OC);return true;});
  return kernelReady;
}
function applyPlacement(shape,f){
  if(f.rotationX)shape=shape.rotate(f.rotationX,[0,0,0],[1,0,0]);
  if(f.rotationY)shape=shape.rotate(f.rotationY,[0,0,0],[0,1,0]);
  if(f.rotationZ)shape=shape.rotate(f.rotationZ,[0,0,0],[0,0,1]);
  return shape.translate([f.x||0,f.y||0,f.z||0]);
}
function profileSolid(f){
  const sketch=f.profile==="circle"?drawCircle(f.diameter/2).sketchOnPlane("XY"):drawRectangle(f.width,f.depth).sketchOnPlane("XY");
  return applyPlacement(sketch.extrude(f.height),f);
}
async function buildShape(features){
  await initKernel();validateFeatureHistory(features);let shape=null;
  for(const f of features){
    if(f.type==="extrude")shape=profileSolid(f);
    else if(f.type==="boss")shape=shape.fuse(profileSolid(f));
    else if(f.type==="cut"){
      const tool=f.profile==="circle"?makeCylinder(f.diameter/2,f.height):drawRectangle(f.width,f.depth).sketchOnPlane("XY").extrude(f.height);
      shape=shape.cut(applyPlacement(tool,f));
    }else if(f.type==="fillet")shape=shape.fillet(f.radius);
    else if(f.type==="chamfer")shape=shape.chamfer(f.radius);
  }
  return shape;
}
async function meshCAD(features){
  const shape=await buildShape(features);
  return {faces:shape.mesh({tolerance:0.08,angularTolerance:20}),edges:shape.meshEdges({keepMesh:true}),color:[...features].reverse().find(f=>f.color)?.color||"#8adce8",bounds:{width:shape.boundingBox.width,height:shape.boundingBox.height,depth:shape.boundingBox.depth}};
}

async function buildSceneShapes(scene){
  validateCADScene(scene);
  const groups=resolveSceneGroups(scene),items=[];
  for(const group of groups){
    let shape=null,mode="solid",color="#8adce8";
    for(const object of group.solids){
      const part=await buildShape(object.features);
      shape=shape?shape.fuse(part):part;
      color=object.color||color;
    }
    if(shape){
      for(const hole of group.holes)shape=shape.cut(await buildShape(hole.features));
    }else if(group.holes.length){
      shape=await buildShape(group.holes[0].features);
      mode="hole";color=group.holes[0].color||"#ffb45e";
    }
    if(shape)items.push({id:group.id||group.objects[0].id,name:group.objects.map(o=>o.name).join(" + "),objectIds:group.objects.map(o=>o.id),mode,color,faces:shape.mesh({tolerance:0.08,angularTolerance:20}),edges:shape.meshEdges({keepMesh:true}),bounds:{width:shape.boundingBox.width,height:shape.boundingBox.height,depth:shape.boundingBox.depth}});
  }
  return items;
}
async function meshScene(scene){
  await initKernel();
  const items=await buildSceneShapes(scene);
  return {items};
}
async function exportSceneSTEP(scene){
  await initKernel();
  const items=await buildSceneShapes(scene);
  if(!items.length)throw new Error("The scene has no visible geometry to export.");
  const shapes=[];
  for(const group of resolveSceneGroups(scene)){
    let shape=null;
    for(const object of group.solids){const part=await buildShape(object.features);shape=shape?shape.fuse(part):part;}
    if(shape)for(const hole of group.holes)shape=shape.cut(await buildShape(hole.features));
    else if(group.holes.length)shape=await buildShape(group.holes[0].features);
    if(shape)shapes.push(shape);
  }
  const combined=shapes.slice(1).reduce((acc,shape)=>acc.fuse(shape),shapes[0]);
  return combined.blobSTEP();
}
async function exportSceneSTL(scene){
  await initKernel();
  const items=await buildSceneShapes(scene);
  if(!items.length)throw new Error("The scene has no visible geometry to export.");
  const shapes=[];
  for(const group of resolveSceneGroups(scene)){
    let shape=null;
    for(const object of group.solids){const part=await buildShape(object.features);shape=shape?shape.fuse(part):part;}
    if(shape)for(const hole of group.holes)shape=shape.cut(await buildShape(hole.features));
    else if(group.holes.length)shape=await buildShape(group.holes[0].features);
    if(shape)shapes.push(shape);
  }
  const combined=shapes.slice(1).reduce((acc,shape)=>acc.fuse(shape),shapes[0]);
  return combined.blobSTL({tolerance:0.08,angularTolerance:15});
}
\nasync function exportSTEP(features){return (await buildShape(features)).blobSTEP();}
async function exportSTL(features){return (await buildShape(features)).blobSTL({tolerance:0.08,angularTolerance:15});}
expose({meshCAD,meshScene,exportSTEP,exportSTL,exportSceneSTEP,exportSceneSTL});
