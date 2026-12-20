import test from "node:test";
import assert from "node:assert/strict";
import { classifyHandGesture, distance2D, smoothHandPoint } from "../src/hand-gestures.js";

const hand = (thumb, index, wrist = [0.5, 0.8], middleMcp = [0.5, 0.4]) => {
  const points = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  points[0] = { x: wrist[0], y: wrist[1] };
  points[4] = { x: thumb[0], y: thumb[1] };
  points[8] = { x: index[0], y: index[1] };
  points[9] = { x: middleMcp[0], y: middleMcp[1] };
  return points;
};

test("detects a pinch when thumb and index fingertips are close", () => {
  assert.equal(classifyHandGesture(hand([0.50, 0.50], [0.52, 0.51])).gesture, "pinch");
});

test("does not detect a pinch when fingertips are apart", () => {
  assert.equal(classifyHandGesture(hand([0.2, 0.2], [0.8, 0.8])).gesture, "open");
});

test("pinch detection is scale independent across camera distances", () => {
  const small = hand([0.50, 0.50], [0.53, 0.50], [0.5, 0.65], [0.5, 0.50]);
  const large = hand([0.50, 0.50], [0.56, 0.50], [0.5, 1.1], [0.5, 0.5]);
  assert.equal(classifyHandGesture(small).gesture, "pinch");
  assert.equal(classifyHandGesture(large).gesture, "pinch");
});

test("pinch release uses a wider threshold to prevent gesture flicker", () => {
  const points = hand([0.50, 0.50], [0.64, 0.50], [0.5, 0.9], [0.5, 0.5]);
  assert.equal(classifyHandGesture(points, "open").gesture, "open");
  assert.equal(classifyHandGesture(points, "pinch").gesture, "pinch");
});

test("returns unknown for missing or malformed landmarks", () => {
  assert.equal(classifyHandGesture(null).gesture, "unknown");
  assert.equal(classifyHandGesture([]).gesture, "unknown");
});

test("distance2D computes Euclidean distance", () => {
  assert.equal(distance2D({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
});

test("smoothHandPoint applies an exponential moving average", () => {
  assert.deepEqual(smoothHandPoint({ x: 0, y: 0 }, { x: 1, y: 1 }, 0.25), { x: 0.25, y: 0.25 });
  assert.deepEqual(smoothHandPoint(null, { x: 0.4, y: 0.6 }), { x: 0.4, y: 0.6 });
});

function poseWithExtendedFingers() {
  const points = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  points[0] = { x: 0.5, y: 0.85 };
  points[4] = { x: 0.18, y: 0.48 };
  for (const [mcp, pip, tip, x] of [[5,6,8,0.32],[9,10,12,0.46],[13,14,16,0.60],[17,18,20,0.74]]) {
    points[mcp] = { x, y: 0.58 };
    points[pip] = { x, y: 0.43 };
    points[tip] = { x, y: 0.16 };
  }
  return points;
}

test("recognizes an open palm when at least three fingers are extended", () => {
  assert.equal(classifyHandGesture(poseWithExtendedFingers()).gesture, "open-palm");
});

test("does not mistake a closed hand for an open-palm navigation gesture", () => {
  const points = poseWithExtendedFingers();
  for (const tip of [8, 12, 16, 20]) points[tip] = { x: 0.5, y: 0.55 };
  assert.equal(classifyHandGesture(points).gesture, "open");
});

import { getHandCalibrationMetrics, createGestureCalibration } from "../src/gesture-calibration.js";

test("calibration metrics are scale independent", () => {
  const points=poseWithExtendedFingers();
  const small=points.map(p=>({x:0.5+(p.x-0.5)*0.5,y:0.5+(p.y-0.5)*0.5}));
  assert.ok(Math.abs(getHandCalibrationMetrics(points).pinchRatio-getHandCalibrationMetrics(small).pinchRatio)<1e-9);
  assert.ok(getHandCalibrationMetrics(points).extensionRatio>1);
});

test("calibration requires enough samples from both guided poses", () => {
  assert.equal(createGestureCalibration([0.1],[1.4]),null);
});

test("calibration derives bounded pinch and open-palm thresholds", () => {
  const result=createGestureCalibration(Array(20).fill(0.12),Array(20).fill(1.4));
  assert.ok(result.pinchEnterRatio>=0.12&&result.pinchEnterRatio<=0.38);
  assert.ok(result.pinchReleaseRatio>result.pinchEnterRatio);
  assert.ok(result.openPalmExtensionRatio>=1.04&&result.openPalmExtensionRatio<=1.25);
});

test("rejects calibration samples that do not represent distinct pinch and open poses", () => {
  assert.equal(createGestureCalibration(Array(20).fill(0.2), Array(20).fill(0.8)), null);
  assert.equal(createGestureCalibration(Array(20).fill(0.2), Array(20).fill(1.0)), null);
});
