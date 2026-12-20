import test from "node:test";
import assert from "node:assert/strict";
import { compileCodeblocks } from "../src/codeblocks-model.js";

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
