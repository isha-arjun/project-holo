import opencascade from "replicad-opencascadejs";
import opencascadeWasm from "replicad-opencascadejs/wasm?url";
import { expose } from "comlink";
import { setOC,drawRectangle,drawCircle,makeCylinder } from "replicad";
import { validateFeatureHistory } from "./cad-model.js";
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
async function exportSTEP(features){return (await buildShape(features)).blobSTEP();}
async function exportSTL(features){return (await buildShape(features)).blobSTL({tolerance:0.08,angularTolerance:15});}
expose({meshCAD,exportSTEP,exportSTL});
