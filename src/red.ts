import type { Area } from "./model";
// Find connected red strokes on a downsampled grid, leaving interpretation to the student.
export function detectRed(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
): Area[] {
  const size = Math.max(2, Math.ceil(Math.max(w, h) / 420)),
    cols = Math.ceil(w / size),
    rows = Math.ceil(h / size);
  const hit = new Uint8Array(cols * rows);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4,
        r = rgba[k],
        g = rgba[k + 1],
        b = rgba[k + 2];
      if (
        r > 150 &&
        g < 140 &&
        b < 140 &&
        r > g * 1.65 &&
        r > b * 1.65 &&
        rgba[k + 3] > 100
      )
        hit[Math.floor(y / size) * cols + Math.floor(x / size)] = 1;
    }
  const result: Area[] = [];
  for (let i = 0; i < hit.length && result.length < 40; i++) {
    if (!hit[i]) continue;
    hit[i] = 0;
    let left = cols,
      right = 0,
      top = rows,
      bottom = 0;
    const stack = [i];
    for (let j = 0; j < stack.length; j++) {
      const x = stack[j] % cols,
        y = Math.floor(stack[j] / cols);
      left = Math.min(x, left);
      right = Math.max(x, right);
      top = Math.min(y, top);
      bottom = Math.max(y, bottom);
      for (let a = Math.max(x - 1, 0); a <= Math.min(cols - 1, x + 1); a++)
        for (let b = Math.max(y - 1, 0); b <= Math.min(rows - 1, y + 1); b++) {
          const k = b * cols + a;
          if (hit[k]) {
            stack.push(k);
            hit[k] = 0;
          }
        }
    }
    const width = right - left + 1,
      height = bottom - top + 1;
    if (
      stack.length < 10 ||
      width < 4 ||
      height < 4 ||
      width * height > cols * rows * 0.8 ||
      stack.length > width * height * 0.88
    )
      continue;
    result.push({
      x: left / cols,
      y: top / rows,
      w: width / cols,
      h: height / rows,
      style: "框选",
    });
  }
  return result;
}
