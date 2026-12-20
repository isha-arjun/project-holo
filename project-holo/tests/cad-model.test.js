import test from "node:test";
import assert from "node:assert/strict";
import {createFeature,validateFeature,validateFeatureHistory,serializeCADDocument,deserializeCADDocument} from "../src/cad-model.js";
const base=()=>createFeature("extrude",{profile:"rectangle",width:60,depth:40,height:8});
test("validates a dimensioned base extrusion",()=>assert.equal(validateFeature(base()),true));
test("validates additive and subtractive sketch features",()=>{
  assert.equal(validateFeature(createFeature("boss",{profile:"circle",diameter:12,height:20,x:4,y:0,z:8})),true);
  assert.equal(validateFeature(createFeature("cut",{profile:"circle",diameter:5,height:20,x:0,y:0,z:-1})),true);
});
test("rejects invalid dimensions and non-finite placement",()=>{
  assert.throws(()=>validateFeature({...base(),width:-1}),/positive numbers/);
  assert.throws(()=>validateFeature({...base(),x:Infinity}),/finite coordinates/);
});
test("requires base extrusion first",()=>{
  const pocket=createFeature("cut",{profile:"circle",diameter:5,height:12});
  assert.throws(()=>validateFeatureHistory([pocket]),/first feature/);
  assert.equal(validateFeatureHistory([base(),pocket]),true);
});
test("round-trips CAD feature history",()=>{
  const history=[base(),createFeature("cut",{profile:"circle",diameter:6,height:12,z:-1})];
  assert.deepEqual(deserializeCADDocument(serializeCADDocument(history)),history);
});
test("rejects unsupported document formats",()=>assert.throws(()=>deserializeCADDocument('{"format":"other"}'),/not a supported/));
