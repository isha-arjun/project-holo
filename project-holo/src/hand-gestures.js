export function distance2D(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function validPoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

export function classifyHandGesture(landmarks, previousGesture = "open", calibration = null) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) {
    return { gesture: "unknown", pinchDistance: null, pinchRatio: null };
  }
  const wrist = landmarks[0];
  const thumb = landmarks[4];
  const index = landmarks[8];
  const middleMcp = landmarks[9];
  if (![wrist, thumb, index, middleMcp].every(validPoint)) {
    return { gesture: "unknown", pinchDistance: null, pinchRatio: null };
  }

  const pinchDistance = distance2D(thumb, index);
  const handScale = Math.max(distance2D(wrist, middleMcp), 0.0001);
  const pinchRatio = pinchDistance / handScale;
  // Separate engage/release thresholds add hysteresis and prevent jitter.
  const enterThreshold = calibration?.pinchEnterRatio ?? 0.30;\n  const releaseThreshold = calibration?.pinchReleaseRatio ?? 0.42;\n  const threshold = previousGesture === "pinch" ? releaseThreshold : enterThreshold;
  if (pinchRatio < threshold) {
    return { gesture: "pinch", pinchDistance, pinchRatio, handScale };
  }

  // A palm is open when at least three fingertips extend clearly beyond
  // their PIP joints relative to the wrist, independent of image scale.
  const fingerPairs = [[6, 8], [10, 12], [14, 16], [18, 20]];
  const extendedFingers = fingerPairs.filter(([pip, tip]) =>
    validPoint(landmarks[pip]) && validPoint(landmarks[tip]) &&
    distance2D(wrist, landmarks[tip]) > distance2D(wrist, landmarks[pip]) * (calibration?.openPalmExtensionRatio ?? 1.12)
  ).length;
  return {
    gesture: extendedFingers >= 3 ? "open-palm" : "open",
    pinchDistance,
    pinchRatio,
    handScale,
    extendedFingers
  };
}

export function smoothHandPoint(previous, next, alpha = 0.38) {
  if (!validPoint(next)) return previous ? { x: previous.x, y: previous.y } : null;
  if (!validPoint(previous)) return { x: next.x, y: next.y };
  const weight = Math.max(0.05, Math.min(1, Number.isFinite(alpha) ? alpha : 0.38));
  return {
    x: previous.x + (next.x - previous.x) * weight,
    y: previous.y + (next.y - previous.y) * weight
  };
}
