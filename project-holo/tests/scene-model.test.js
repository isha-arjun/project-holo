import test from "node:test";
import assert from "node:assert/strict";
import {
  createObject,
  updateTransform,
  removeObject,
  serializeScene,
  deserializeScene
} from "../src/scene-model.js";

test("creates objects with unique IDs and default transforms", () => {
  const a = createObject("Box", "box", 1);
  const b = createObject("Sphere", "sphere", 2);
  assert.notEqual(a.id, b.id);
  assert.deepEqual(a.transform.position, [0, 0, 0]);
  assert.deepEqual(a.transform.rotation, [0, 0, 0]);
  assert.deepEqual(a.transform.scale, [1, 1, 1]);
});

test("updates only the requested transform property", () => {
  const object = createObject("Box", "box", 1);
  const updated = updateTransform(object, "position", [2, 3, 4]);
  assert.deepEqual(updated.transform.position, [2, 3, 4]);
  assert.deepEqual(updated.transform.scale, [1, 1, 1]);
});

test("rejects invalid transform values", () => {
  const object = createObject("Box", "box", 1);
  assert.throws(() => updateTransform(object, "scale", [1, 0, 1]), /greater than zero/);
  assert.throws(() => updateTransform(object, "position", [1, 2]), /three numbers/);
});

test("removes an object without mutating the original scene", () => {
  const scene = [createObject("Box", "box", 1), createObject("Sphere", "sphere", 2)];
  const next = removeObject(scene, scene[0].id);
  assert.equal(next.length, 1);
  assert.equal(scene.length, 2);
});

test("round-trips a scene through JSON", () => {
  const scene = [createObject("Box", "box", 1)];
  const restored = deserializeScene(serializeScene(scene));
  assert.deepEqual(restored, scene);
});

test("rejects malformed scene data", () => {
  assert.throws(() => deserializeScene('{"objects":"not-an-array"}'), /valid scene/);
});
