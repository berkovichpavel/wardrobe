/** Another head on the same body: a haircut or beard is drawn large, brought down to size and put on the figure and on every garment. */
import { bare, COL, extent, H, SOLID, topRow, VIEWS, W, type Pixels } from "./layers.ts";

/** The part of a view around the head, and how much larger it is drawn. */
export const ZOOM = COL / 160;
const WIDE = 160, TALL = Math.floor(H / ZOOM), ABOVE = 24;

/** Where the part with the head begins on the sheet. */
export function headBox(figure: Pixels, c: number): [number, number] {
  const top = topRow(figure, c);
  let l = W, r = 0;
  for (let y = top + 10; y < top + 130; y++) { const e = extent(figure, c, y); if (e) { l = Math.min(l, e[0]); r = Math.max(r, e[1]); } }
  return [Math.round(Math.max(c * COL, Math.min((c + 1) * COL - WIDE, (l + r) / 2 - WIDE / 2))), top - ABOVE];
}

/** Colour at a point between pixels, premultiplied. */
function sample(px: Pixels, x: number, y: number, into: number[]): void {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  into.fill(0);
  for (const [dx, dy, k] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]] as const) {
    const X = x0 + dx, Y = y0 + dy;
    if (!k || X < 0 || X >= W || Y < 0 || Y >= H) continue;
    const i = (Y * W + X) * 4, a = px[i + 3]! / 255 * k;
    into[0]! += px[i]! * a; into[1]! += px[i + 1]! * a; into[2]! += px[i + 2]! * a; into[3]! += a;
  }
}

/** A sheet of the four heads, large, on flat green: what the model redraws. */
export function zoomHeads(figure: Pixels): Uint8Array {
  const out = new Uint8Array(W * H * 4), p = [0, 0, 0, 0];
  for (let c = 0; c < VIEWS; c++) {
    const [x0, y0] = headBox(figure, c);
    for (let y = 0; y < H; y++) for (let x = 0; x < COL; x++) {
      sample(figure, x0 + (x + 0.5) / ZOOM - 0.5, y0 + (y + 0.5) / ZOOM - 0.5, p);
      out.set([p[0]!, p[1]! + 255 * (1 - p[3]!), p[2]!, 255], (y * W + c * COL + x) * 4);
    }
  }
  return out;
}

/** The outline of a cut-out keeps a trace of the backdrop: give it the colour of what is a few pixels further in. */
function cleanRim(px: Pixels): void {
  const DEEP = 5, REACH = 9, n = W * H, depth = new Uint8Array(n).fill(255);
  let edge: number[] = [];
  for (let i = 0; i < n; i++) if (px[i * 4 + 3]! <= 200) { depth[i] = 0; edge.push(i); }
  for (let d = 1; d < DEEP; d++) {
    const next: number[] = [];
    for (const i of edge) for (const q of [i - 1, i + 1, i - W, i + W]) if (q >= 0 && q < n && depth[q] === 255) { depth[q] = d; next.push(q); }
    edge = next;
  }
  // Walk back out from the clean inside; thin things like a glasses frame are out of reach and stay.
  const seen = new Uint8Array(n);
  let front: number[] = [];
  for (let i = 0; i < n; i++) if (depth[i] === 255) seen[i] = 1;
  for (let i = 0; i < n; i++) if (seen[i] && (depth[i - 1] !== 255 || depth[i + 1] !== 255 || depth[i - W] !== 255 || depth[i + W] !== 255)) front.push(i);
  for (let d = 0; d < REACH; d++) {
    const next: number[] = [];
    for (const i of front) for (const q of [i - 1, i + 1, i - W, i + W]) if (q >= 0 && q < n && !seen[q] && px[q * 4 + 3]!) {
      seen[q] = 1;
      for (let j = 0; j < 3; j++) px[q * 4 + j] = px[i * 4 + j]!;
      next.push(q);
    }
    front = next;
  }
}

/** Typical colour of the lit skin of the neck. */
function neckColour(px: Pixels, c: number, top: number): number[] | null {
  const spots: number[][] = [];
  for (let y = top + 147; y < top + 163; y++) for (let x = c * COL; x < (c + 1) * COL; x++) {
    const i = (y * W + x) * 4;
    if (px[i + 3]! > 250 && bare(px, i)) spots.push([px[i]!, px[i + 1]!, px[i + 2]!]);
  }
  if (spots.length < 40) return null;
  spots.sort((a, b) => b[0]! + b[1]! + b[2]! - a[0]! - a[1]! - a[2]!);
  return spots[spots.length >> 2]!;
}

/** The redrawn large heads, cut out, back on the figure; and the large ones themselves, in the same tones, to be seen from near. */
export function placeHeads(figure: Pixels, large: Pixels): { sheet: Uint8ClampedArray; large: Uint8Array } {
  const big = new Uint8Array(large), heads = new Uint8ClampedArray(W * H * 4), p = [0, 0, 0, 0];
  cleanRim(big);
  for (let c = 0; c < VIEWS; c++) {
    const [x0, y0] = headBox(figure, c), top = topRow(figure, c);
    for (let y = 0; y < TALL; y++) for (let x = 0; x < WIDE; x++) {
      const sum = [0, 0, 0, 0];
      for (const sy of [1, 3, 5]) for (const sx of [1, 3, 5]) {
        const X = (x + sx / 6) * ZOOM - 0.5;
        sample(big, c * COL + Math.max(0, Math.min(COL - 1, X)), (y + sy / 6) * ZOOM - 0.5, p);
        for (let j = 0; j < 4; j++) sum[j]! += p[j]! / 9;
      }
      const a = sum[3]!, Y = y0 + y;
      if (a > 0 && Y >= 0 && Y < H) heads.set([sum[0]! / a, sum[1]! / a, sum[2]! / a, a * 255], (Y * W + x0 + x) * 4);
    }
    // The neck takes the skin tone of the body, the face less and less.
    const now = neckColour(heads, c, top), was = neckColour(figure, c, top);
    if (!now || !was) continue;
    const tone = (px: { [n: number]: number }, i: number, y: number) => {
      const t = Math.min(1, (y - top - 100) / 50);
      for (let j = 0; j < 3; j++) px[i + j] = Math.min(255, px[i + j]! * (1 + (Math.max(0.85, Math.min(1.15, was[j]! / now[j]!)) - 1) * t));
    };
    for (let y = top + 100; y < top + 200; y++) for (let x = c * COL; x < (c + 1) * COL; x++) tone(heads, (y * W + x) * 4, y);
    for (let y = Math.ceil((top + 100 - y0) * ZOOM); y < H; y++) for (let x = c * COL; x < (c + 1) * COL; x++) tone(big, (y * W + x) * 4, y0 + y / ZOOM);
  }
  return { sheet: withHead(figure, heads, figure), large: big };
}

