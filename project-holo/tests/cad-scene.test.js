import test from "node:test";
import assert from "node:assert/strict";
import {
  createCADScene, addSceneObject, selectSceneObjects, updateSceneObject,
  groupSceneObjects, ungroupSceneObjects, setSceneVisibility, setSceneMode,
  deleteSceneObjects, resolveSceneGroups, validateCADScene
} from "../src/cad-scene.js";

const solid = (id, extra={}) => ({id,name:id,mode:"solid",visible:true,profile:"rectangle",width:20,depth:10,height:5,position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},...extra});

test("creates an independent object scene with stable object identities",()=>{
  const scene=createCADScene();
  addSceneObject(scene,solid("base"));
  addSceneObject(scene,solid("pillar",{position:{x:5,y:0,z:5}}));
  assert.deepEqual(scene.objects.map(o=>o.id),["base","pillar"]);
  assert.equal(scene.objects[0].id,"base");
});
test("selection targets individual objects without changing geometry",()=>{
  const scene=createCADScene([solid("a"),solid("b")]);
  selectSceneObjects(scene,["b"]);
  assert.deepEqual(scene.selection,["b"]);
  assert.equal(scene.objects[1].position.x,0);
});
test("updates object transforms independently",()=>{
  const scene=createCADScene([solid("a"),solid("b")]);
  updateSceneObject(scene,"b",{position:{x:4,y:2,z:1},rotation:{z:90}});
  assert.deepEqual(scene.objects[1].position,{x:4,y:2,z:1});
  assert.equal(scene.objects[0].position.x,0);
});
test("groups selected objects and resolves solid and hole boolean roles",()=>{
  const scene=createCADScene([
    solid("base"),
    solid("boss",{groupId:"g1"}),
    solid("hole",{mode:"hole",groupId:"g1"})
  ]);
  selectSceneObjects(scene,["base","boss","hole"]);
  groupSceneObjects(scene,scene.selection,"g1");
  const groups=resolveSceneGroups(scene);
  assert.deepEqual(groups[0].solids.map(o=>o.id),["base","boss"]);
  assert.deepEqual(groups[0].holes.map(o=>o.id),["hole"]);
});
test("ungrouping preserves objects and clears their group ids",()=>{
  const scene=createCADScene([solid("a",{groupId:"g1"}),solid("b",{groupId:"g1"})]);
  ungroupSceneObjects(scene,"g1");
  assert.equal(scene.objects.every(o=>o.groupId===null),true);
});
test("visibility and solid/hole mode are object-specific",()=>{
  const scene=createCADScene([solid("a"),solid("b")]);
  setSceneVisibility(scene,["b"],false);
  setSceneMode(scene,["a"],"hole");
  assert.equal(scene.objects[0].mode,"hole");
  assert.equal(scene.objects[1].visible,false);
});
test("deleting an object also clears selection and empty groups",()=>{
  const scene=createCADScene([solid("a",{groupId:"g1"}),solid("b",{groupId:"g1"})]);
  selectSceneObjects(scene,["a","b"]);
  deleteSceneObjects(scene,["a"]);
  assert.deepEqual(scene.selection,["b"]);
  assert.equal(scene.objects[0].id,"b");
  assert.equal(scene.objects[0].groupId,null);
});
test("rejects duplicate ids, invalid modes and non-positive dimensions",()=>{
  assert.throws(()=>createCADScene([solid("a"),solid("a")]),/unique/);
  assert.throws(()=>createCADScene([solid("a",{mode:"ghost"})]),/mode/);
  assert.throws(()=>createCADScene([solid("a",{width:0})]),/dimensions/);
});
