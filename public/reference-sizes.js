// Resize rules follow NovelAI's own frontend: V5 references cover-crop to the bucket with the closest
// aspect ratio, V4.5 references fit onto one of three black canvases, base images cover-crop to the output size.
const v5Buckets = [];
for (let long = 4096; long >= 1024; long -= 64) {
  const short = Math.floor(1024 * 1024 / long / 64) * 64;
  v5Buckets.push([short, long], [long, short]);
}
const v45Canvases = [[1024, 1536], [1536, 1024], [1472, 1472]];

function closest(sizes, distance) {
  return sizes.reduce((best, size) => (distance(size) < distance(best) ? size : best));
}

export function baseImagePlan(srcW, srcH, width, height) {
  const scale = Math.max(width / srcW, height / srcH);
  const dw = Math.max(Math.floor(srcW * scale + 0.5), width);
  const dh = Math.max(Math.floor(srcH * scale + 0.5), height);
  return { width, height, dx: -Math.floor((dw - width) / 2), dy: -Math.floor((dh - height) / 2), dw, dh };
}

export function referencePlan(srcW, srcH, v5) {
  const ratio = srcW / srcH;
  if (v5) return baseImagePlan(srcW, srcH, ...closest(v5Buckets, ([w, h]) => Math.abs(Math.log(ratio) - Math.log(w / h))));
  const [width, height] = closest(v45Canvases, ([w, h]) => Math.abs(ratio - w / h));
  const [dw, dh] = ratio > width / height ? [width, Math.round(width / ratio)] : [Math.round(height * ratio), height];
  return { width, height, dx: Math.round((width - dw) / 2), dy: Math.round((height - dh) / 2), dw, dh, background: 'black' };
}