/** For every column the row where the grey base clothes begin: the head and neck end there. */
function neckline(figure: Pixels, c: number, top: number): Int16Array {
  const line = new Int16Array(COL).fill(top + 163);
  for (let x = 0; x < COL; x++) for (let y = top + 142, run = 0; y < top + 260; y++) {
    const i = (y * W + c * COL + x) * 4, sum = figure[i]! + figure[i + 1]! + figure[i + 2]!;
    run = figure[i + 3]! > 200 && !bare(figure, i) && sum > 330 ? run + 1 : 0;
    if (run === 4) { line[x] = Math.min(y - 4, top + 181); break; }
  }
  return line;
}

/** The person dressed in anything, with the head of `styled`. Collars and hoods of the clothes stay in front of it. `seen` is filled with how much of the head shows, 0 to 255. */
export function withHead(body: Pixels, styled: Pixels, figure: Pixels, seen?: Uint8Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(body);
  for (let c = 0; c < VIEWS; c++) {
    const top = topRow(figure, c), COLLAR = 127, from = top + 88, to = top + 285, line = neckline(figure, c, top), rows = to - from;
    // Clothes near the neck: unlike the figure there, and of one piece with what is worn below.
    const cloth = new Uint8Array(COL * rows), kept = new Uint8Array(COL * rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < COL; x++) {
      const i = ((from + y) * W + c * COL + x) * 4;
      if (body[i + 3]! < SOLID) continue;
      const d = Math.abs(body[i]! - figure[i]!) + Math.abs(body[i + 1]! - figure[i + 1]!) + Math.abs(body[i + 2]! - figure[i + 2]!);
      // A hood or a scarf reaches up beside the jaw; in a beard or hair, which differ a little in every picture, only what is clearly not that counts.
      if (figure[i + 3]! < SOLID || d > (y < COLLAR - 88 && figure[i]! + figure[i + 1]! + figure[i + 2]! < 400 ? 110 : 40)) cloth[y * COL + x] = 1;
    }
    const thick = new Uint8Array(COL * rows);
    for (let y = 1; y < rows - 1; y++) for (let x = 1; x < COL - 1; x++) {
      let all = 1;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) all &= cloth[(y + dy) * COL + x + dx]!;
      if (all) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) thick[(y + dy) * COL + x + dx] = 1;
    }
    const stack: number[] = [];
    for (let n = (70 + COLLAR - 88) * COL; n < thick.length; n++) if (thick[n]) { kept[n] = 1; stack.push(n); }
    while (stack.length) {
      const n = stack.pop()!, x = n % COL;
      for (const q of [x ? n - 1 : -1, x < COL - 1 ? n + 1 : -1, n - COL, n + COL]) if (q >= 0 && q < thick.length && thick[q] && !kept[q]) { kept[q] = 1; stack.push(q); }
    }
    // A pale collar is like the neck in places: what is surrounded by cloth is cloth.
    const open = new Uint8Array(COL * rows), edge: number[] = [];
    for (let n = 0; n < COL; n++) if (!kept[n]) { open[n] = 1; edge.push(n); }
    for (let y = 0; y < rows; y++) for (const n of [y * COL, y * COL + COL - 1]) if (!kept[n] && !open[n]) { open[n] = 1; edge.push(n); }
    while (edge.length) {
      const n = edge.pop()!, x = n % COL;
      for (const q of [x ? n - 1 : -1, x < COL - 1 ? n + 1 : -1, n - COL, n + COL]) if (q >= 0 && q < kept.length && !kept[q] && !open[q]) { open[q] = 1; edge.push(q); }
    }
    for (let n = 0; n < kept.length; n++) if (!open[n] && body[((from + Math.floor(n / COL)) * W + c * COL + n % COL) * 4 + 3]! >= SOLID) kept[n] = 1;
    for (let y = 0; y < to; y++) for (let x = 0; x < COL; x++) {
      let k = y < from ? 1 : Math.max(0, Math.min(1, (line[x]! - y) / 5));
      if (!k) continue;
      if (y >= from) {
        let near = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const Y = y - from + dy, X = x + dx;
          if (Y >= 0 && Y < rows && X >= 0 && X < COL) near += kept[Y * COL + X]!;
        }
        k *= 1 - near / 9;
      }
      if (seen) seen[y * W + c * COL + x] = k * 255;
      const i = (y * W + c * COL + x) * 4, a = styled[i + 3]! * k, b = body[i + 3]! * (1 - k), sum = a + b;
      if (sum) for (let j = 0; j < 3; j++) out[i + j] = (styled[i + j]! * a + body[i + j]! * b) / sum;
      out[i + 3] = sum;
    }
  }
  return out;
}
