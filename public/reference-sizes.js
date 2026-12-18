// Resize rules follow NovelAI's own frontend: V5 references cover-crop to the bucket with the closest
// aspect ratio, V4.5 references fit onto one of three black canvases, base images cover-crop to the output size.
const v5Buckets = [
  [256, 4096], [256, 4032], [256, 3968], [256, 3904], [256, 3840], [256, 3776], [256, 3712], [256, 3648],
  [256, 3584], [256, 3520], [256, 3456], [256, 3392], [256, 3328], [320, 3264], [320, 3200], [320, 3136],
  [320, 3072], [320, 3008], [320, 2944], [320, 2880], [320, 2816], [320, 2752], [384, 2688], [384, 2624],
  [384, 2560], [384, 2496], [384, 2432], [384, 2368], [448, 2304], [448, 2240], [448, 2176], [448, 2112],
  [512, 2048], [512, 1984], [512, 1920], [512, 1856], [576, 1792], [576, 1728], [576, 1664], [640, 1600],
  [640, 1536], [704, 1472], [704, 1408], [768, 1344], [768, 1280], [832, 1216], [896, 1152], [960, 1088],
  [1024, 1024], [1088, 960], [1152, 896], [1216, 832], [1280, 768], [1344, 768], [1408, 704], [1472, 704],
  [1536, 640], [1600, 640], [1664, 576], [1728, 576], [1792, 576], [1856, 512], [1920, 512], [1984, 512],
  [2048, 512], [2112, 448], [2176, 448], [2240, 448], [2304, 448], [2368, 384], [2432, 384], [2496, 384],
  [2560, 384], [2624, 384], [2688, 384], [2752, 320], [2816, 320], [2880, 320], [2944, 320], [3008, 320],
  [3072, 320], [3136, 320], [3200, 320], [3264, 320], [3328, 256], [3392, 256], [3456, 256], [3520, 256],
  [3584, 256], [3648, 256], [3712, 256], [3776, 256], [3840, 256], [3904, 256], [3968, 256], [4032, 256],
  [4096, 256]
];
const v45Canvases = [[1024, 1536], [1536, 1024], [1472, 1472]];

export function baseImagePlan(srcW, srcH, width, height) {
  const scale = Math.max(width / srcW, height / srcH);
  const dw = Math.max(Math.floor(srcW * scale + 0.5), width);
  const dh = Math.max(Math.floor(srcH * scale + 0.5), height);
  return { width, height, dx: -Math.floor((dw - width) / 2), dy: -Math.floor((dh - height) / 2), dw, dh, background: null };
}

export function referencePlan(srcW, srcH, v5) {
  if (v5) {
    const logAr = Math.log(Math.max(srcW, 1) / Math.max(srcH, 1));
    let best = v5Buckets[0];
    let bestDiff = Infinity;
    for (const bucket of v5Buckets) {
      const diff = Math.abs(logAr - Math.log(bucket[0] / bucket[1]));
      if (diff < bestDiff) {
        best = bucket;
        bestDiff = diff;
      }
    }
    return baseImagePlan(srcW, srcH, ...best);
  }
  const ratio = srcW / srcH;
  let [width, height] = v45Canvases[0];
  for (const [w, h] of v45Canvases) {
    if (Math.abs(ratio - w / h) < Math.abs(ratio - width / height)) [width, height] = [w, h];
  }
  const [dw, dh] = ratio > width / height ? [width, Math.round(width / ratio)] : [Math.round(height * ratio), height];
  return { width, height, dx: Math.round((width - dw) / 2), dy: Math.round((height - dh) / 2), dw, dh, background: 'black' };
}
