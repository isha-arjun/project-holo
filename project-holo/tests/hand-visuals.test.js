import test from "node:test";
import assert from "node:assert/strict";
import { HAND_CONNECTIONS, getHandSkeletonSegments, mapHandPointToViewport } from "../src/hand-visuals.js";

const landmarks = Array.from({length:21},(_,i)=>({x:i/20,y:1-i/20}));

test("hand skeleton includes the palm, fingers and thumb bone connections",()=>{
  assert.ok(HAND_CONNECTIONS.length>=20);
  const segments=getHandSkeletonSegments(landmarks);
  assert.equal(segments.length,HAND_CONNECTIONS.length);
  assert.deepEqual(segments[0],{from:landmarks[0],to:landmarks[1]});
});

test("invalid hand landmarks produce no skeleton segments",()=>{
  assert.deepEqual(getHandSkeletonSegments(null),[]);
  assert.deepEqual(getHandSkeletonSegments(landmarks.slice(0,10)),[]);
});

test("maps mirrored camera points into viewport pixel coordinates",()=>{
  assert.deepEqual(mapHandPointToViewport({x:.2,y:.3},800,600),{x:640,y:180});
});

test("clamps mapped cursor points to the viewport bounds",()=>{
  assert.deepEqual(mapHandPointToViewport({x:-.2,y:1.2},800,600),{x:800,y:600});
});
