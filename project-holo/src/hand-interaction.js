import { distance2D } from "./hand-gestures.js";

function validLandmark(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

export function getHandSpan(first, second) {
  if (!Array.isArray(first) || !Array.isArray(second) || !validLandmark(first[0]) || !validLandmark(second[0])) return null;
  return distance2D(first[0], second[0]);
}

export function getTwoHandZoomFactor(previousSpan, currentSpan) {
  if (!Number.isFinite(previousSpan) || !Number.isFinite(currentSpan) || previousSpan <= 0 || currentSpan <= 0) return 1;
  return Math.max(0.85, Math.min(1.15, previousSpan / currentSpan));
}

export function classifyTwoHandMode(hands) {
  if (!Array.isArray(hands) || hands.length < 1) return "aim";
  if (hands.length >= 2 && hands[0]?.gesture === "pinch" && hands[1]?.gesture === "pinch") return "workspace-zoom";
  if (hands[0]?.gesture === "pinch") return "object-grab";
  if (hands[0]?.gesture === "open-palm") return "workspace-orbit";
  return "aim";
}
