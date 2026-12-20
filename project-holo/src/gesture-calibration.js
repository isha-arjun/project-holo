export function getHandCalibrationMetrics(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) return null;
  const wrist = landmarks[0], thumb = landmarks[4], index = landmarks[8], middleMcp = landmarks[9];
  const valid = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  if (![wrist, thumb, index, middleMcp].every(valid)) return null;
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const handScale = Math.max(distance(wrist,middleMcp),0.0001);
  const pinchRatio = distance(thumb,index)/handScale;
  const pairs=[[6,8],[10,12],[14,16],[18,20]];
  const extensionRatios=pairs.filter(([pip,tip])=>valid(landmarks[pip])&&valid(landmarks[tip]))
    .map(([pip,tip])=>distance(wrist,landmarks[tip])/Math.max(distance(wrist,landmarks[pip]),0.0001));
  if(extensionRatios.length!==4)return null;
  return {pinchRatio,extensionRatio:extensionRatios.reduce((a,b)=>a+b,0)/4};
}
function median(values) {
  const sorted=values.filter(Number.isFinite).slice().sort((a,b)=>a-b);
  if(!sorted.length)return null;
  const mid=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}
export function createGestureCalibration(pinchSamples, openSamples) {
  if(!Array.isArray(pinchSamples)||!Array.isArray(openSamples)||pinchSamples.length<10||openSamples.length<10)return null;
  const pinch=median(pinchSamples), open=median(openSamples);
  if(pinch===null||open===null||pinch>0.5||open<1.08||pinch>=open)return null;
  const pinchEnterRatio=Math.max(0.12,Math.min(0.38,pinch*1.35));
  const pinchReleaseRatio=Math.max(pinchEnterRatio+0.04,Math.min(0.5,pinchEnterRatio*1.4));
  const openPalmExtensionRatio=Math.max(1.04,Math.min(1.25,open*0.94));
  return {pinchEnterRatio,pinchReleaseRatio,openPalmExtensionRatio,pinchMedian:pinch,openMedian:open};
}
