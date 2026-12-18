export function distance2D(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function classifyHandGesture(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) {
    return { gesture: "unknown", pinchDistance: null };
  }
  const thumb = landmarks[4];
  const index = landmarks[8];
  if (![thumb, index].every(point =>
    point && Number.isFinite(point.x) && Number.isFinite(point.y)
  )) {
    return { gesture: "unknown", pinchDistance: null };
  }
  const pinchDistance = distance2D(thumb, index);
  return {
    gesture: pinchDistance < 0.055 ? "pinch" : "open",
    pinchDistance
  };
}
