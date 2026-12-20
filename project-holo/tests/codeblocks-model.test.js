import test from "node:test";
import assert from "node:assert/strict";
import { compileCodeblocks, inspectCodeblockStructure } from "../src/codeblocks-model.js";

test("compiles visual blocks into a base extrusion and pocket", () => {
  const result = compileCodeblocks([
    {type:"base",profile:"rectangle",width:60,depth:40,height:8},
    {type:"pocket",profile:"circle",diameter:8,height:12,x:0,y:0,z:-1}
  ]);
  assert.equal(result[0].type,"extrude");
  assert.equal(result[1].type,"cut");
  assert.equal(result[1].diameter,8);
});
test("requires a base block before feature operations", () => {
  assert.throws(() => compileCodeblocks([{type:"pocket",profile:"circle",diameter:8,height:12}]), /first feature/);
});
test("rejects non-numeric block parameters", () => {
  assert.throws(() => compileCodeblocks([{type:"base",width:"wide",depth:20,height:10}]), /must be a number/);
});
test("compiles finishing blocks into CAD edge features", () => {
  const result = compileCodeblocks([{type:"base",width:40,depth:30,height:10},{type:"fillet",radius:1.5}]);
  assert.equal(result[1].type,"fillet");
  assert.equal(result[1].radius,1.5);
});
test("expands repeat blocks and exposes the loop index as a variable", () => {
  const result = compileCodeblocks([
    {type:"base",width:60,depth:40,height:8},
    {type:"repeat-start",count:3,indexVar:"i"},
    {type:"boss",profile:"circle",diameter:8,height:5,x:"$i * 10",y:0,z:8},
    {type:"repeat-end"}
  ]);
  assert.deepEqual(result.slice(1).map(f=>f.x),[10,20,30]);
});
test("supports named variables in dimensions", () => {
  const result = compileCodeblocks([
    {type:"setvar",name:"edge",value:2.5},
    {type:"base",width:40,depth:30,height:10},
    {type:"fillet",radius:"$edge"}
  ]);
  assert.equal(result[1].radius,2.5);
});
test("supports nested loops and limits loop expansion", () => {
  const result = compileCodeblocks([
    {type:"base",width:60,depth:40,height:8},
    {type:"repeat-start",count:2,indexVar:"i"},
    {type:"repeat-start",count:2,indexVar:"j"},
    {type:"boss",profile:"circle",diameter:4,height:3,x:"$i * 10",y:"$j * 10",z:8},
    {type:"repeat-end"},{type:"repeat-end"}
  ]);
  assert.equal(result.length,5);
  assert.throws(()=>compileCodeblocks([{type:"base",width:20,depth:20,height:5},{type:"repeat-start",count:5,indexVar:"i"},{type:"repeat-start",count:50,indexVar:"j"},{type:"boss",profile:"circle",diameter:2,height:2,z:5},{type:"repeat-end"},{type:"repeat-end"}]),/too many generated features/);
});
test("rejects unmatched repeat blocks and invalid variable names", () => {
  assert.throws(()=>compileCodeblocks([{type:"base",width:20,depth:20,height:5},{type:"repeat-start",count:2}]),/missing REPEAT END/);
  assert.throws(()=>compileCodeblocks([{type:"setvar",name:"bad name",value:2},{type:"base",width:20,depth:20,height:5}]),/valid variable name/);
});

test("supports expressions that combine a loop index and a named variable", () => {
  const result = compileCodeblocks([
    {type:"setvar",name:"spacing",value:14},
    {type:"base",width:60,depth:40,height:8},
    {type:"repeat-start",count:2,indexVar:"i"},
    {type:"boss",profile:"circle",diameter:5,height:2,x:"$i * $spacing",z:8},
    {type:"repeat-end"}
  ]);
  assert.deepEqual(result.slice(1).map(feature=>feature.x),[14,28]);
});

test("reports nesting depth and matching loop boundaries for visual block indentation", () => {
  const { depths, pairs, errors } = inspectCodeblockStructure([
    {type:"base"},
    {type:"repeat-start"},
    {type:"boss"},
    {type:"repeat-start"},
    {type:"pocket"},
    {type:"repeat-end"},
    {type:"repeat-end"}
  ]);
  assert.deepEqual(depths,[0,0,1,1,2,2,1]);
  assert.deepEqual(pairs,[[1,6],[3,5]]);
  assert.deepEqual(errors,[]);
});

test("reports unmatched loop boundaries without crashing the visual editor", () => {
  const { errors } = inspectCodeblockStructure([
    {type:"repeat-end"},
    {type:"repeat-start"},
    {type:"boss"}
  ]);
  assert.deepEqual(errors.map(error=>error.index),[0,1]);
});

