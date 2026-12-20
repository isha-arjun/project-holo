import test from "node:test";
import assert from "node:assert/strict";
import {
  createObject,
  updateTransform,
  getObjectDimensions,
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

test("calculates visible CAD dimensions from primitive type and scale", () => {
  const cube = createObject("Cube", "box", 1);
  assert.deepEqual(getObjectDimensions(cube), [1, 1, 1]);
  cube.transform.scale = [2, 0.5, 3];
  assert.deepEqual(getObjectDimensions(cube), [2, 0.5, 3]);
  const torus = createObject("Torus", "torus", 2);
  assert.deepEqual(getObjectDimensions(torus), [1.46, 1.46, 0.36]);
});

test("rejects dimension requests for unknown primitive types", () => {
  assert.throws(() => getObjectDimensions({ type: "unknown", transform: { scale: [1, 1, 1] } }), /Cannot calculate dimensions/);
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

test("rejects scenes with missing or invalid material colour", () => {
  const missing = createObject("Box", "box", 1);
  delete missing.material;
  assert.throws(() => deserializeScene(serializeScene([missing])), /valid scene/);
  const invalid = createObject("Box", "box", 1);
  invalid.material.color = "cyan-ish";
  assert.throws(() => deserializeScene(serializeScene([invalid])), /valid scene/);
});

test("rejects duplicate object IDs", () => {
  const a = createObject("Box", "box", 1);
  const b = { ...createObject("Sphere", "sphere", 2), id: a.id };
  assert.throws(() => deserializeScene(serializeScene([a, b])), /valid scene/);
});

test("rejects zero and negative imported scale values", () => {
  for (const scale of [[1, 0, 1], [1, -1, 1]]) {
    const object = createObject("Box", "box", 1);
    object.transform.scale = scale;
    assert.throws(() => deserializeScene(serializeScene([object])), /valid scene/);
  }
});

test("rejects blank IDs and names", () => {
  const blankId = { ...createObject("Box", "box", 1), id: "  " };
  const blankName = { ...createObject("Box", "box", 1), name: "" };
  assert.throws(() => deserializeScene(serializeScene([blankId])), /valid scene/);
  assert.throws(() => deserializeScene(serializeScene([blankName])), /valid scene/);
});
