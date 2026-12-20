export const HAND_CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4],
  [0,5],[5,6],[6,7],[7,8],
  [5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],
  [13,17],[17,18],[18,19],[19,20],
  [0,17]
];

function validLandmark(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

export function getHandSkeletonSegments(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 21 || !landmarks.every(validLandmark)) return [];
  return HAND_CONNECTIONS.map(([a,b]) => ({ from: landmarks[a], to: landmarks[b] }));
}

export function mapHandPointToViewport(point, width, height) {
  if (!validLandmark(point) || !Number.isFinite(width) || !Number.isFinite(height)) {
    return { x: 0, y: 0 };
  }
  return {
    x: Math.max(0, Math.min(width, (1 - point.x) * width)),
    y: Math.max(0, Math.min(height, point.y * height))
  };
}