test("supports the complete Tinkercad-style Modify command set", () => {
  const result = compileCodeblocks([
    {type:"base",profile:"rectangle",width:20,depth:10,height:5},
    {type:"move",x:5,y:2,z:1},
    {type:"move-to",x:10,y:8,z:3},
    {type:"rotate",axis:"z",angle:90},
    {type:"scale",factor:2},
    {type:"scale-xyz",x:2,y:1.5,z:3},
    {type:"set-size",width:80,depth:30,height:30},
    {type:"set-color-rgb",r:100,g:20,b:0},
    {type:"set-color-hsb",h:180,s:50,b:75},
    {type:"set-color",color:"#ff8800"},
    {type:"new-solid",profile:"circle",diameter:8,height:10,x:30},
    {type:"select-all"},
    {type:"create-group"}
  ]);
  assert.equal(result[0].x,10);
  assert.equal(result[0].y,8);
  assert.equal(result[0].z,3);
  assert.equal(result[0].rotationZ,90);
  assert.equal(result[0].width,80);
  assert.equal(result[0].depth,30);
  assert.equal(result[0].height,30);
  assert.equal(result[0].scaleX,4);
  assert.equal(result[0].scaleY,3);
  assert.equal(result[0].scaleZ,6);
  assert.equal(result[0].color,"#ff8800");
});
test("copy creates a separate independent object", () => {
  const result = compileCodeblocks([
    {type:"base",profile:"circle",diameter:10,height:5},
    {type:"move",x:12,y:0,z:0},
    {type:"copy"},
  ]);
  assert.equal(result.length,2);
  assert.equal(result[1].type,"extrude");
  assert.equal(result[1].x,22);
  assert.equal(result[1].diameter,10);
});
test("position and size reporters return object measurements", () => {
  const result = compileCodeblocks([
    {type:"base",width:20,depth:10,height:5},
    {type:"move-to",x:7,y:8,z:9},
    {type:"setvar",name:"left",value:"$position_x_min"},
    {type:"setvar",name:"widthValue",value:"$size_x"}
  ]);
  assert.equal(result[0].x,7);
  assert.equal(result[0].y,8);
  assert.equal(result[0].z,9);
  assert.equal(result.reporters.position_x_min, -3);
  assert.equal(result.reporters.size_x,20);
});

test("compiles independent solids and hole tools into a grouped scene",()=>{
  const result=compileCodeblocks([
    {type:"base",width:40,depth:30,height:10},
    {type:"new-solid",profile:"circle",diameter:8,height:12,x:20},
    {type:"new-hole",profile:"circle",diameter:4,height:20,x:20,z:-2},
    {type:"select-all"},
    {type:"group"}
  ]);
  assert.equal(result.scene.objects.length,3);
  assert.equal(result.scene.objects[2].mode,"hole");
  assert.equal(new Set(result.scene.objects.map(o=>o.groupId)).size,1);
});
test("selects, hides, shows, changes mode and deletes independent objects",()=>{
  const result=compileCodeblocks([
    {type:"base",width:40,depth:30,height:10},
    {type:"new-solid",profile:"circle",diameter:8,height:12,x:20},
    {type:"select-object",objectId:"object-2"},
    {type:"hide"},
    {type:"show"},
    {type:"set-mode",mode:"hole"},
    {type:"delete-object"}
  ]);
  assert.equal(result.scene.objects.length,1);
  assert.equal(result.scene.objects[0].id,"object-1");
});
test("groups and ungroups only the selected objects",()=>{
  const result=compileCodeblocks([
    {type:"base",width:40,depth:30,height:10},
    {type:"new-solid",profile:"circle",diameter:8,height:12,x:20},
    {type:"select-all"},
    {type:"group"},
    {type:"ungroup"}
  ]);
  assert.equal(result.scene.objects.every(o=>o.groupId===null),true);
});

test("copy duplicates the entire selected object feature history",()=>{
  const result=compileCodeblocks([
    {type:"base",width:40,depth:30,height:10},
    {type:"boss",profile:"circle",diameter:8,height:5,x:5,z:10},
    {type:"copy",offsetX:50}
  ]);
  assert.equal(result.scene.objects.length,2);
  assert.equal(result.scene.objects[0].features.length,2);
  assert.equal(result.scene.objects[1].features.length,2);
  assert.equal(result.scene.objects[1].features[0].type,"extrude");
  assert.equal(result.scene.objects[1].features[1].type,"boss");
  assert.equal(result.scene.objects[1].features[0].x,50);
  assert.equal(result.scene.objects[1].features[1].x,55);
  assert.equal(new Set(result.scene.objects[1].features.map(feature=>feature.id)).size,2);
});


