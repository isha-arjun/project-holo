import test from "node:test";
import assert from "node:assert/strict";
import { classifyHandGesture, distance2D } from "../src/hand-gestures.js";

const hand = (thumb, index, middle = [0.5, 0.4], ring = [0.6, 0.4], pinky = [0.7, 0.4]) => {
  const points = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  points[4] = { x: thumb[0], y: thumb[1] };
  points[8] = { x: index[0], y: index[1] };
  points[12] = { x: middle[0], y: middle[1] };
  points[16] = { x: ring[0], y: ring[1] };
  points[20] = { x: pinky[0], y: pinky[1] };
  return points;
};

test("detects a pinch when thumb and index fingertips are close", () => {
  assert.equal(classifyHandGesture(hand([0.50, 0.50], [0.52, 0.51])).gesture, "pinch");
});

test("does not detect a pinch when fingertips are apart", () => {
  assert.equal(classifyHandGesture(hand([0.2, 0.2], [0.8, 0.8])).gesture, "open");
});

test("returns unknown for missing or malformed landmarks", () => {
  assert.equal(classifyHandGesture(null).gesture, "unknown");
  assert.equal(classifyHandGesture([]).gesture, "unknown");
});

test("distance2D computes Euclidean distance", () => {
  assert.equal(distance2D({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
});
