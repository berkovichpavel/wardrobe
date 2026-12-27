/** The figure seen from near: a head is some ninety pixels wide on the sheet, so it is enlarged with care, and drawn anew where the large picture of it was kept. */
import { headBox, ZOOM } from "./heads.ts";
import { COL, H, W, type Pixels } from "./layers.ts";

/** How much larger than the sheet, and how many rows of it: the rest is out of sight. */
export const NEAR = 3, ROWS = 666;
const w = COL * NEAR, h = ROWS * NEAR;

/** Four neighbours and their weights (Catmull-Rom) for every point along one side. */
function weights(size: number, most: number) {
  return Array.from({ length: size }, (_, n) => {
    const at = (n + 0.5) / NEAR - 0.5, first = Math.floor(at), t = at - first;
    const k = [(-t + 2 * t * t - t ** 3) / 2, (2 - 5 * t * t + 3 * t ** 3) / 2, (t + 4 * t * t - 3 * t ** 3) / 2, (t ** 3 - t * t) / 2];
    return k.map((v, j) => [Math.max(0, Math.min(most - 1, first - 1 + j)), v] as const);
  });
}

/** One view of the sheet, enlarged and sharpened. Colours are premultiplied on the way, so that no dark rim appears. */
export function enlarge(px: Pixels, view: number): Uint8ClampedArray {
  const across = weights(w, COL), down = weights(h, ROWS), rows = new Float32Array(w * ROWS * 4), big = new Float32Array(w * h * 4);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    for (const [X, k] of across[x]!) {
      const i = (y * W + view * COL + X) * 4, a = px[i + 3]! / 255 * k;
      rows[o]! += px[i]! * a; rows[o + 1]! += px[i + 1]! * a; rows[o + 2]! += px[i + 2]! * a; rows[o + 3]! += a;
    }
  }
  for (let y = 0; y < h; y++) for (const [Y, k] of down[y]!) for (let x = 0, o = y * w * 4, i = Y * w * 4; x < w * 4; x++) big[o + x]! += rows[i + x]! * k;
  // Sharpening: what a point differs in from those one pixel of the sheet away is made stronger.
  const out = new Uint8ClampedArray(w * h * 4), FORCE = 0.8, LIGHT = [0.3, 0.59, 0.11];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4, a = Math.max(0, Math.min(1, big[o + 3]!));
    if (!a) continue;
    const l = o - Math.min(x, NEAR) * 4, r = o + Math.min(w - 1 - x, NEAR) * 4, u = o - Math.min(y, NEAR) * w * 4, d = o + Math.min(h - 1 - y, NEAR) * w * 4;
    const inside = big[l + 3]! > 0.98 && big[r + 3]! > 0.98 && big[u + 3]! > 0.98 && big[d + 3]! > 0.98;
    // The same step for all three colours: sharpened apart, they leave coloured specks in the hair.
    let more = 0;
    if (inside) for (let j = 0; j < 3; j++) more += FORCE * LIGHT[j]! * (big[o + j]! / a - (big[l + j]! + big[r + j]! + big[u + j]! + big[d + j]!) / 4);
    for (let j = 0; j < 3; j++) out[o + j] = big[o + j]! / a + more;
    out[o + 3] = a * 255;
  }
  return out;
}

/** Puts the large picture of the head over an enlarged view. "seen" tells how much of the head shows at each point of the sheet: collars and hoods stay in front. */
export function overlayHead(near: Uint8ClampedArray, large: Pixels, figure: Pixels, seen: Uint8Array, view: number): void {
  const [x0, y0] = headBox(figure, view), step = ZOOM / NEAR;
  const left = Math.max(0, (x0 - view * COL) * NEAR), top = Math.max(0, y0 * NEAR);
  const pick = (from: Pixels | Uint8Array, wide: number, tall: number, x: number, y: number, x1: number, x2: number, channels: number, into: number[]) => {
    const fx0 = Math.floor(x), fy0 = Math.floor(y);
    into.fill(0);
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const X = Math.max(x1, Math.min(x2 - 1, fx0 + dx)), Y = Math.max(0, Math.min(tall - 1, fy0 + dy)), k = (dx ? x - fx0 : 1 - x + fx0) * (dy ? y - fy0 : 1 - y + fy0), i = (Y * wide + X) * channels;
      const a = channels === 4 ? from[i + 3]! / 255 * k : k;
      for (let j = 0; j < Math.min(3, channels); j++) into[j]! += from[i + j]! * a;
      into[3]! += a;
    }
  };
  const head = [0, 0, 0, 0], show = [0, 0, 0, 0];
  for (let y = top; y < h; y++) {
    const Y = (y + 0.5 - y0 * NEAR) * step - 0.5;
    if (Y >= H) break;
    for (let x = left; x < w; x++) {
      const X = (x + 0.5 - (x0 - view * COL) * NEAR) * step - 0.5;
      if (X >= COL) break;
      pick(seen, W, H, view * COL + (x + 0.5) / NEAR - 0.5, (y + 0.5) / NEAR - 0.5, view * COL, (view + 1) * COL, 1, show);
      if (show[0]! < 1) continue;
      pick(large, W, H, view * COL + X, Y, view * COL, (view + 1) * COL, 4, head);
      // The large head takes the place of the small one, its outline too.
      const o = (y * w + x) * 4, k = show[0]! / 255, a = head[3]! * k, b = near[o + 3]! / 255 * (1 - k), sum = a + b;
      for (let j = 0; j < 3; j++) near[o + j] = sum ? (head[j]! * k + near[o + j]! * b) / sum : 0;
      near[o + 3] = sum * 255;
    }
  }
}