test("MOVE TO preserves the relative placement of features inside the selected object",()=>{
  const result=compileCodeblocks([
    {type:"base",width:20,depth:10,height:5},
    {type:"boss",profile:"circle",diameter:4,height:3,x:10,z:5},
    {type:"move-to",x:30,y:8,z:2}
  ]);
  assert.equal(result[0].x,30);
  assert.equal(result[1].x,40);
  assert.equal(result[1].y,8);
  assert.equal(result[1].z,7);
});

test("ROTATE moves feature origins around the object's base anchor",()=>{
  const result=compileCodeblocks([
    {type:"base",width:20,depth:10,height:5},
    {type:"boss",profile:"circle",diameter:4,height:3,x:10,z:5},
    {type:"rotate",axis:"z",angle:90}
  ]);
  assert.ok(Math.abs(result[1].x)<1e-9);
  assert.ok(Math.abs(result[1].y-10)<1e-9);
  assert.equal(result[1].rotationZ,90);
});

test("SCALE transforms feature spacing as well as dimensions",()=>{
  const result=compileCodeblocks([
    {type:"base",width:20,depth:10,height:5},
    {type:"boss",profile:"circle",diameter:4,height:3,x:10,z:5},
    {type:"scale",factor:2}
  ]);
  assert.equal(result[0].width,40);
  assert.equal(result[1].diameter,8);
  assert.equal(result[1].x,20);
  assert.equal(result[1].z,10);
});

test("SET SIZE scales the complete object proportionally and keeps feature relationships",()=>{
  const result=compileCodeblocks([
    {type:"base",width:20,depth:10,height:5},
    {type:"boss",profile:"circle",diameter:4,height:3,x:10,z:5},
    {type:"set-size",width:40,depth:20,height:10}
  ]);
  assert.equal(result[0].width,40);
  assert.equal(result[1].diameter,8);
  assert.equal(result[1].x,20);
  assert.equal(result[1].z,10);
});

test("reporter blocks assign their measured value to a named variable",()=>{
  const result=compileCodeblocks([
    {type:"base",width:20,depth:10,height:5},
    {type:"move-to",x:7,y:8,z:9},
    {type:"position-reporter",name:"left",axis:"x",edge:"min"},
    {type:"size-reporter",name:"partWidth",axis:"x"},
    {type:"setvar",name:"savedLeft",value:"$left"},
    {type:"setvar",name:"savedWidth",value:"$partWidth"}
  ]);
  assert.equal(result.reporters.left,-3);
  assert.equal(result.reporters.partWidth,20);
  assert.equal(result.reporters.savedLeft,-3);
  assert.equal(result.reporters.savedWidth,20);
});

test("SELECT ALL updates the CAD scene selection for later scene operations",()=>{
  const result=compileCodeblocks([
    {type:"base",width:20,depth:10,height:5},
    {type:"new-solid",profile:"circle",diameter:8,height:5,x:30},
    {type:"select-all"}
  ]);
  assert.deepEqual(result.scene.selection,["object-1","object-2"]);
});


test("COPY duplicates every selected object as a separate selected copy",()=>{
  const result=compileCodeblocks([
    {type:"base",width:20,depth:10,height:5},
    {type:"new-solid",profile:"circle",diameter:6,height:4,x:30},
    {type:"select-all"},
    {type:"copy",offsetX:50}
  ]);
  assert.equal(result.scene.objects.length,4);
  assert.deepEqual(result.scene.selection,["object-3","object-4"]);
  assert.equal(result.scene.objects[2].position.x,50);
  assert.equal(result.scene.objects[3].position.x,80);
  assert.equal(result.scene.objects[2].groupId,result.scene.objects[3].groupId);
});


test("MOVE applies the same offset to every selected object without changing their spacing",()=>{
  const result=compileCodeblocks([
    {type:"base",width:20,depth:10,height:5},
    {type:"new-solid",profile:"circle",diameter:6,height:4,x:30},
    {type:"select-all"},
    {type:"move",x:5,y:-2,z:1}
  ]);
  assert.deepEqual(result.scene.objects.map(object=>object.position),[
    {x:5,y:-2,z:1},
    {x:35,y:-2,z:1}
  ]);
});

test("RGB and HSB color blocks convert their values into object colors",()=>{
  const rgb=compileCodeblocks([
    {type:"base",width:20,depth:10,height:5},
    {type:"set-color-rgb",r:255,g:128,b:0}
  ]);
  assert.equal(rgb.scene.objects[0].color,"#ff8000");
  const hsb=compileCodeblocks([
    {type:"base",width:20,depth:10,height:5},
    {type:"set-color-hsb",h:120,s:100,b:50}
  ]);
  assert.equal(hsb.scene.objects[0].color,"#008000");
});
