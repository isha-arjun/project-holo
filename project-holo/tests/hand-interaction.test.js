import test from "node:test";
import assert from "node:assert/strict";
import { getHandSpan, getTwoHandZoomFactor, classifyTwoHandMode } from "../src/hand-interaction.js";

const hand = (x, gesture = "open") => {
  const points = Array.from({ length: 21 }, () => ({ x, y: 0.5 }));
  points[0] = { x, y: 0.5 };
  return { landmarks: points, gesture };
};

test("measures the distance between two tracked wrists", () => {
  assert.ok(Math.abs(getHandSpan(hand(0.2).landmarks, hand(0.8).landmarks) - 0.6) < 1e-12);
});

test("returns a neutral zoom factor when the previous span is invalid", () => {
  assert.equal(getTwoHandZoomFactor(0, 0.5), 1);
  assert.equal(getTwoHandZoomFactor(0.5, 0), 1);
});

test("moving both hands apart zooms the workspace in", () => {
  assert.ok(Math.abs(getTwoHandZoomFactor(0.45, 0.5) - 0.9) < 1e-12);
});

test("moving both hands together zooms the workspace out", () => {
  assert.ok(Math.abs(getTwoHandZoomFactor(0.5, 0.45) - (0.5 / 0.45)) < 1e-12);
});

test("limits a single frame zoom change to avoid camera jumps", () => {
  assert.equal(getTwoHandZoomFactor(0.01, 1), 0.85);
  assert.equal(getTwoHandZoomFactor(1, 0.01), 1.15);
});

test("two pinched hands enter workspace zoom mode", () => {
  assert.equal(classifyTwoHandMode([hand(0.2, "pinch"), hand(0.8, "pinch")]), "workspace-zoom");
});

test("one pinched hand remains available for object manipulation", () => {
  assert.equal(classifyTwoHandMode([hand(0.2, "pinch"), hand(0.8, "open")]), "object-grab");
  assert.equal(classifyTwoHandMode([hand(0.2, "open")]), "aim");
});

test("missing or invalid hand data safely falls back to aim", () => {
  assert.equal(getHandSpan(null, hand(0.8).landmarks), null);
  assert.equal(classifyTwoHandMode([]), "aim");
});

test("an open palm enters workspace orbit mode", () => {
  assert.equal(classifyTwoHandMode([hand(0.2, "open-palm")]), "workspace-orbit");
});

test("the cursor hand controls orbit when the second hand is not pinched", () => {
  assert.equal(classifyTwoHandMode([hand(0.2, "open-palm"), hand(0.8, "pinch")]), "workspace-orbit");
});
