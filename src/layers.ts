/** Pixel work on the four-view sheets. Pure functions on RGBA, used by the server and the page. */
import type { Category, Tuck } from "./types.ts";
import { tr } from "./i18n.ts";

export const W = 1536, H = 1024, VIEWS = 4, COL = W / VIEWS;
/** A full turn is three sheets of four frames, 30 degrees apart. */
export const SPIN_FRAMES = 12;
export type Pixels = Uint8Array | Uint8ClampedArray;
export type Key = "green" | "magenta";
export const SOLID = 128;

/** How far a colour leans towards the backdrop. */
const spill = (key: Key, r: number, g: number, b: number) => key === "green" ? g - Math.max(r, b) : Math.min(r, b) - g;

/** Backdrop to use for a garment photo: green clothes need a magenta one. */
export function pickKey(photo: Pixels): Key {
  let green = 0;
  for (let i = 0; i < photo.length; i += 4) {
    const s = spill("green", photo[i]!, photo[i + 1]!, photo[i + 2]!);
    if (s > 6 && s > photo[i + 1]! * 0.1) green++; // relative, so that dark green counts too
  }
  return green / (photo.length / 4) > 0.03 ? "magenta" : "green";
}

/** Flat backdrop -> transparency, in place. */
export function cutOut(px: Pixels, key: Key): void {
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i]!, g = px[i + 1]!, b = px[i + 2]!;
    const s = spill(key, r, g, b);
    if (s <= 8) continue;
    let a = 1 - s / 235;
    if (a < 0.12) { px[i] = px[i + 1] = px[i + 2] = px[i + 3] = 0; continue; }
    a = Math.min(1, a * 1.08);
    // Take the backdrop's share out of the edge colour.
    const k = key === "green" ? [0, 255, 0] : [255, 0, 255];
    const un = (c: number, j: number) => Math.max(0, Math.min(255, (c - (1 - a) * k[j]!) / a));
    let [R, G, B] = [un(r, 0), un(g, 1), un(b, 2)];
    if (key === "green") G = Math.min(G, Math.max(R, B));
    else { const over = Math.max(0, Math.min(R, B) - G); R -= over; B -= over; }
    // Pull the outline in a little: the outermost pixels keep a tint of the backdrop.
    px[i] = R; px[i + 1] = G; px[i + 2] = B; px[i + 3] = Math.round(Math.max(0, Math.min(1, (a - 0.3) / 0.6)) * 255);
  }
}

/** Now and then the backdrop comes out black instead of the asked colour. Clear it from the borders inwards, in place; true if it was. */
export function cutBlack(px: Pixels): boolean {
  const light = (i: number) => Math.max(px[i]!, px[i + 1]!, px[i + 2]!), black = (n: number) => px[n * 4 + 3]! > 0 && light(n * 4) < 12;
  const corners = [0, W - 1, (H - 1) * W, H * W - 1];
  if (!corners.every(black)) return false;
  const gone = new Uint8Array(W * H), stack = corners.slice();
  for (const n of corners) gone[n] = 1;
  while (stack.length) {
    const n = stack.pop()!, x = n % W;
    for (const q of [x ? n - 1 : -1, x < W - 1 ? n + 1 : -1, n - W, n + W]) if (q >= 0 && q < gone.length && !gone[q] && black(q)) { gone[q] = 1; stack.push(q); }
  }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const n = y * W + x, i = n * 4;
    if (gone[n] || !(gone[n - 1] || gone[n + 1] || gone[n - W] || gone[n + W])) continue;
    // The outline is mixed with black: as much as it is darker than what lies next to it.
    let inside = light(i);
    for (const q of [n - 1, n + 1, n - W, n + W]) if (!gone[q]) inside = Math.max(inside, light(q * 4));
    px[i + 3] = 255 * Math.max(0, Math.min(1, light(i) / Math.max(1, inside) * 1.3 - 0.3));
  }
  for (let n = 0; n < gone.length; n++) if (gone[n]) px.fill(0, n * 4, n * 4 + 4);
  return true;
}

const solid = (px: Pixels, x: number, y: number) => px[(y * W + x) * 4 + 3]! >= SOLID;

/** First and last opaque pixel of a row within [from, to). */
function span(px: Pixels, from: number, to: number, y: number): [number, number] | null {
  let l = from, r = to - 1;
  while (l <= r && !solid(px, l, y)) l++;
  while (r >= l && !solid(px, r, y)) r--;
  return l > r ? null : [l, r];
}
export const extent = (px: Pixels, col: number, y: number) => span(px, col * COL, (col + 1) * COL, y);

/** Where one view ends and the next begins: the emptiest stretch around each expected border. */
function borders(px: Pixels): number[] {
  const count = new Uint16Array(W);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (solid(px, x, y)) count[x]!++;
  const cuts = [0];
  for (let c = 1; c < VIEWS; c++) {
    const from = c * COL - 120, to = c * COL + 120;
    const min = Math.min(...count.subarray(from, to));
    let best = [from, from];
    for (let x = from; x < to; x++) {
      if (count[x] !== min) continue;
      let end = x;
      while (end < to && count[end] === min) end++;
      if (end - x > best[1]! - best[0]!) best = [x, end];
      x = end;
    }
    cuts.push((best[0]! + best[1]!) >> 1);
  }
  return [...cuts, W];
}

/**
 * A picture on a hanger with the garment as long as it is on the figure, next to the others: the model draws a cropped sweater as long
 * as any other. Only the cloth is stretched or shortened, the hanger stays. Measured from the shoulders, trousers from the clips, to the hem.
 * The hem is where it is on the person: `worn` knows that better than the picture of the garment alone. A top squeezed into its column gets its width back.
 */
export function toLength(layer: Pixels, piece: { px: Pixels; w: number; h: number }, bottom: boolean, worn?: Pixels): { px: Uint8Array; w: number; h: number } {
  const PER = 1.44, BROAD = 0.86, CLIPS = 154, { px, w, h } = piece; // the usual size of these pictures
  const measure = (px: Pixels, stride: number, w: number, h: number, from: number): [number, number] => {
    const filled = (x: number, y: number) => px[(y * stride + x) * 4 + 3]! > 100;
    const rows = Array.from({ length: h }, (_, y) => { let n = 0; for (let x = 0; x < w; x++) if (filled(x, y)) n++; return n; });
    const most = Math.max(...rows), start = from || rows.findIndex((n) => n > most * 0.5);
    let l = w, r = 0, end = h - 1;
    for (let y = start; y < h; y++) for (let x = 0; x < w; x++) if (filled(x, y)) { l = Math.min(l, x); r = Math.max(r, x); }
    // The hem in the middle of the body, not a sleeve that hangs lower. Trousers have a gap there, so look at a leg.
    const mid = Math.round(l + (r - l) * (bottom ? 0.28 : 0.5));
    while (end > start && !filled(mid, end)) end--;
    return [start, end - start];
  };
  let [top, real] = measure(layer, W, COL, H, 0);
  if (worn && !bottom) for (let y = H - 1; y > top + 50; y--) if (worn[(y * W + COL / 2) * 4 + 3]! > 100) { real = y - top; break; }
  const [start, drawn] = measure(px, w, w, h, bottom ? CLIPS : 0);
  const k = drawn > 50 && real > 50 ? Math.max(0.65, Math.min(1.35, real * PER / drawn)) : 1;
  // The change sets in gradually below the shoulders, so that the collar keeps its shape.
  const source: number[] = [], SOFT = 60;
  for (let at = 0; at < h - 1;) { source.push(at); at += 1 / (1 + (k - 1) * Math.max(0, Math.min(1, (at - start) / SOFT))); }
  const out = new Uint8Array(source.length * w * 4);
  source.forEach((at, y) => {
    const a = Math.floor(at), t = at - a;
    for (let x = 0; x < w; x++) {
      const i = (a * w + x) * 4, n = i + w * 4, p = px[i + 3]! * (1 - t), q = px[n + 3]! * t, o = (y * w + x) * 4;
      if (p + q) for (let j = 0; j < 3; j++) out[o + j] = (px[i + j]! * p + px[n + j]! * q) / (p + q);
      out[o + 3] = p + q;
    }
  });
  const tall = source.length, wide = bottom ? 1 : Math.max(1, Math.min(1.35, real * PER * BROAD / w));
  if (wide < 1.02) return { px: out, w, h: tall };
  // Wider from the shoulders down; the hanger and the collar on it keep their shape.
  const across = Math.ceil(w * wide), full = new Uint8Array(across * tall * 4);
  for (let y = 0; y < tall; y++) {
    const t = Math.max(0, Math.min(1, (y - start + 70) / 90)), k = 1 + (wide - 1) * t * t * (3 - 2 * t);
    for (let x = 0; x < across; x++) {
      const at = (x + 0.5 - across / 2) / k + w / 2 - 0.5, a = Math.floor(at), f = at - a, o = (y * across + x) * 4;
      const i = (y * w + a) * 4, p = a >= 0 && a < w ? out[i + 3]! * (1 - f) : 0, q = a >= -1 && a < w - 1 ? out[i + 7]! * f : 0;
      if (p + q) for (let j = 0; j < 3; j++) full[o + j] = ((p && out[i + j]! * p) + (q && out[i + 4 + j]! * q)) / (p + q);
      full[o + 3] = p + q;
    }
  }
  return { px: full, w: across, h: tall };
}

/**
 * Things on one sheet do not keep to their columns: a sleeve reaches into the next one. Every separate thing is moved
 * whole into a wide column of its own, by where its middle is; crumbs are dropped.
 */
function homeAgain(px: Pixels): Uint8Array {
  const part = new Int32Array(W * H), out = new Uint8Array(W * 2 * H * 4), stack: number[] = [];
  let cuts: number[] | null = null;
  for (let n = 0, id = 0; n < part.length; n++) if (!part[n] && px[n * 4 + 3]! >= 40) {
    const own = [n];
    part[n] = ++id;
    stack.push(n);
    let sum = 0;
    while (stack.length) {
      const p = stack.pop()!, x = p % W;
      sum += x;
      for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < part.length && !part[q] && px[q * 4 + 3]! >= 40) { part[q] = id; own.push(q); stack.push(q); }
    }
    if (own.length < 400) continue;
    let l = W, r = 0;
    for (const p of own) { l = Math.min(l, p % W); r = Math.max(r, p % W); }
    // Neighbours that touch are one thing here: those are parted at the thinnest place between the columns.
    if (r - l > COL * 1.25) cuts ??= borders(px);
    const middle = Math.floor(sum / own.length / COL);
    for (const p of own) {
      const c = r - l > COL * 1.25 ? Math.max(0, cuts!.findIndex((_, k) => p % W < (cuts![k + 1] ?? W))) : middle, shift = c * COL * 2 + COL / 2 - c * COL;
      const x = p % W + shift;
      if (x >= c * COL * 2 && x < (c + 1) * COL * 2) out.set(px.subarray(p * 4, p * 4 + 4), (Math.floor(p / W) * W * 2 + x) * 4);
    }
  }
  return out;
}

/** Cut a sheet of separate things, one per column, into pictures of their own. An empty column gives null. */
export function pieces(px: Pixels): ({ px: Uint8Array; w: number; h: number } | null)[] {
  px = homeAgain(px);
  const cuts = Array.from({ length: VIEWS + 1 }, (_, c) => c * COL * 2);
  const W = COL * VIEWS * 2;
  const span = (px: Pixels, from: number, to: number, y: number): [number, number] | null => {
    let l = from, r = to - 1;
    while (l <= r && px[(y * W + l) * 4 + 3]! < SOLID) l++;
    while (r >= l && px[(y * W + r) * 4 + 3]! < SOLID) r--;
    return l > r ? null : [l, r];
  };
  return Array.from({ length: VIEWS }, (_, c) => {
    let l = W, r = -1, t = H, b = -1;
    for (let y = 0; y < H; y++) {
      const e = span(px, cuts[c]!, cuts[c + 1]!, y);
      if (e) { l = Math.min(l, e[0]); r = Math.max(r, e[1]); t = Math.min(t, y); b = y; }
    }
    const w = r - l + 1, h = b - t + 1;
    if (r < 0 || w * h < 5000) return null;
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) out.set(px.subarray(((t + y) * W + l) * 4, ((t + y) * W + l + w) * 4), y * w * 4);
    return { px: out, w, h };
  });
}

/** A thin steel hook gets lost on a light page and a light rail: make it darker and denser. In place. */
export function darkenHook(px: Uint8Array, w: number, h: number): void {
  for (let y = 0; y < h * 0.3; y++) {
    let l = w, r = -1;
    for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3]! >= SOLID) { l = Math.min(l, x); r = x; }
    if (r - l > w * 0.2) return; // the wood begins
    for (let i = y * w * 4; i < (y + 1) * w * 4; i += 4) {
      if (px[i]! - px[i + 2]! > 30) continue; // wood, not steel
      for (let j = 0; j < 3; j++) px[i + j] = px[i + j]! * 0.5;
      px[i + 3] = Math.min(255, px[i + 3]! * 1.7);
    }
  }
}

/** Rebuild the sheet with each view moved sideways by the given amount and kept inside its own column. */
function moveViews(px: Pixels, cuts: number[], shifts: number[]): void {
  const src = px.slice();
  px.fill(0);
  for (let c = 0; c < VIEWS; c++) for (let y = 0; y < H; y++) for (let x = cuts[c]!; x < cuts[c + 1]!; x++) {
    const to = x + shifts[c]!;
    if (to < c * COL || to >= (c + 1) * COL) continue;
    const i = (y * W + x) * 4;
    if (src[i + 3]) px.set(src.subarray(i, i + 4), (y * W + to) * 4);
  }
}

/** Put every view of a freshly generated figure in the middle of its column. */
export function centre(body: Pixels): void {
  const cuts = borders(body);
  const shifts = Array.from({ length: VIEWS }, (_, c) => {
    let l = W, r = 0;
    for (let y = 0; y < H; y++) for (let x = cuts[c]!; x < cuts[c + 1]!; x++) if (solid(body, x, y)) { l = Math.min(l, x); r = Math.max(r, x); }
    return l > r ? 0 : Math.round(c * COL + (COL - 1) / 2 - (l + r) / 2);
  });
  moveViews(body, cuts, shifts);
}

/** Slide each view of a garment sideways so that it is centred on the body, as the generator drifts by a few pixels. */
export function align(layer: Pixels, body: Pixels): number[] {
  const cuts = borders(layer);
  const shifts = Array.from({ length: VIEWS }, (_, c) => {
    const diffs: number[] = [];
    for (let y = 0; y < H; y++) {
      const g = span(layer, cuts[c]!, cuts[c + 1]!, y), b = extent(body, c, y);
      if (g && b && g[1] - g[0] > 12) diffs.push((b[0] + b[1] - g[0] - g[1]) / 2);
    }
    diffs.sort((p, q) => p - q);
    const mid = Math.round(diffs[diffs.length >> 1] ?? 0);
    return Math.abs(mid) <= 40 ? mid : 0; // a larger offset is the garment's own shape, not drift
  });
  moveViews(layer, cuts, shifts);
  return shifts;
}

/**
 * Three generated sheets -> one strip of SPIN_FRAMES frames that turn around one axis:
 * every frame gets the same head line, foot line and centre of mass.
 */
export function spinStrip(sheets: Pixels[]): Uint8Array {
  const frames = sheets.flatMap((px) => {
    const cuts = borders(px);
    return Array.from({ length: VIEWS }, (_, v) => {
      let top = H, bottom = 0, sum = 0, n = 0;
      for (let y = 0; y < H; y++) for (let x = cuts[v]!; x < cuts[v + 1]!; x++) {
        if (solid(px, x, y)) { top = Math.min(top, y); bottom = y; sum += x; n++; }
      }
      if (!n) throw new Error(tr("Один из ракурсов получился пустым"));
      return { px, from: cuts[v]!, to: cuts[v + 1]!, top, bottom, axis: sum / n };
    });
  });
  const median = (v: number[]) => v.toSorted((a, b) => a - b)[v.length >> 1]!;
  const top = median(frames.map((f) => f.top)), bottom = median(frames.map((f) => f.bottom));
  const width = COL * frames.length, out = new Uint8Array(width * H * 4);
  frames.forEach((f, n) => {
    const k = (f.bottom - f.top) / (bottom - top);
    for (let y = 0; y < H; y++) for (let x = 0; x < COL; x++) {
      const sx = f.axis + (x - COL / 2) * k, sy = f.top + (y - top) * k;
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
      if (x0 < f.from || x0 + 1 >= f.to || y0 < 0 || y0 + 1 >= H) continue;
      let r = 0, g = 0, b = 0, a = 0;
      for (const [dx, dy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]] as const) {
        const i = ((y0 + dy) * W + x0 + dx) * 4, wa = w * f.px[i + 3]!;
        r += f.px[i]! * wa; g += f.px[i + 1]! * wa; b += f.px[i + 2]! * wa; a += wa;
      }
      if (a) out.set([r / a, g / a, b / a, a], (y * width + n * COL + x) * 4);
    }
  });
  return out;
}

/** First row of a view that has anything in it. */
export function topRow(px: Pixels, c: number): number {
  let y = 0;
  while (y < H && !extent(px, c, y)) y++;
  return y;
}

/** Last row of a garment's torso. Read off the back view: there it is neither open nor hidden by a sleeve. */
function hemRow(px: Pixels): number {
  const mid = (VIEWS - 0.5) * COL;
  let y = H - 1;
  while (y > 0 && !span(px, mid - 25, mid + 25, y)) y--;
  return y;
}

function paint(dst: Pixels, src: Pixels): void {
  for (let i = 0; i < dst.length; i += 4) {
    const a = src[i + 3]! / 255;
    if (!a) continue;
    const b = (dst[i + 3]! / 255) * (1 - a), out = a + b;
    for (let j = 0; j < 3; j++) dst[i + j] = (src[i + j]! * a + dst[i + j]! * b) / out;
    dst[i + 3] = out * 255;
  }
}

/**
 * Is this still the figure itself (skin, hair) and not clothes? Judged against the figure at the same spot,
 * never by colour alone: beige trousers and a camel coat have the colour of skin.
 */
const same = (px: Pixels, figure: Pixels, i: number, limit = 90) => figure[i + 3]! >= SOLID
  && Math.abs(px[i]! - figure[i]!) + Math.abs(px[i + 1]! - figure[i + 1]!) + Math.abs(px[i + 2]! - figure[i + 2]!) < limit;

/**
 * Take the backdrop's tint off the outline: an edge pixel that leans towards the backdrop
 * is brought to how the most similar material a few pixels further in leans.
 */
export function defringe(px: Pixels, key: Key): void {
  const src = px.slice(), REACH = 4, FAR = 15;
  const lean = (i: number) => (src[i + 1]! - (src[i]! + src[i + 2]!) / 2) * (key === "green" ? 1 : -1);
  const around = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, y]) => (y! * W + x!) * 4);
  for (let y = FAR; y < H - FAR; y++) for (let x = FAR; x < W - FAR; x++) {
    const i = (y * W + x) * 4;
    if (!src[i + 3] || spill(key, src[i]!, src[i + 1]!, src[i + 2]!) < -60) continue;
    let edge = false;
    for (const step of around) for (let n = 1; n <= REACH && !edge; n++) if (src[i + step * n + 3]! < SOLID) edge = true;
    if (!edge) continue;
    // The nearest clean material in any direction; thin things like fingers have it along their length.
    let ref = Infinity, alike = 130;
    for (const n of [6, 10, 14]) {
      for (const step of around) {
        const r = i + step * n;
        const near = Math.abs(src[r]! - src[i]!) + Math.abs(src[r + 2]! - src[i + 2]!);
        if (src[r + 3]! > 250 && near < alike) { alike = near; ref = lean(r); }
      }
      if (ref < Infinity) break;
    }
    if (ref === Infinity) continue;
    const extra = lean(i) - ref;
    if (Math.abs(extra) <= 2) continue;
    const less = (v: number) => Math.max(0, Math.min(255, v - extra));
    if (key === "green") px[i + 1] = less(src[i + 1]!);
    else { px[i] = less(src[i]!); px[i + 2] = less(src[i + 2]!); }
  }
}

/**
 * Bring a garment back to the colour of its photo: a coloured backdrop tints what is drawn on it.
 * Starts from the layer's average colour and walks to the nearest cluster of colour in the photo.
 */
export function matchColour(layer: Pixels, photo: Pixels, garment: (i: number) => boolean = () => true): void {
  const mean = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < layer.length; i += 16) if (layer[i + 3]! > 250 && garment(i)) { for (let j = 0; j < 3; j++) mean[j]! += layer[i + j]!; n++; }
  if (!n) return;
  for (let j = 0; j < 3; j++) mean[j]! /= n;
  const far = (px: Pixels, i: number, m: number[]) => Math.hypot(px[i]! - m[0]!, px[i + 1]! - m[1]!, px[i + 2]! - m[2]!);
  let same = 0;
  for (let i = 0; i < layer.length; i += 16) if (layer[i + 3]! > 250 && garment(i) && far(layer, i, mean) < 75) same++;
  if (same / n < 0.75) return; // several colours: one correction would spoil some of them
  let m = mean, near = 0;
  for (let step = 0; step < 10; step++) {
    const sum = [0, 0, 0];
    near = 0;
    for (let i = 0; i < photo.length; i += 4) if (far(photo, i, m) < 45) { for (let j = 0; j < 3; j++) sum[j]! += photo[i + j]!; near++; }
    if (near < photo.length / 4 * 0.03) return;
    m = sum.map((v) => v / near);
  }
  const lum = (v: number[]) => v[0]! * 0.3 + v[1]! * 0.59 + v[2]! * 0.11, k = lum(mean) / lum(m);
  const gain = m.map((v, j) => Math.max(0.8, Math.min(1.25, (v * k) / Math.max(1, mean[j]!))));
  for (let i = 0; i < layer.length; i += 4) if (layer[i + 3] && garment(i)) for (let j = 0; j < 3; j++) layer[i + j] = Math.min(255, layer[i + j]! * gain[j]!);
}

const SLIVER = 22, CUFF = 30;

/** Does the opening of a coat begin within a few pixels of here? Its very edge is a blend and does not count. */
const open = (coat: Pixels, x: number, y: number, step: number) => [1, 2, 3, 4, 5, 6].some((n) => lining(coat, (y * W + x + n * step) * 4) > 60);

/**
 * Down to the given row, remove thin strips of the body that peek out beside a garment, outside or between arm and torso.
 * Wider pieces (a forearm) stay, and so does a wrist, where the sleeve ends just below. So do the legs seen through an open coat:
 * below the crotch each of them is a thin strip beside its edge.
 */
function trim(body: Pixels, over: Pixels, until: number, coat?: Pixels): void {
  for (let c = 0; c < VIEWS; c++) {
    const from = c * COL, to = from + COL;
    for (let y = topRow(over, c) + 5; y < Math.min(until, H - CUFF); y++) for (let x = from; x < to; x++) {
      if (!solid(over, x, y)) continue;
      for (const step of [-1, 1]) {
        const start = x + step;
        if (start < from || start >= to || solid(over, start, y)) continue;
        if (coat && open(coat, x, y, step)) continue;
        if (!span(over, Math.max(from, x - 14), Math.min(to, x + 15), y + CUFF)) continue;
        let end = start;
        while (end >= from && end < to && !solid(over, end, y) && body[(y * W + end) * 4 + 3]! > 0 && Math.abs(end - start) <= SLIVER) end += step;
        if (Math.abs(end - start) > SLIVER || (end >= from && end < to && solid(over, end, y))) continue;
        for (let i = start; i !== end; i += step) body[(y * W + i) * 4 + 3] = 0;
      }
    }
  }
}

/** Soft shadow mask of a layer: its outline, blurred and moved down. Kept at a quarter of the size, as it is smooth anyway. */
const Q = 4, QW = W / Q, QH = H / Q;
const shadows = new WeakMap<Pixels, Float32Array>();
function shadowOf(px: Pixels): Float32Array {
  const ready = shadows.get(px);
  if (ready) return ready;
  const DROP = 2, R = 2, SPAN = 2 * R + 1;
  let a = new Float32Array(QW * QH), b = new Float32Array(QW * QH);
  for (let y = DROP; y < QH; y++) for (let x = 0; x < QW; x++) {
    const i = (((y - DROP) * Q + 1) * W + x * Q + 1) * 4, below = i + 2 * W * 4;
    a[y * QW + x] = (px[i + 3]! + px[i + 11]! + px[below + 3]! + px[below + 11]!) / 1020;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < QH; y++) for (let x = R; x < QW - R; x++) {
      const i = y * QW + x;
      b[i] = (a[i - 2]! + a[i - 1]! + a[i]! + a[i + 1]! + a[i + 2]!) / SPAN;
    }
    for (let y = R; y < QH - R; y++) for (let x = 0; x < QW; x++) {
      const i = y * QW + x;
      a[i] = (b[i - 2 * QW]! + b[i - QW]! + b[i]! + b[i + QW]! + b[i + 2 * QW]!) / SPAN;
    }
  }
  shadows.set(px, a);
  return a;
}

/** Lay a garment over what is already there, with its shadow (or that of a part of it). */
function wear(out: Pixels, px: Pixels, strength = 0.5, caster = px): void {
  const s = shadowOf(caster);
  for (let y = 0; y < H - Q; y++) {
    const gy = Math.max(0, (y - 1.5) / Q), y0 = Math.floor(gy), fy = gy - y0;
    for (let x = 0; x < W - Q; x++) {
      const gx = Math.max(0, (x - 1.5) / Q), x0 = Math.floor(gx), n = y0 * QW + x0;
      const p = s[n]!, q = s[n + 1]!, r = s[n + QW]!, t = s[n + QW + 1]!;
      if (p + q + r + t === 0) continue;
      const i = (y * W + x) * 4;
      if (!out[i + 3]) continue;
      const fx = gx - x0, k = 1 - ((p * (1 - fx) + q * fx) * (1 - fy) + (r * (1 - fx) + t * fx) * fy) * strength;
      out[i] = out[i]! * k; out[i + 1] = out[i + 1]! * k; out[i + 2] = out[i + 2]! * k;
    }
  }
  paint(out, px);
}

/** Where the grey leggings of the figure end and the bare ankle begins. */
function ankleRow(figure: Pixels, c: number): number {
  for (let y = H - 1; y > H * 0.7; y--) {
    let grey = 0;
    for (let x = c * COL; x < (c + 1) * COL; x++) {
      const i = (y * W + x) * 4;
      if (figure[i + 3]! >= SOLID && !bare(figure, i)) grey++;
    }
    if (grey >= 25) return y;
  }
  return Math.round(H * 0.87);
}

/** Feet, shod or bare: everything below the leggings, and whatever of a boot goes up over them. */
function putFeet(body: Pixels, shod: Pixels, figure: Pixels, boots = shod): void {
  const THIN = 7; // the outline of a leg that is drawn a pixel off is not a boot
  for (let c = 0; c < VIEWS; c++) for (let ankle = ankleRow(figure, c), y = ankle - 90; y < H; y++) for (let x = c * COL, to = x + COL; x < to; x++) {
    let end = x;
    const other = (i: number) => y > ankle + 2 || (boots[i + 3]! >= SOLID && !same(boots, figure, i, 170));
    while (end < to && other((y * W + end) * 4)) end++;
    // A loop or lace is as thin, but dark or coloured, not grey as the leggings.
    for (let k = x; k < end; k++) {
      const i = (y * W + k) * 4;
      if (end - x >= THIN || bare(boots, i) || Math.max(boots[i]!, boots[i + 1]!, boots[i + 2]!) < 80) body.set(shod.subarray(i, i + 4), i);
    }
    x = Math.max(x, end);
  }
}

/** White socks come out of the model flat as paper: round them with soft shade along the sides and the sole, and bring out their folds. In place. */
export function roundSocks(px: Pixels, figure: Pixels): void {
  const src = px.slice(), SIDE = 13, SOLE = 15, R = 7;
  const sock = new Uint8Array(W * H), lum = new Float32Array(W * H);
  for (let p = 0, i = 0; p < sock.length; p++, i += 4) {
    lum[p] = src[i]! * 0.3 + src[i + 1]! * 0.59 + src[i + 2]! * 0.11;
    if (p >= W * Math.round(H * 0.7) && src[i + 3]! > 60 && (figure[i + 3]! < SOLID || !same(src, figure, i, 60))) sock[p] = 1;
  }
  for (let y = Math.round(H * 0.7); y < H; y++) for (let x = R; x < W - R; x++) {
    const p = y * W + x;
    if (!sock[p]) continue;
    const reach = (step: number, most: number) => { let n = 1; while (n < most && src[(p + step * n) * 4 + 3]! > 60) n++; return n; };
    const side = Math.min(reach(-1, SIDE), reach(1, SIDE)) / SIDE, sole = y + SOLE < H ? reach(W, SOLE) / SOLE : 0;
    let sum = 0, n = 0;
    for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) { const q = p + dy * W + dx; if (sock[q] && Math.abs(lum[q]! - lum[p]!) < 60) { sum += lum[q]!; n++; } }
    const shade = (1 - 0.18 * (1 - side) ** 2) * (1 - 0.2 * (1 - sole) ** 1.7) * 0.985, fold = lum[p]! > 150 ? (lum[p]! - sum / n) * 0.9 : 0;
    for (let j = 0; j < 3; j++) px[p * 4 + j] = Math.max(0, Math.min(255, (src[p * 4 + j]! + fold) * shade));
  }
}

/** The bare leg comes from another picture than the sock, a little wider or to the side: lead it into the cuff without a step. */
function intoCuff(body: Pixels, { l, r, y: top }: { l: number; r: number; y: number }, clothed: boolean): void {
  const REACH = 90, MOST = 22, mid = (l + r) >> 1, from = Math.floor(mid / COL) * COL, to = from + COL;
  const skin = (x: number, y: number) => { const i = (y * W + x) * 4; return x >= from && x < to && body[i + 3]! > 100 && (!clothed || body[i]! - body[i + 2]! > 10); };
  const leg = (y: number): [number, number] | null => {
    if (!skin(mid, y)) return null;
    let a = mid, b = mid;
    while (skin(a - 1, y) || skin(a - 2, y)) a--;
    while (skin(b + 1, y) || skin(b + 2, y)) b++;
    return [a, b];
  };
  // The first rows above the cuff may still be a mixture of both.
  const at = leg(top - 4) ?? leg(top - 2);
  if (!at) return;
  const dl = l - at[0], dr = r - at[1];
  if (Math.abs(dl) > MOST || Math.abs(dr) > MOST) return;
  for (let y = top - 1; y > top - REACH; y--) {
    const e = leg(y) ?? (y > top - 4 ? at : null);
    if (!e) break; // the shorts
    const near = 1 - (top - y) / REACH, k = near * near * (3 - 2 * near), a = e[0] + dl * k, b = e[1] + dr * k;
    const src = body.slice((y * W + from) * 4, (y * W + to) * 4);
    for (let x = Math.max(from, Math.floor(Math.min(a, e[0])) - 2); x <= Math.min(to - 1, Math.ceil(Math.max(b, e[1])) + 2); x++) {
      const p = Math.max(e[0], Math.min(e[1], e[0] + (x - a) / Math.max(1, b - a) * (e[1] - e[0]))), n = Math.floor(p), f = p - n, i = (n - from) * 4, j = (Math.min(e[1], n + 1) - from) * 4, o = (y * W + x) * 4;
      for (let q = 0; q < 3; q++) body[o + q] = src[i + q]! * (1 - f) + src[j + q]! * f;
      body[o + 3] = 255 * Math.max(0, Math.min(1, x - a + 0.8, b - x + 0.8));
      if (top - y <= 3) for (let q = 0; q < 3; q++) body[o + q] = body[o + q]! * (0.68 + 0.09 * (top - y)); // where the cuff presses
    }
  }
}

/** The lowest row of a garment in each view. */
export const hemsOf = (garment: Pixels) => Array.from({ length: VIEWS }, (_, c) => { let y = H - 1; while (y > 0 && !extent(garment, c, y)) y--; return y; });

/**
 * Bare legs and feet without the green light of the backdrop: along the outline skin takes its hue from further in and keeps its own shade.
 * In place, from the given row of each view down.
 */
export function cleanLegs(px: Pixels, from: number[]): void {
  const src = px.slice(), DEEP = 7;
  for (let c = 0; c < VIEWS; c++) for (let y = from[c]!; y < H; y++) for (let x = c * COL; x < (c + 1) * COL; x++) {
    if (src[(y * W + x) * 4 + 3]! < 8) continue;
    let end = x;
    while (end < (c + 1) * COL && src[(y * W + end) * 4 + 3]! >= 8) end++;
    const width = end - x;
    for (let k = x; k < end && width > 12; k++) {
      const left = k - x, right = end - 1 - k, near = Math.min(left, right);
      if (near >= DEEP) continue;
      const i = (y * W + k) * 4, inner = (y * W + (left < right ? x + DEEP + 3 : end - DEEP - 4)) * 4;
      const lum = (n: number) => src[n]! * 0.3 + src[n + 1]! * 0.59 + src[n + 2]! * 0.11, part = 1 - near / DEEP, own = lum(i), ref = Math.max(1, lum(inner));
      if (src[inner]! - src[inner + 2]! < 12) continue; // not skin
      // The very outline is dark with green: lift it halfway to the skin beside it.
      const shade = own + (Math.max(own, ref * 0.8) - own) * part;
      for (let j = 0; j < 3; j++) px[i + j] = src[i + j]! * (1 - part) + src[inner + j]! / ref * shade * part;
    }
    x = end;
  }
}

/** Socks up to their edge, on each leg by itself: there they take the place of the bare leg, which is a little wider. */
function putSocks(body: Pixels, shod: Pixels, socks: Pixels, figure: Pixels, clothed = true): void {
  const BESIDE = 14, hems = new Uint16Array(W); // long shorts hang over the socks: per column, the last row of something else than skin
  // Without trousers socks go over the grey leggings of the figure, so that they are always seen whole.
  if (clothed) for (let c = 0; c < VIEWS; c++) for (let x = c * COL; x < (c + 1) * COL; x++) {
    let run = 0;
    for (let y = ankleRow(figure, c) + 2; y > H * 0.6 && !hems[x]; y--) {
      const i = (y * W + x) * 4;
      run = body[i + 3]! >= SOLID && body[i]! - body[i + 2]! <= 10 ? run + 1 : 0;
      if (run === 4) hems[x] = y + 3;
    }
  }
  const hem = hems.map((_, x) => Math.max(...hems.subarray(Math.max(0, x - 7), x + 8))); // it is a smooth line
  // First the upper edge of each sock, going up from the ankle; a shaded row that looks like the leggings does not end it.
  const cuffs: { l: number; r: number; y: number }[] = [], GAP = 14;
  const runs = (c: number, y: number) => {
    const list: { l: number; r: number; sock: boolean }[] = [];
    for (let x = c * COL; x < (c + 1) * COL; x++) {
      let end = x, other = 0;
      for (; end < (c + 1) * COL && socks[(y * W + end) * 4 + 3]! >= SOLID; end++) if (!same(socks, figure, (y * W + end) * 4, 60)) other++;
      if (end - x > 12) list.push({ l: x, r: end - 1, sock: other > (end - x) * 0.6 });
      x = end;
    }
    return list;
  };
  for (let c = 0; c < VIEWS; c++) for (let y = ankleRow(figure, c) + 2; y > H * 0.7; y--) for (const { l, r, sock } of runs(c, y)) if (sock) {
    const cuff = cuffs.find((e) => e.y > y && e.y <= y + GAP && e.l < r && e.r > l);
    if (cuff) Object.assign(cuff, { l, r, y }); else cuffs.push({ l, r, y });
  }
  for (let c = 0; c < VIEWS; c++) for (let y = ankleRow(figure, c) + 2; y > H * 0.7; y--) for (const { l, r } of runs(c, y)) {
    if (!cuffs.some((e) => e.y <= y && e.l < r && e.r > l)) continue;
    for (let k = Math.max(c * COL, l - BESIDE); k < Math.min((c + 1) * COL, r + 1 + BESIDE); k++) {
      const i = (y * W + k) * 4;
      if (y > hem[k]!) body.set(shod.subarray(i, i + 4), i);
    }
  }
  for (const cuff of cuffs) intoCuff(body, cuff, clothed);
}

/** Shoes over socks: a sock is seen wherever the picture with the shoe still has the bare ankle or the leggings. */
function overSocks(shod: Pixels, socks: Pixels, figure: Pixels): Pixels {
  const out = socks.slice(), DEEP = 6, NEAR = 8;
  for (let c = 0; c < VIEWS; c++) {
    // In every column the shoe begins where the picture stops being the bare foot for good, and is whole from there down: beige mesh looks like skin.
    const ankle = ankleRow(figure, c), first = Array.from({ length: COL }, (_, x) => {
      let run = 0;
      for (let y = ankle - 90; y < H; y++) {
        // Not the outline of a leg that is drawn a pixel off: that is thin.
        const other = (k: number) => { const i = (y * W + c * COL + k) * 4; return k >= 0 && k < COL && shod[i + 3]! >= SOLID && !same(shod, figure, i, 90); };
        let wide = 0;
        if (other(x)) { wide = 1; for (let k = x - 1; k > x - 5 && other(k); k--) wide++; for (let k = x + 1; k < x + 5 && other(k); k++) wide++; }
        run = wide > (y > ankle ? 0 : 4) ? run + 1 : 0;
        if (run === DEEP) return y - DEEP + 1;
      }
      return H;
    });
    // The rim is a smooth line: narrow notches in it are such mesh too.
    const around = (rows: number[], x: number, pick: (...n: number[]) => number) => pick(...rows.slice(Math.max(0, x - NEAR), x + NEAR + 1));
    const high = first.map((_, x) => around(first, x, Math.min)), rim = high.map((_, x) => around(high, x, Math.max));
    // Single pixels are noise: a lace goes on, and skin is where most around it is skin.
    const thread = (i: number) => shod[i + 3]! >= SOLID && (bare(shod, i) || Math.max(shod[i]!, shod[i + 1]!, shod[i + 2]!) < 80);
    const mostly = (i: number) => { let n = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (same(shod, figure, i + (dy * W + dx) * 4, 45)) n++; return n > 12; };
    for (let y = ankle - 90; y < H; y++) for (let x = 0; x < COL; x++) {
      const i = (y * W + c * COL + x) * 4;
      // Laces stand out beside the foot; the sock itself stays inside the shoe.
      const lace = figure[i + 3]! < SOLID && (y > ankle || (thread(i) && [thread(i - 4) || thread(i + 4), thread(i - W * 4), thread(i + W * 4)].every(Boolean))), notch = y >= rim[x]! && y < first[x]!;
      if (y > ankle + 30) out.set(shod.subarray(i, i + 4), i); // the sock is deep in the shoe there
      else if (lace ? shod[i + 3]! >= SOLID : y >= rim[x]! && !(notch && mostly(i))) out.set(shod.subarray(i, i + 4), i);
      else if (y > ankle) out[i + 3] = Math.min(out[i + 3]!, shod[i + 3]!);
    }
  }
  return out;
}

/** Jackets are drawn over a T-shirt in a technical colour. It is stored as magenta whatever it was drawn in. */
export function markLining(px: Pixels, lining: Key): void {
  if (lining === "magenta") return;
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3] || spill("green", px[i]!, px[i + 1]!, px[i + 2]!) < 40) continue;
    const other = (px[i]! + px[i + 2]!) / 2;
    px[i] = px[i + 2] = px[i + 1]!;
    px[i + 1] = other;
  }
}

/** How much of a pixel is the technical colour, 0 to 1. */
const share = (px: Pixels, i: number) => Math.min(1, lining(px, i) / Math.max(60, (px[i]! + px[i + 2]!) * 0.4));

/** Where a view shows the technical colour, with its soft edge. Grown from strong spots: purple clothes have some of it too. */
function liningMask(px: Pixels, c: number, fromRow: number): Uint8Array {
  const inside = new Uint8Array(COL * H), queue: number[] = [], at = (n: number) => (Math.floor(n / COL) * W + c * COL + n % COL) * 4;
  for (let n = Math.max(0, fromRow) * COL; n < COL * H; n++) if (lining(px, at(n)) > 120) { inside[n] = 1; queue.push(n); }
  while (queue.length) {
    const p = queue.pop()!, x = p % COL;
    for (const n of [x > 0 ? p - 1 : -1, x < COL - 1 ? p + 1 : -1, p - COL, p + COL]) {
      if (n < 0 || n >= COL * H || inside[n] || lining(px, at(n)) < 10) continue;
      inside[n] = 1;
      queue.push(n);
    }
  }
  return inside;
}

/** Cloth proper: solid areas at least five pixels thick, without the technical colour. Outlines and specks are thinner. */
function sturdy(px: Pixels, inside: Uint8Array, c: number, fromRow: number): Uint8Array {
  const R = 2, top = Math.max(R, fromRow), out = new Uint8Array(COL * H);
  const cloth = (x: number, y: number) => !inside[y * COL + x] && px[(y * W + c * COL + x) * 4 + 3]! >= SOLID;
  for (let y = top; y < H - R; y++) for (let x = R; x < COL - R; x++) {
    let full = true;
    for (let dy = -R; dy <= R && full; dy++) for (let dx = -R; dx <= R && full; dx++) full = cloth(x + dx, y + dy);
    if (full) for (let dy = -R; dy <= R; dy++) out.fill(1, (y + dy) * COL + x - R, (y + dy) * COL + x + R + 1);
  }
  return out;
}

/** Outlines of a technical thing survive as a thin rim between it and the empty backdrop. Take them out of `out`, but leave the cloth whole. */
function clearRim(out: Pixels, drawn: Pixels, inside: Uint8Array, c: number, fromRow: number): void {
  const RIM = 5, near = (x: number, y: number, hit: (x: number, y: number) => boolean) => {
    for (let dy = -RIM; dy <= RIM; dy++) for (let dx = -RIM; dx <= RIM; dx++) {
      if (x + dx >= 0 && x + dx < COL && y + dy >= 0 && y + dy < H && hit(x + dx, y + dy)) return true;
    }
    return false;
  };
  const cloth = sturdy(drawn, inside, c, fromRow);
  for (let y = Math.max(0, fromRow); y < H; y++) for (let x = 0; x < COL; x++) {
    const i = (y * W + c * COL + x) * 4;
    if (!out[i + 3] || cloth[y * COL + x]) continue;
    if ((inside[y * COL + x] || near(x, y, (a, b) => !!inside[b * COL + a])) && near(x, y, (a, b) => drawn[(b * W + c * COL + a) * 4 + 3]! < 40)) out[i + 3] = 0;
  }
}

/** Trousers are drawn over shoes in the technical colour, so that they fall on a real shoe. Take those shoes out again. */
function offShoes(trousers: Pixels, figure: Pixels): Pixels {
  const out = trousers.slice();
  for (let c = 0; c < VIEWS; c++) {
    const inside = liningMask(trousers, c, ankleRow(figure, c) - 60);
    for (let n = 0; n < inside.length; n++) if (inside[n]) {
      const i = (Math.floor(n / COL) * W + c * COL + n % COL) * 4;
      out[i + 3] = trousers[i + 3]! * (1 - share(trousers, i));
      out[i] = Math.min(out[i]!, trousers[i + 1]! + 12);
      out[i + 2] = Math.min(out[i + 2]!, trousers[i + 1]! + 12);
    }
    clearRim(out, trousers, inside, c, ankleRow(figure, c) - 60);
  }
  return out;
}

/** The torso in a row: the piece around the middle, without arms that hang apart. */
function torso(px: Pixels, c: number, y: number): [number, number] {
  const mid = (c + 0.5) * COL;
  const reach = (step: number) => { let x = mid; while (x > c * COL && x < (c + 1) * COL - 1 && solid(px, x + step, y)) x += step; return x; };
  return [reach(-1), reach(1)];
}

/** Skin as it is drawn in a picture of the dressed person: pink, and no further than a few pixels from where the figure is bare. */
function flesh(px: Pixels, figure: Pixels, i: number, pink = 0.04): boolean {
  if (px[i]! - px[i + 1]! < (px[i]! + px[i + 1]! + px[i + 2]!) * pink) return false;
  if (px[i + 2]! < px[i + 1]! * 0.4) return false; // mustard and orange are as pink, but skin is never that yellow
  for (let d = -14; d <= 14; d += 2) if (bare(figure, i + d * 4) || bare(figure, i - 10 * W * 4 + d * 4)) return true;
  return false;
}

/** The lower edge of a top that is longer than the jacket over it: the torso only, without sleeves and hands. */
function tail(top: Pixels, outer: Pixels, figure: Pixels): Pixels {
  const out = new Uint8ClampedArray(top.length), from = hemRow(outer), end = Math.min(H * 0.75, hemRow(top) + 14); // its own hands reach lower
  for (let c = 0; c < VIEWS; c++) {
    const [l, r] = torso(outer, c, from - 8);
    if (r - l < 60) continue;
    for (let y = from - 25; y < end; y++) for (let x = l + 2; x <= r - 2; x++) {
      const i = (y * W + x) * 4;
      if (top[i + 3] && !(bare(figure, i) && same(top, figure, i)) && !flesh(top, figure, i, 0.055)) out.set(top.subarray(i, i + 4), i);
    }
  }
  for (let c = 0; c < VIEWS; c++) {
    const mid = Math.round((c + 0.5) * COL), [l, r] = torso(outer, c, from - 8), reach = (r - l) * (c === 1 ? 0.2 : 0.3); // half turned, the near arm hangs before the body
    // In front an open jacket may hang lower than at the back, where its hem was measured.
    let low = from;
    for (let y = from; y < from + 40; y++) if (span(outer, Math.round(mid - reach), Math.round(mid + reach), y)) low = y;
    // What is beyond the hand is the cuff of a long sleeve, not the hem. From the side the hand is in front of the body.
    if (c !== 2) for (let y = from - 4; y < end; y++) for (const step of [-1, 1]) {
      let hand = false;
      for (let x = mid; x >= c * COL && x < (c + 1) * COL; x += step) {
        const i = (y * W + x) * 4;
        hand ||= outer[i + 3]! >= SOLID && (y > low + 8 || flesh(outer, figure, i) && outer[i]! + outer[i + 1]! + outer[i + 2]! > 120); // black leather is pinkish by chance; well below the hem it can only be a sleeve or hand
        if (hand) out[i + 3] = 0;
      }
    }
    // Half turned, the arms are the outline: further out there is only a cuff.
    if (c === 1) for (let y = from - 25; y < end; y++) {
      const e = extent(outer, c, y);
      if (e) for (let x = c * COL; x < (c + 1) * COL; x++) if (x < e[0] || x > e[1]) out[(y * W + x) * 4 + 3] = 0;
    }
    // Mustard cloth beside a hand passes for skin here and there: a gap of a few pixels between cloth and cloth is not a hand.
    const GAP = 4, has = (px: Pixels, x: number, y: number, step: number) => [1, 2, 3, 4].some((n) => px[((y + n * step) * W + x) * 4 + 3]! >= SOLID);
    if (r - l >= 60) for (let y = from - 4; y < end - GAP; y++) for (let x = l + 2; x <= r - 2; x++) {
      const i = (y * W + x) * 4;
      if (!out[i + 3] && top[i + 3]! >= SOLID && outer[i + 3]! < SOLID && (has(out, x, y, -1) || has(outer, x, y, -1)) && has(out, x, y, 1)) out.set(top.subarray(i, i + 4), i);
    }
    // A hem that is a hair longer looks like dirt.
    for (let x = c * COL; x < (c + 1) * COL; x++) {
      let seen = 0;
      for (let y = from - 25; y < end; y++) if (out[(y * W + x) * 4 + 3] && outer[(y * W + x) * 4 + 3]! < SOLID) seen++;
      if (seen < 5) for (let y = from - 25; y < end; y++) if (outer[(y * W + x) * 4 + 3]! < SOLID) out[(y * W + x) * 4 + 3] = 0;
    }
  }
  return out;
}

/** Row where a top ends; a plain T-shirt ends at the waist. */
const topHem = (top: Pixels | undefined) => top ? hemRow(top) : Math.round(H * 0.5);

/** The inside of the back of a long open coat, seen between the legs. */
function coatBack(coat: Pixels, from: number): Pixels {
  const back = new Uint8ClampedArray(coat.length), mean = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < coat.length; i += 64) if (coat[i + 3]! > 250 && lining(coat, i) < 10 && i > H * 0.3 * W * 4) { for (let j = 0; j < 3; j++) mean[j]! += coat[i + j]!; n++; }
  if (n) for (let i = from * W * 4; i < back.length; i += 4) if (lining(coat, i) > 10) back.set([mean[0]! / n * 0.5, mean[1]! / n * 0.5, mean[2]! / n * 0.5, 255], i);
  return back;
}

/**
 * Take a jacket apart: the shell with a real opening, and what shows inside it, the top or a plain white T-shirt.
 * Apart, so that the shell throws its shadow on the top only where there is a shell. Below the hem of the top nothing shows.
 */
function openUp(outer: Pixels, top: Pixels | undefined, figure: Pixels): { shell: Pixels; inner: Pixels } {
  const shell = outer.slice(), inner = new Uint8ClampedArray(outer.length), end = topHem(top);
  for (let c = 0; c < VIEWS; c++) {
    const from = c * COL, neck = neckRow(figure, c);
    const inside = liningMask(outer, c, neck - 10);
    let first = H;
    for (let y = neck - 10; y < H; y++) for (let x = 0; x < COL; x++) if (inside[y * COL + x]) {
      first = Math.min(first, y);
      const i = (y * W + from + x) * 4, bright = (outer[i]! + outer[i + 2]!) / 2, t = share(outer, i);
      const white = Math.min(245, 60 + bright * 0.75);
      shell[i + 3] = outer[i + 3]! * (1 - t);
      shell[i] = shell[i + 2] = outer[i + 1]!;
      if (y > end) continue;
      if (!top) inner.set([white, white, white, 255], i);
      // A few pixels further under the shell as well, behind its soft edge.
      else for (let dx = -3; dx <= 3; dx++) if (top[i + dx * 4 + 3]! >= SOLID) inner.set(top.subarray(i + dx * 4, i + dx * 4 + 4), i + dx * 4);
    }
    // The hem of the technical T-shirt leaves a line right under the opening. Lapels beside it are not touched.
    const opening = (x: number, y: number) => y >= 0 && y < H && !!inside[y * COL + x];
    for (let x = 0; x < COL; x++) for (let y = neck + 60; y < H; y++) if (opening(x, y - 1) && !opening(x, y)) {
      let bottom = y;
      while (bottom < H && bottom - y < 8 && outer[(bottom * W + from + x) * 4 + 3]! >= 40) bottom++;
      if (bottom - y < 8) for (let k = y - 2; k <= bottom + 1 && k < H; k++) shell[(k * W + from + x) * 4 + 3] = 0;
    }
    // Only around the front of the neck, and only over skin.
    if (top && first < H) for (let y = neck - 14; y < first + 25; y++) for (let x = from + COL / 2 - 65; x < from + COL / 2 + 65; x++) {
      const i = (y * W + x) * 4;
      if (top[i + 3]! >= SOLID && !same(top, figure, i) && outer[i + 3]! >= SOLID && (bare(figure, i) && same(outer, figure, i, 80) || [1, 2, 3, 4, 5].some((k) => opening(x - from, y + k)))) { inner.set(top.subarray(i, i + 4), i); shell[i + 3] = 0; }
    }
  }
  return { shell, inner };
}

/** The narrowest row below the head. */
function neckRow(figure: Pixels, c: number): number {
  const top = topRow(figure, c);
  let neck = top, min = COL;
  for (let y = top + 95; y < Math.min(H, top + 190); y++) {
    const e = extent(figure, c, y);
    if (e && e[1] - e[0] < min) { min = e[1] - e[0]; neck = y; }
  }
  return neck;
}

/** True for things worn on the head: hats, glasses. They are drawn on the person, not laid over. */
export function onHead(layer: Pixels, figure: Pixels): boolean {
  let y = H - 1;
  while (y > 0 && !extent(layer, 0, y)) y--;
  return y > 0 && y < neckRow(figure, 0) + 15;
}

/**
 * Line up a picture of the dressed person with the figure, view by view, by the lower face and neck:
 * the generator shifts them by a few pixels.
 */
export function register(px: Pixels, figure: Pixels): void {
  centre(px);
  const src = px.slice(), REACH = 16;
  px.fill(0);
  for (let c = 0; c < VIEWS; c++) {
    const from = c * COL, neck = neckRow(figure, c);
    const cost = (dx: number, dy: number) => {
      let sum = 0;
      for (let y = neck - 70; y < neck + 14; y += 3) for (let x = from + 70; x < from + COL - 70; x += 3) {
        const a = (y * W + x) * 4, b = ((y - dy) * W + x - dx) * 4;
        const p = figure[a + 3]! >= SOLID, q = (src[b + 3] ?? 0) >= SOLID;
        if (p !== q) sum += 160;
        else if (p) sum += Math.abs(figure[a]! - src[b]!) + Math.abs(figure[a + 1]! - src[b + 1]!) * 0.5;
      }
      return sum;
    };
    let best = [0, 0], low = Infinity;
    const look = (cx: number, cy: number, reach: number, step: number) => {
      for (let dy = cy - reach; dy <= cy + reach; dy += step) for (let dx = cx - reach; dx <= cx + reach; dx += step) {
        const v = cost(dx, dy);
        if (v < low) { low = v; best = [dx, dy]; }
      }
    };
    look(0, 0, REACH, 4);
    look(best[0]!, best[1]!, 3, 1);
    const [dx, dy] = best as [number, number];
    for (let y = Math.max(0, dy); y < Math.min(H, H + dy); y++) for (let x = Math.max(from, from + dx); x < Math.min(from + COL, from + COL + dx); x++) {
      const i = ((y - dy) * W + x - dx) * 4;
      if (src[i + 3]) px.set(src.subarray(i, i + 4), (y * W + x) * 4);
    }
  }
}

/** The technical T-shirt under a jacket. */
const lining = (px: Pixels, i: number) => px[i + 3] ? spill("magenta", px[i]!, px[i + 1]!, px[i + 2]!) : 0;
/** Bare skin or hair of the figure, as opposed to its grey clothes. */
export const bare = (figure: Pixels, i: number) => figure[i + 3]! >= SOLID
  && Math.max(figure[i]!, figure[i + 1]!, figure[i + 2]!) - Math.min(figure[i]!, figure[i + 1]!, figure[i + 2]!) >= 24;

/** Colour matching for a picture of the dressed person: skin, hair and hat are left alone. */
export const garmentOnly = (px: Pixels, figure: Pixels) => {
  const neck = Array.from({ length: VIEWS }, (_, c) => neckRow(figure, c) + 12), skin = new Uint8Array(W * H), R = 4;
  // Skin is where the figure has it, looks much the same and is pink; pale wool on an arm is not. Neighbours decide together, not pixel by pixel.
  for (let p = 0, i = 0; p < skin.length; p++, i += 4) {
    const sum = px[i]! + px[i + 1]! + px[i + 2]!;
    if (bare(figure, i) && same(px, figure, i, 110) && px[i]! - px[i + 1]! > sum * 0.028) skin[p] = 1;
  }
  const row = new Uint8Array(W * H), most = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = R; x < W - R; x++) for (let d = -R; d <= R; d++) row[y * W + x]! += skin[y * W + x + d]!;
  for (let y = R; y < H - R; y++) for (let x = 0; x < W; x++) {
    let sum = 0;
    for (let d = -R; d <= R; d++) sum += row[(y + d) * W + x]!;
    most[y * W + x] = sum > 32 ? 1 : 0;
  }
  return (i: number) => {
    const p = i / 4;
    return Math.floor(p / W) > neck[Math.floor((p % W) / COL)]! && !most[p] && lining(px, i) < 10;
  };
};

/** Swap in the head from a picture with a hat or glasses; collars and hoods of the clothes stay in front. */
function swapHead(body: Pixels, hatted: Pixels, figure: Pixels): Pixels {
  const out = body.slice(), SOFT = 8, COLLAR = 48;
  for (let c = 0; c < VIEWS; c++) {
    const from = c * COL, seam = neckRow(figure, c) - 6;
    for (let x = from; x < from + COL; x++) {
      let cut = seam;
      while (cut > seam - COLLAR && solid(body, x, cut) && !same(body, figure, (cut * W + x) * 4)) cut--;
      for (let y = 0; y <= cut; y++) {
        const i = (y * W + x) * 4, inside = hatted[i + 3]!;
        if (y > seam - COLLAR && !inside && body[i + 3]) continue; // a hood beside the neck
        const k = Math.min(1, (cut - y) / SOFT);
        const a = inside * k + body[i + 3]! * (1 - k);
        if (a) for (let j = 0; j < 3; j++) out[i + j] = (hatted[i + j]! * inside * k + body[i + j]! * body[i + 3]! * (1 - k)) / a;
        out[i + 3] = a;
      }
    }
  }
  return out;
}

/**
 * px: the garment alone. worn: the person really wearing it, for everything but bags and the like.
 * long: trousers, drawn over shoes in the technical colour; the real shoes go under them.
 * base: a T-shirt or shirt, which goes under another top; of two such tops, only the inner one. tucked: whatever is under something else does not hang out below it; a top alone goes into the trousers, flat when it is 2.
 */
export type Piece = { category: Category; px: Pixels; worn?: Pixels; long?: boolean; base?: boolean; tucked?: boolean | Tuck; /** Of three tops, the one between the inner one and the sweater. */ middle?: boolean; /** A T-shirt: worn over something, it shows the sleeves of that. */ short?: boolean; /** Has a hood that lies on the back. */ hood?: boolean };

/** Something wound around the neck, such as a scarf: laid over, and covering the front of the throat. */
function onNeck(layer: Pixels, figure: Pixels): boolean {
  const row = extent(layer, 0, neckRow(figure, 0) + 25);
  return !!row && row[0] < COL / 2 - 25 && row[1] > COL / 2 + 25;
}

/** The hood out of the picture of the garment: a scarf goes around the neck under it. From behind that is all of the garment, from the side what is behind the neck. */
function hoodOf(upper: Pixels, figure: Pixels): Pixels {
  const out = upper.slice(), chest = (y: number, x: number) => { const i = (y * W + x) * 4; return upper[i]! + upper[i + 1]! + upper[i + 2]!; };
  const tones = Array.from({ length: 200 }, (_, n) => chest(320 + (n % 20) * 3, 3 * COL + 140 + Math.floor(n / 20) * 10)).sort((a, b) => a - b), tone = tones[100]!; // of the back: no zip there
  for (let c = 0; c < VIEWS; c++) {
    const neck = neckRow(figure, c), e = extent(figure, c, neck), edge = c === 0 || !e ? -1 : c === 3 ? COL : (e[0] % COL) - 4;
    let cloth = 0;
    for (let y = 0; y < H; y++) {
      // Its rim curves forward on the way down to the collar. Below the collar the scarf comes out in a long slant, or along its own edge.
      const down = y - neck + 12, side = c === 1 || c === 2, bend = Math.sin(Math.max(0, Math.min(1, down / 60)) * Math.PI / 2);
      const limit = side ? edge - 20 + (c === 2 ? 50 : 32) * bend + (c === 1 ? Math.max(0, down - 60) * -0.24 : Math.max(0, Math.min(45, down - 60)) * 0.6) : edge;
      const mid = (y * W + (c + 0.5) * COL) * 4 + 3, own = upper[mid]! >= SOLID && y > neck - 30 && !bare(upper, mid - 3);
      if (cloth < 4) cloth = own ? cloth + 1 : 0; // its first rows are the rim: from there on it hides everything
      // From behind the scarf shows on the bare neck above the hood, not beside it.
      for (let x = 0; x < COL; x++) if (c === 3) out[(y * W + c * COL + x) * 4 + 3] = cloth > 3 ? 255 : 0;
      else {
        const i = (y * W + c * COL + x) * 4;
        // The dark inside of the hood is behind the scarf.
        // Not a seam, which is dark as well, but thin.
        const inside = side && down < 45 && [0, -4, 4, -3 * W, 3 * W].every((d) => chest(y, c * COL + x + d) < tone * 0.62);
        if (inside) out[i + 3] = 0;
        else if (x > limit) out[i + 3]! *= Math.max(0, 1 - (x - limit));
      }
    }
  }
  return out;
}

/** What is under a vest is held in by it: at its sides and shoulders nothing of the shirt's body stands out, below it the shirt widens gradually. */
function tuck(under: Pixels, vest: Pixels, figure: Pixels): void {
  const WIDEST = 30, hem = hemRow(vest), at = (x: number, y: number) => (y * W + x) * 4;
  for (let c = 0; c < VIEWS; c++) {
    const top = topRow(figure, c), from = c * COL, to = from + COL, inside = (x: number) => x >= from && x < to;
    let edge: [number, number] | null = null, widest = 0;
    for (let y = top + 215; y < Math.min(H, hem + 45); y++) {
      const e = y <= hem - 3 ? extent(vest, c, y) : null;
      // A round hem gets narrow at its very end.
      if (e && y >= hem - 60) widest = Math.max(widest, e[1] - e[0]);
      if (e && (!edge || y < hem - 45 || e[1] - e[0] > widest * 0.96)) edge = e;
      if (!edge) continue;
      const room = Math.max(0, y - hem) * 0.35;
      for (const [start, step] of [[Math.floor(edge[0] - 1 - room), -1], [Math.ceil(edge[1] + 1 + room), 1]] as const) {
        let x = start, arm = false;
        while (inside(x) && under[at(x, y) + 3]! > 0 && Math.abs(x - start) <= WIDEST) { arm ||= bare(figure, at(x, y)) && same(under, figure, at(x, y), 110); x += step; }
        if (arm || x === start || Math.abs(x - start) > WIDEST) continue;
        // A narrow strip is the shirt's body only if its sleeve or the arm hangs further out; from the side there is none.
        let sleeve = c === 2;
        for (let i = x; inside(i) && Math.abs(i - x) < 90 && !sleeve; i += step) sleeve = solid(under, i, y);
        if (sleeve) for (let i = start; i !== x; i += step) under[at(i, y) + 3] = 0;
      }
    }
    // Shoulders: the seam of the shirt lies under the vest. A collar near the neck may well stand up from it.
    const e = extent(figure, c, neckRow(figure, c)), mid = e ? (e[0] + e[1]) / 2 : from + COL / 2;
    for (let x = from; x < to; x++) if (Math.abs(x - mid) > 46) {
      let y = top + 130;
      while (y < top + 215 && !solid(vest, x, y)) y++;
      if (y < top + 215) for (let k = 1; k <= 14; k++) if (!bare(under, at(x, y - k))) under[at(x, y - k) + 3] = 0;
    }
  }
}

/** Long sleeves go into the short ones of the T-shirt over them: they stand out nowhere above its hems, and come out of them gradually. */
function intoSleeves(under: Pixels, tee: Pixels, drawn: Pixels, figure: Pixels): void {
  const JUMP = 14, at = (x: number, y: number) => (y * W + x) * 4;
  const off = (a: Pixels, i: number, b: ArrayLike<number>) => Math.abs(a[i]! - b[0]!) + Math.abs(a[i + 1]! - b[1]!) + Math.abs(a[i + 2]! - b[2]!);
  /** A line without jags: the middle value of the rows around, then their mean. */
  const calm = (line: number[], reach: number) => {
    const around = (list: number[], n: number, r: number) => list.slice(Math.max(0, n - r), n + r + 1);
    const steady = line.map((_, n) => around(line, n, reach).sort((a, b) => a - b)[around(line, n, reach).length >> 1]!);
    return steady.map((_, n) => { const r = Math.min(n, steady.length - 1 - n, 5), list = around(steady, n, r); return list.reduce((a, b) => a + b, 0) / list.length; });
  };
  for (const c of [0, 1, 3]) { // from the side the arm is in front of the body
    const top = topRow(figure, c), from = c * COL, to = from + COL, neck = neckRow(figure, c), e = extent(figure, c, neck);
    if (!e) continue;
    const mid = (e[0] + e[1]) / 2, hem = hemRow(tee), rows = Array.from({ length: H }, (_, y) => y);
    const edges = rows.map((y) => extent(tee, c, y)), own = rows.map((y) => extent(under, c, y));
    // Beside the neck the collar underneath is hidden by the one above it.
    for (let y = neck; y < neck + 60; y++) for (let x = Math.round(mid) - 70; x < mid + 70; x++) {
      const i = at(x, y);
      if (drawn[i + 3]! < SOLID) under[i + 3] = 0;
      else if ((x < e[0] || x > e[1]) && !bare(figure, i) && tee[i + 3]! < 255) tee.set(drawn.subarray(i, i + 4), i); // the edge of its own collar, taken for skin
    }
    for (const side of [0, 1] as const) {
      const step = side ? 1 : -1, out = (x: number) => x >= from && x < to;
      let end = 0; // the hem of the sleeve: there the outline goes back to the body
      for (let y = top + 215; y < top + 420 && !end; y++) { const a = edges[y], b = edges[y + 6]; if (a && b && (a[side] - b[side]) * step > JUMP) end = y; }
      if (!end) continue;
      // A dark fold at the armpit was taken for skin: the T-shirt is whole there.
      for (let y = neck + 70; y < end - 4; y++) for (let x = Math.round(mid) + step * 60; (edges[y]?.[side] ?? x) * step - x * step > 3; x += step) if (tee[at(x, y) + 3]! < 255 && drawn[at(x, y) + 3]! >= SOLID) tee.set(drawn.subarray(at(x, y), at(x, y) + 4), at(x, y));
      const over = Math.max(0, ((own[end]?.[side] ?? 0) - edges[end]![side]) * step); // how much wider the long sleeve is there
      for (let y = neck; y < H; y++) {
        // Above the hem a little inside, so that no dark line is left along the edge.
        const limit = y <= end ? (edges[y]?.[side] ?? mid + step * 46) - step * 2 : (own[y]?.[side] ?? mid) - step * over * Math.exp((end - y) / 45);
        if (y > end && over < 1) break;
        for (let x = Math.round(limit) + step; out(x); x += step) if (Math.abs(x - mid) > 46) under[at(x, y) + 3] = 0;
      }
      // Crumbs of the arm left at that hem.
      const cloth = tee.slice(at(edges[end]![side] - step * 20, end - 20), at(edges[end]![side] - step * 20, end - 20) + 3);
      const beside = torso(tee, c, Math.min(hem - 10, end + 45))[side];
      for (let y = end - 6; y < end + 40; y++) for (let x = Math.round(mid) + step * 60; out(x); x += step) if (flesh(tee, figure, at(x, y)) || y > end + 1 && (x - beside) * step > 6 && off(tee, at(x, y), cloth) > 200) tee[at(x, y) + 3] = 0;

      // The side of the body, where the arm was cut away: one smooth line.
      let start = end;
      const body = rows.map((y) => y >= end && y <= hem ? torso(tee, c, y)[side] : 0);
      for (let y = end; y < end + 60 && y + 3 < hem; y++) if ((body[y]! - body[y + 3]!) * step > 6) start = y + 4;
      if (hem - start < 40) continue;
      const line = calm(body.slice(start, hem - 5), 14);
      line.forEach((edge, n) => {
        const y = start + n, last = Math.round(edge);
        let deep = 3;
        while (deep < 14 && tee[at(last - step * deep, y) + 3]! < SOLID) deep++;
        const clean = at(last - step * deep, y);
        if (deep < 14) for (let x = last - step * (deep - 1); x !== last + step; x += step) { tee.copyWithin(at(x, y), clean, clean + 3); tee[at(x, y) + 3] = x === last ? 150 : 255; }
        for (let x = last + step; out(x); x += step) tee[at(x, y) + 3] = 0;
      });
      for (let y = hem - 5; y < hem + 12; y++) for (let x = Math.round(line.at(-1)!) + step; out(x); x += step) tee[at(x, y) + 3] = 0;

      // Between the body and the sleeve a strip of what is underneath looks out, with its print and the gap beside the arm: there the sleeve goes on.
      const low = Math.min(H, start + line.length), plain: number[][] = [], reach: number[] = [];
      let odd = 0;
      for (let y = start; y < low; y++) {
        const edge = Math.round(line[y - start]!), rim = extent(under, c, y)?.[side] ?? edge, wide = (rim - edge) * step, tone: number[] = [];
        const x0 = Math.round(edge + step * wide * 0.55), x1 = Math.round(edge + step * wide * 0.85);
        for (let j = 0; j < 3; j++) { const list: number[] = []; for (let x = x0; (x1 - x) * step >= 0; x += step) if (under[at(x, y) + 3]! >= SOLID) list.push(under[at(x, y) + j]!); tone.push(list.sort((a, b) => a - b)[list.length >> 1] ?? 0); }
        if (wide < 24 || bare(figure, at(x0, y)) && flesh(under, figure, at(x0, y))) break; // the hand
        let other = 0;
        for (let x = x0; (x1 - x) * step >= 0; x += step) if (off(under, at(x, y), tone) > 45) other++;
        if (other > Math.abs(x1 - x0) * 0.25) odd++;
        let far = 0;
        for (let k = 0; k < wide * 0.55; k++) { const i = at(edge + step * k, y); if (under[i + 3]! < SOLID || off(under, i, tone) > 36) far = k + 5; }
        plain.push(tone);
        reach.push(far);
      }
      if (odd > plain.length * 0.4) continue; // a patterned sleeve is left as it is
      const wide = calm(reach.map((_, n) => Math.max(...reach.slice(Math.max(0, n - 12), n + 13))), 8);
      wide.forEach((far, n) => {
        const near = plain.slice(Math.max(0, n - 10), n + 11), y = start + n, edge = Math.round(line[n]!);
        const tone = [0, 1, 2].map((j) => near.reduce((sum, t) => sum + t[j]!, 0) / near.length);
        for (let k = -6; k < far; k++) {
          const i = at(edge + step * k, y), t = under[i + 3]! < SOLID ? 1 : Math.min(1, (far - k) / 8), shade = 0.8 + 0.2 * Math.max(0, Math.min(1, k / 24)); // darker beside the body
          for (let j = 0; j < 3; j++) under[i + j] = under[i + j]! * (1 - t) + tone[j]! * shade * t;
          under[i + 3] = 255;
        }
      });
    }
  }
}

/**
 * A sweater or vest over a T-shirt, longsleeve or shirt. It was drawn on bare skin: where it shows skin, the shirt comes through.
 * hidden: something with sleeves goes over both, so that of the shirt's own sleeves nothing is left.
 * The skin is followed from the neck, and under a vest from the arms too, and told from the cloth by its colour next to that very cloth.
 */
function overBase(sweater: Pixels, base: Pixels, figure: Pixels, tucked = false, short = false, hidden = false): { px: Pixels; sleeveless: boolean } {
  const sum = (i: number) => Math.max(1, sweater[i]! + sweater[i + 1]! + sweater[i + 2]!);
  // Colour, not brightness: skin beside a collar is in shadow, and grey cloth is as bright as skin. Pinkness varies least over
  // the body, so it counts most; the other two help with cloth that is as pink, such as mustard or orange.
  const HUES = [(i: number) => (sweater[i]! - sweater[i + 1]!) / sum(i), (i: number) => (sweater[i]! - sweater[i + 2]!) / sum(i) / 1.8, (i: number) => (sweater[i + 1]! - sweater[i + 2]!) / sum(i) / 1.5];
  const middle = (list: number[]) => list.length ? list.sort((a, b) => a - b)[list.length >> 1]! : 0;
  const typical = (x: number, y: number, rx: number, ry: number) => HUES.map((hue) => {
    const seen: number[] = [];
    for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) { const i = ((y + dy) * W + x + dx) * 4; if (sweater[i + 3]! >= SOLID) seen.push(hue(i)); }
    return middle(seen);
  });
  const armsAt = new Uint8Array(W * H); // where a vest leaves the arms
  const shell = sweater.slice(), inner = new Uint8ClampedArray(base.length);
  let sleeveless = false, skin: number[] = [], wool: number[] = []; // read off the front view: elsewhere hair or an arm is in the way
  for (let c = 0; c < VIEWS; c++) {
    const neck = neckRow(figure, c), e = extent(figure, c, neck);
    if (!e) continue;
    const mid = Math.round((e[0] + e[1]) / 2);
    // Start low on the bare neck, clear of the shadow of the chin and of a beard.
    let low = neck;
    for (let y = neck; y < neck + 70; y++) if (bare(figure, (y * W + mid) * 4)) low = y;
    const start = ((low - 6) * W + mid) * 4, seeds: number[] = [];
    if (same(sweater, figure, start, 110)) seeds.push(start); // otherwise a hood or a high collar covers the neck
    const top = topRow(figure, c);
    if (!c) { skin = typical(mid, low - 9, 12, 7); wool = typical(mid, top + 380, 30, 25); }
    // Arms that are as bare as those of the figure below its short sleeves: a vest.
    let arm = 0, all = 0;
    for (let y = top + 300; y < top + 380; y += 4) for (let x = c * COL; x < (c + 1) * COL; x += 2) {
      const i = (y * W + x) * 4;
      if (!bare(figure, i)) continue;
      all++;
      // Pale wool can be as light as skin, but it is not as pink.
      if (same(sweater, figure, i, 90) && sweater[i]! - sweater[i + 1]! > sum(i) * 0.03 && Math.abs(HUES[0]!(i) - wool[0]!) > Math.abs(HUES[0]!(i) - skin[0]!) * 0.7) { arm++; seeds.push(i); }
    }
    // Under a T-shirt with wide sleeves the arm comes out lower: there it counts only if what is under it covers the arm.
    if (short && arm <= all * 0.5) {
      let low = 0, seen = 0, dressed = 0;
      const found: number[] = [];
      for (let y = top + 390; y < top + 440; y += 4) for (let x = c * COL; x < (c + 1) * COL; x += 2) {
        const i = (y * W + x) * 4;
        if (!bare(figure, i)) continue;
        seen++;
        if (base[i + 3]! >= SOLID && !same(base, figure, i, 110)) dressed++;
        if (same(sweater, figure, i, 90)) { low++; found.push(i); }
      }
      if (seen > 20 && low > seen * 0.5 && dressed > seen * 0.5) { arm = all = seen; seeds.push(...found); }
    }
    const vest = all > 20 && arm > all * 0.5;
    if (vest) sleeveless = true;
    if (!seeds.length) continue;
    
    const apart = skin.map((v, k) => Math.abs(v - wool[k]!)), best = apart.indexOf(Math.max(...apart)), side = Math.sign(skin[best]! - wool[best]!);
    const edge = wool[best]! + (skin[best]! - wool[best]!) * (best ? 0.45 : 0.3); // shoulders are paler than the neck
    const like = (i: number) => sweater[i + 3]! >= SOLID && sum(i) > 150 && (HUES[best]!(i) - edge) * side > 0 && HUES[1]!(i) > skin[1]! * 0.3;
    const near = (a: number, b: number) => Math.abs(sweater[a]! - sweater[b]!) + Math.abs(sweater[a + 1]! - sweater[b + 1]!) + Math.abs(sweater[a + 2]! - sweater[b + 2]!) < (vest ? 110 : 40);
    const seen = new Set<number>(seeds), stack = [...seeds], most = vest ? 90_000 : 9000;
    while (stack.length && seen.size <= most) {
      const i = stack.pop()!;
      for (const n of [i - 4, i + 4, i - W * 4, i + W * 4]) {
        const p = n / 4, x = p % W, y = Math.floor(p / W);
        if (seen.has(n) || y < neck - 12 || x < c * COL || x >= (c + 1) * COL || y >= H) continue;
        if (!vest && (y > neck + 130 || Math.abs(x - mid) > 75)) continue;
        if (!like(n) || !near(i, n)) continue;
        seen.add(n);
        stack.push(n);
      }
    }
    if (seen.size > most) continue; // that was the sweater, not the skin
    if (vest) for (const i of seen) armsAt[i / 4] = 1;
    const cloth = (i: number) => base[i + 3]! >= SOLID && !(bare(figure, i) && same(base, figure, i, 110));
    // How much of the 5 × 5 around a pixel is opening: closes pinholes such as hair on the chest and gives a soft edge.
    const open = new Map<number, number>();
    for (const s of seen) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const i = s + (dy * W + dx) * 4;
      open.set(i, (open.get(i) ?? 0) + 1 / 25);
    }
    for (const [i, part] of open) if (vest || cloth(i)) {
      if (cloth(i)) inner.set(base.subarray(i, i + 4), i);
      shell[i + 3] = sweater[i + 3]! * (1 - Math.min(1, Math.max(0, part * 2.4 - 0.25)));
    }
  }
  if (sleeveless) {
    // Outlines of the arms are left as threads: keep what is of some thickness, with its soft edge.
    for (let c = 0; c < VIEWS; c++) {
      const firm = sturdy(shell, new Uint8Array(COL * H), c, 0);
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < COL - 1; x++) {
        const n = y * COL + x;
        if (!(firm[n] || firm[n - 1] || firm[n + 1] || firm[n - COL] || firm[n + COL])) shell[(y * W + c * COL + x) * 4 + 3] = 0;
      }
    }
    onlyLargest(shell);
  }
  if (hidden) sleeveless = false;
  // Under a vest the whole shirt is there, with its sleeves and the hands; under a sweater only its tail can be seen.
  const out = sleeveless ? new Uint8ClampedArray(base) : tucked ? new Uint8ClampedArray(base.length) : tail(base, sweater, figure);
  if (sleeveless) {
    tuck(out, shell, figure);
    if (short) intoSleeves(out, shell, sweater, figure);
    if (tucked) { // below the vest only the sleeves and hands stay
      const hem = hemRow(shell), SIDE = 26, NEAR = 12, LOWER = 36;
      for (let c = 0; c < VIEWS; c++) {
        const e = extent(shell, c, hem - 14);
        // Beside a bare arm there is no sleeve to keep.
        let skin = 0, all = 0;
        for (let y = hem - 60; y < hem - 15; y += 3) for (let x = c * COL; x < (c + 1) * COL; x += 3) if (armsAt[y * W + x]) { all++; if (flesh(base, figure, (y * W + x) * 4)) skin++; }
        const bareArms = skin > all * 0.5;
        if (e) for (let x = Math.max(c * COL, e[0] - SIDE); x <= Math.min((c + 1) * COL - 1, e[1] + SIDE); x++) {
          let arm = -LOWER; // last row above with an arm nearby
          for (let y = hem - 2 - LOWER; y < H; y++) {
            for (let d = -NEAR; d <= NEAR; d += 3) if (armsAt[y * W + x + d]) { arm = y; break; }
            const i = (y * W + x) * 4;
            const pink = base[i]! - base[i + 1]! > (base[i]! + base[i + 1]! + base[i + 2]!) * 0.025;
            if (y >= hem - 2 && (y - arm > LOWER ? !flesh(base, figure, i) : bareArms && !pink)) out[i + 3] = 0;
          }
        }
      }
    }
  } else paint(out, inner);
  wear(out, shell, 0.12); // a light shadow: a white shirt stays white
  return { px: out, sleeveless };
}

/** A jacket on, over a top or not. */
function layerUp(coat: Pixels, top: Pixels | undefined, figure: Pixels, longer: boolean): Pixels {
  const { shell, inner } = openUp(coat, top, figure);
  const filled = inner.slice();
  paint(filled, shell);
  const out: Pixels = top && longer ? tail(top, filled, figure) : new Uint8ClampedArray(coat.length);
  paint(out, inner);
  // The picture has the head and hands too, but only the jacket throws a shadow on the top.
  const cloth = shell.slice();
  for (let i = 0; i < cloth.length; i += 4) if (cloth[i + 3] && bare(figure, i) && same(cloth, figure, i, 110)) cloth[i + 3] = 0;
  wear(out, shell, 0.5, cloth);
  return out;
}

/** Of every view keep only the largest thing, and others at least a given share as large. */
function onlyLargest(px: Pixels, share = 1): void {
  for (let c = 0; c < VIEWS; c++) {
    const part = new Int32Array(COL * H), sizes = [0], at = (n: number) => (Math.floor(n / COL) * W + c * COL + n % COL) * 4 + 3;
    for (let n = 0; n < part.length; n++) if (!part[n] && px[at(n)]! >= 40) {
      const id = sizes.length, stack = [n];
      let size = 0;
      part[n] = id;
      while (stack.length) {
        const p = stack.pop()!, x = p % COL;
        size++;
        for (const q of [x > 0 ? p - 1 : -1, x < COL - 1 ? p + 1 : -1, p - COL, p + COL]) {
          if (q >= 0 && q < part.length && !part[q] && px[at(q)]! >= 40) { part[q] = id; stack.push(q); }
        }
      }
      sizes.push(size);
    }
    const least = Math.max(...sizes) * share;
    for (let n = 0; n < part.length; n++) if (sizes[part[n]!]! < least) px[at(n)] = 0;
  }
}
/** Legs alone: hands that hang apart from them go, as the top comes with its own, a few pixels away. */
const dropHands = (lower: Pixels) => onlyLargest(lower, 0.3);

/** Follow the real edge of the hem, which is seldom level: nothing peeks out above it, and no gap is left below it. */
function meetHem(lower: Pixels, legs: Pixels, upper: Pixels, hem: number): void {
  const ABOVE = 45, GAP = 14;
  for (let x = 0; x < W; x++) for (let y = hem - ABOVE; y <= hem + 2; y++) {
    const i = (y * W + x) * 4;
    if (upper[i + 3]! >= SOLID) continue;
    let below = false, above = false;
    for (let n = y + 1; n <= hem + 2 && !below; n++) below = solid(upper, x, n);
    if (below) { lower[i + 3] = 0; continue; }
    for (let n = y - 1; n >= y - GAP && !above; n--) above = solid(upper, x, n);
    if (above && y > hem - GAP) lower[i + 3] = legs[i + 3]!;
  }
}

/** Rows from which trousers or shorts really show when worn: above that is the grey top of the figure, tucked in. */
function waistRows(bottom: Pixels, garment: Pixels): number[] {
  const rows = Array.from({ length: VIEWS }, (_, c) => {
    const mid = (c + 0.5) * COL;
    for (let y = 0; y < H * 0.7; y++) { const e = span(garment, mid - 25, mid + 25, y); if (e && e[1] - e[0] > 25) return y; }
    return Math.round(H * 0.42);
  });
  // The person may wear them lower than the garment was drawn alone: look for the edge on the front, beside the button.
  const mid = COL / 2, tone = (y: number) => [0, 1, 2].map((j) => {
    const list: number[] = [];
    for (let d = 14; d < 40; d++) list.push(bottom[(y * W + mid - d) * 4 + j]!, bottom[(y * W + mid + d) * 4 + j]!);
    return list.sort((a, b) => a - b)[list.length >> 1]!;
  });
  const steps = Array.from({ length: 106 }, (_, k) => { const y = rows[0]! - 6 + k, a = tone(y - 3), b = tone(y + 3); return a.reduce((d, v, j) => d + Math.abs(v - b[j]!), 0); });
  const most = Math.max(...steps), first = steps.findIndex((s) => s > most * 0.6);
  let at = first;
  while (steps[at + 1]! > steps[at]!) at++;
  const low = Math.max(0, at - 6);
  return rows.map((y) => y + low);
}

/**
 * The upper edge of the trousers as they are worn, for each column of the sheet: it sags in front and rises to the sides. It is the curve
 * that best parts the grey top of the figure from what is below it; without that top in the picture, a level line.
 */
function waistLine(bottom: Pixels, garment: Pixels, figure: Pixels): { band: Float32Array; sides: [number, number][] } {
  const UP = 45, DOWN = 32, NEAR = 7, band = new Float32Array(W), sides: [number, number][] = [];
  for (const [c, row] of waistRows(bottom, garment).entries()) {
    const from = c * COL, mid = from + COL / 2, body = span(garment, from, from + COL, row + 14) ?? [from + 110, from + 275], half = (body[1] - body[0]) / 2;
    const columns: { u: number; sum: Float32Array }[] = [], top = row - UP - NEAR, rows = UP + DOWN + 2 * NEAR;
    const grey = [0, 1, 2].map((j) => {
      const list: number[] = [];
      for (let y = top - 14; y < top; y += 2) for (let x = mid - 60; x <= mid + 60; x += 4) { const i = (y * W + x) * 4; if (bottom[i + 3]! >= SOLID && !bare(figure, i)) list.push(bottom[i + j]!); }
      return list.length > 40 ? list.sort((a, b) => a - b)[list.length >> 1]! : -1;
    });
    if (grey[0]! >= 0) for (let x = body[0] + 8; x <= body[1] - 8; x += 4) {
      // How far from the grey top each row is, summed up from above; an arm in front is no edge.
      const sum = new Float32Array(rows + 1);
      let hidden = 0, far = 0;
      for (let n = 0; n < rows; n++) {
        const i = ((top + n) * W + x) * 4;
        if (bottom[i + 3]! < SOLID || bare(figure, i)) hidden++;
        else far = Math.min(90, Math.abs(bottom[i]! - grey[0]!) + Math.abs(bottom[i + 1]! - grey[1]!) + Math.abs(bottom[i + 2]! - grey[2]!));
        sum[n + 1] = sum[n]! + far;
      }
      if (hidden < rows / 2) columns.push({ u: (x - body[0] - half) / half, sum });
    }
    // How a waistband can lie in each view. From the side it only drops towards the front: an arm hides the middle, where a curve would show.
    const [tilts, sags] = ([[[-6, 6], [0, 14]], [[-4, 14], [0, 14]], [[0, 16], [0, 0]], [[-6, 6], [-8, 6]]] as const)[c]!;
    const rowOf = (u: number, { at, tilt, sag }: { at: number; tilt: number; sag: number }) => Math.max(NEAR, Math.min(rows - NEAR, Math.round(at + tilt * u - sag * u * u) + UP + NEAR));
    const find = (first: number, least: number) => {
      let best = { score: least, at: 0, tilt: 0, sag: 0 };
      if (columns.length > 7) for (let at = first; at <= DOWN - 14; at++) for (let tilt = tilts[0]; tilt <= tilts[1]; tilt += 2) for (let sag = sags[0]; sag <= sags[1]; sag += 2) {
        let score = 0;
        for (const { u, sum } of columns) { const n = rowOf(u, { at, tilt, sag }); score += sum[n + NEAR]! - 2 * sum[n]! + sum[n - NEAR]!; }
        score /= columns.length * NEAR;
        if (score > best.score) best = { score, at, tilt, sag };
      }
      return best;
    };
    let best = find(14 - UP, 8); // less than that is no edge at all
    // The grey top may hang over the trousers: then this was its stitched hem, a strip of nearly the same grey, and the trousers start below it.
    const lower = find(best.at + 10, Math.max(4, best.score * 0.25));
    const strip = columns.reduce((d, { u, sum }) => { const n = rowOf(u, best), m = Math.max(n + 1, rowOf(u, lower) - 2); return d + (sum[m]! - sum[n]!) / (m - n); }, 0) / Math.max(1, columns.length);
    if (lower.at > best.at && strip < 50) best = lower;
    for (let x = 0; x < COL; x++) { const u = Math.max(-1, Math.min(1, (from + x - body[0] - half) / half)); band[from + x] = row + best.at + best.tilt * u - best.sag * u * u; }
    // Where the real edge is a little lower than the curve, no grey may show between the two.
    if (best.at || best.tilt || best.sag) {
      const more = new Float32Array(COL).fill(-1);
      for (let x = Math.max(0, body[0] - from); x <= Math.min(COL - 1, body[1] - from); x++) {
        let d = 0;
        const cloth = ((Math.round(band[from + x]!) + 14) * W + from + x) * 4, off = (i: number, to: ArrayLike<number>, at = 0) => Math.abs(bottom[i]! - to[at]!) + Math.abs(bottom[i + 1]! - to[at + 1]!) + Math.abs(bottom[i + 2]! - to[at + 2]!);
        if (bottom[cloth + 3]! < SOLID || bare(figure, cloth)) continue;
        if (off(cloth, grey) > 90) for (; d < 9; d++) { // trousers nearly as grey as the top tell nothing
          const i = ((Math.round(band[from + x]!) + d) * W + from + x) * 4;
          if (bottom[i + 3]! < SOLID || bare(figure, i)) { d = -1; break; }
          if (off(i, grey) > off(i, bottom, cloth)) break;
        }
        more[x] = d;
      }
      const calm = more.map((_, x) => { const near = [...more.subarray(Math.max(0, x - 6), x + 7)].filter((d) => d >= 0).sort((a, b) => a - b); return near.length ? near[Math.floor(near.length * 0.7)]! : 0; });
      for (let x = 0; x < COL; x++) { const near = calm.subarray(Math.max(0, x - 6), x + 7); band[from + x] = band[from + x]! + near.reduce((a, b) => a + b, 0) / near.length; }
    }
    // The width of the waist, without an arm that touches it.
    const side = (step: 1 | -1) => {
      const list: number[] = [];
      for (let y = Math.round(band[step < 0 ? body[0] : body[1]]!) + 3, n = 0; n < 9; n++) {
        let x = torso(bottom, c, y + n)[step < 0 ? 0 : 1];
        while (Math.abs(x - mid) > 40 && bare(figure, ((y + n) * W + x) * 4)) x -= step;
        list.push(x - from);
      }
      return list.sort((a, b) => a - b)[4]!;
    };
    sides.push([side(-1), side(1)]);
  }
  return { band, sides };
}

type Fold = { x: number; lean: number; long: number; wide: number; deep: number };
/** Folds that rise from the waistband, unevenly, as cloth gathers: of its own for each garment and view, and the same every time. */
function foldsOf(top: Pixels, c: number, [l, r]: [number, number], loose: number): Fold[] {
  let seed = c + 1;
  for (let n = 1; n < 40; n++) seed = (Math.imul(seed, 31) + top[(Math.round(H * (0.25 + n * 0.005)) * W + c * COL + COL / 2 - 40 + n * 2) * 4]!) >>> 0;
  const next = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), seed | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  const list: Fold[] = [], mid = (l + r) / 2, half = (r - l) / 2;
  for (let x = l + 5 + next() * 12; x < r - 5; x += 9 + next() * 22) {
    const u = (x - mid) / half, big = next() ** 1.6;
    // Loose cloth gathers more; at the sides it leans outwards.
    list.push({ x, lean: u * 0.3 + (next() - 0.5) * 0.35, long: 14 + big * 42, wide: 1.5 + big * 1.6, deep: (0.05 + big * 0.13) * loose });
  }
  return list;
}

/**
 * A top tucked into trousers: flat, with the whole waistband in sight, or pulled out so that it falls over the waistband in a soft fold.
 * The edge follows the waistband, the sides round in to the waist; sleeves stay as they are, bare arms and hands are those of the figure.
 */
function tuckIn(top: Pixels, bottom: Pixels, garment: Pixels, figure: Pixels, flat: boolean): { top: Pixels; band: Float32Array } {
  const FALL = flat ? 4 : 18, GATHER = 80, TURN = flat ? 18 : 26, WIDER = flat ? 0 : 5, { band, sides } = waistLine(bottom, garment, figure), out: Pixels = new Uint8ClampedArray(top);
  for (let c = 0; c < VIEWS; c++) {
    const from = c * COL, cut = Math.ceil(Math.max(...band.subarray(from, from + COL))) + FALL + 3, start = Math.max(0, cut - GATHER), px = (x: number, y: number) => (y * W + from + x) * 4;
    // Where the sleeve ends, column by column; beside the arm as at its nearest column.
    const ends = new Int32Array(COL).fill(-1);
    for (let x = 0; x < COL; x++) {
      // From the fingers up, as long as the arm is that of the figure: a print or cream cloth has spots like skin.
      let run = 0;
      for (let y = Math.round(H * 0.68); y > start - 30; y--) {
        const i = px(x, y);
        if (!bare(figure, i)) continue;
        if (same(top, figure, i, 60)) { run = 0; ends[x] = y; } else if (++run === 4) break;
      }
    }
    // One sleeve ends at about one height: columns that cloth of the body hides further down follow the others.
    // The far arm of the three-quarter view is half hidden by the body, so it goes by the near one.
    let nearEnd = H;
    const sleeves: number[] = [];
    for (const half of c === 2 ? [[0, COL]] : [[0, COL / 2], [COL / 2, COL]]) {
      const known = [...ends.subarray(half[0], half[1])].filter((y) => y >= 0).sort((a, b) => a - b), far = c === 1 && half[0]! > 0, own = known[known.length >> 1] ?? H, usual = far ? Math.min(own, nearEnd - 4) : own; // none: a sleeve down to the fingers
      nearEnd = usual;
      sleeves.push(usual);
      for (let x = half[0]!; x < half[1]!; x++) ends[x] = ends[x]! >= 0 ? Math.max(usual - 26, Math.min(ends[x]!, usual + (far ? 3 : 14))) : usual;
    }
    const own = Int32Array.from(ends, (v, x) => {
      if (v < 0) return v;
      const around = [...ends.subarray(Math.max(0, x - 7), x + 8)].filter((n) => n >= 0).sort((a, b) => a - b);
      return around[around.length >> 1]!;
    });
    ends.set(own);
    // Beside a bare arm the cloth is the body; a long sleeve is wider than the arm.
    const NEAR = Math.max(...ends) > cut + 40 ? 8 : 2;
    const read = (y: number) => {
      const src = top.slice(px(0, y), px(0, y) + COL * 4), skin = new Uint8Array(COL), arm = new Uint8Array(COL);
      for (let x = 1; x < COL - 1; x++) if (y < H * 0.68 && bare(figure, px(x, y)) && (bare(figure, px(x - 1, y)) || bare(figure, px(x + 1, y)))) skin[x] = 1;
      // An arm has the sleeve around it: a little on the side of the body, all there is on the outside.
      for (let x = 0; x < COL; x++) if (skin[x]) {
        const l = x - 1 >= 0 && !skin[x - 1], r = x + 1 < COL && !skin[x + 1];
        arm[x] = 1;
        if (l) arm.fill(1, Math.max(0, c !== 2 && x < COL / 2 - 40 ? 0 : x - (c === 1 && x > COL / 2 ? 2 : NEAR)), x);
        if (r) arm.fill(1, x + 1, Math.min(COL, c !== 2 && x > COL / 2 + 40 ? COL : x + NEAR + 1));
      }
      const sleeve = (x: number) => arm[x]! && y < ends[x]! && src[x * 4 + 3]! > 0;
      const cloth = (x: number) => x >= 0 && x < COL && !sleeve(x) && src[x * 4 + 3]! >= SOLID && !(skin[x] && same(top, figure, px(x, y), 85)) && !(arm[x] && y >= ends[x]! && flesh(top, figure, px(x, y)));
      let l = COL, r = -1;
      // Past a gap it is not the body any more but a sleeve that hangs apart.
      const empty = (x: number) => src[x * 4 + 3]! < SOLID, mid = COL / 2;
      let first = mid, end = mid;
      while (first > 0 && !(empty(first) && empty(first - 1))) first--;
      while (end < COL - 1 && !(empty(end) && empty(end + 1))) end++;
      for (let x = first; x <= end; x++) if (cloth(x) && cloth(x + 1) && cloth(x + 2) && cloth(x + 3)) { l = Math.min(l, x); r = Math.max(r, x + 3); }
      return { src, skin, sleeve, cloth, l, r };
    };
    // The body of the top row by row, a little further down than it shows: the cloth turns under. Past the hem of a short top its last row goes on.
    type Row = { l: number; r: number; line: Float32Array; clean: Uint8Array };
    const body: Row[] = [];
    for (let y = start; y <= cut + 14; y++) {
      const { src, skin, cloth, l, r } = read(y), before = body.at(-1);
      if (r - l < 30) { if (before) body.push(before); continue; }
      const line = new Float32Array(COL * 3), clean = new Uint8Array(COL);
      for (let x = l; x <= r; x++) if (cloth(x) && ![-3, -2, -1, 1, 2, 3].some((d) => skin[x + d] && !cloth(x + d))) clean[x] = 1; // the outline of an arm is no cloth
      // Behind an arm it goes on from one side of it to the other.
      for (let x = l, last = -1; x <= r; x++) {
        if (clean[x]) { for (let j = 0; j < 3; j++) line[x * 3 + j] = src[x * 4 + j]!; last = x; continue; }
        let next = x;
        while (next <= r && !clean[next]) next++;
        const p = last < 0 ? next : last, q = next > r ? p : next;
        for (; x < next; x++) for (let j = 0; j < 3; j++) { const f = q > p ? (x - p) / (q - p) : 0; line[x * 3 + j] = src[p * 4 + j]! * (1 - f) + src[q * 4 + j]! * f; }
        x--;
      }
      body.push({ l, r, line, clean });
    }
    // Its sides as smooth lines: cloth flares gradually, a jump is a sleeve.
    const smooth = (side: "l" | "r") => {
      const middle = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1]!;
      // From the middle up and down: the first rows may end at a sleeve that hides the side.
      const half = body.length >> 1, from = middle(body.slice(Math.max(0, half - 12), half + 13).map((e) => e[side])), held: number[] = [];
      for (const step of [-1, 1]) for (let n = half, last = from; n >= 0 && n < body.length; n += step) held[n] = last += Math.max(-0.7, Math.min(0.7, body[n]![side] - last));
      return held.map((_, n) => { const near = held.slice(Math.max(0, n - 7), n + 8); return near.reduce((a, b) => a + b, 0) / near.length; });
    };
    const left = smooth("l"), right = smooth("r"), [wl, wr] = sides[c]!, waist = (wr - wl) / 2, mid = (wl + wr) / 2;
    const extra = body.length ? Math.max(0, (right[Math.min(right.length - 1, GATHER - 20)]! - left[Math.min(left.length - 1, GATHER - 20)]!) / (2 * waist) - 1) : 0;
    const folds = foldsOf(top, c, [wl, wr], Math.min(1.25, 0.7 + extra * 2) * (flat ? 0.8 : 1));
    // Between two folds the cloth hangs a little lower than where it is gathered.
    const level = Float32Array.from({ length: COL }, (_, x) => band[from + x]! + FALL - (flat ? 0 : 6) * Math.min(1, Math.abs(x - mid) / waist) ** 4);
    const edges = level.map((y, x) => {
      const pinch = folds.reduce((d, f) => Math.max(d, f.deep * 14 * Math.exp(-(((x - f.x) / 7) ** 2))), 0);
      return flat ? y : y - pinch;
    });
    const edgeAt = (x: number) => edges[Math.max(0, Math.min(COL - 1, Math.round(x)))]!;
    // From the side of the top to the side of the waist: a taper, then round under.
    const round = flat ? 0.5 : 0.3;
    const inward = (y: number, edge: number) => {
      const t = Math.max(0, Math.min(1, (y - start) / Math.max(1, edge - start))), near = Math.max(0, Math.min(1, 1 - (edge - y) / TURN));
      return round * t * t * (3 - 2 * t) + (1 - round) * (1 - Math.sqrt(1 - near * near));
    };
    for (let y = start; y < H; y++) {
      const { src, skin, sleeve } = read(y), shown = new Uint8ClampedArray(COL * 4), n = y - start;
      if (y <= cut && body[n]) {
        const soft = Math.min(1, n / 14), beside = (x: number, step: number) => [1, 2, 3, 4, 5].some((d) => skin[x + d * step] || sleeve(x + d * step));
        const ease = (raw: number, held: number, out: number, step: number) => out > 8 || (out < -2 && beside(raw, step)) ? held : raw + (held - raw) * soft;
        const sl = ease(body[n].l, left[n]!, left[n]! - body[n].l, -1), sr = ease(body[n].r, right[n]!, body[n].r - right[n]!, 1);
        const el = sl + Math.max(0, wl - 1 - WIDER - sl) * inward(y, edgeAt(wl)), er = sr - Math.max(0, sr - wr - 1 - WIDER) * inward(y, edgeAt(wr));
        let nl = el, nr = er;
        // No hairline between body and sleeve.
        for (let d = 1; d <= 4; d++) { if (sleeve(Math.floor(nl) - d)) { nl -= d + 1; break; } }
        for (let d = 1; d <= 4; d++) { if (sleeve(Math.ceil(nr) + d)) { nr += d + 1; break; } }
        for (let x = Math.max(0, Math.floor(nl)); x <= Math.min(COL - 1, Math.ceil(nr)); x++) {
          const up = edges[x]! - y, cover = Math.min(1, x - nl + 0.5, nr - x + 0.5, up + 0.5);
          if (cover <= 0) continue;
          // A fold is a dark crease with a lit bulge beside it, narrow at the waistband and lost further up; the cloth is drawn into it.
          let light = 0, pull = 0;
          for (const f of folds) {
            if (up > f.long) continue;
            const fade = (1 - up / f.long) ** 1.3 * Math.min(1, n / 20), wide = f.wide * (1 + up / 14), d = (x - f.x - f.lean * up) / wide;
            if (Math.abs(d) > 5) continue;
            const crease = Math.exp(-d * d), side = f.lean < 0 ? d : -d;
            light += f.deep * fade * (0.3 * Math.exp(-(((side - 1.9) / 1.3) ** 2)) - crease);
            pull += d * crease * wide * f.deep * fade * 4;
          }
          const turn = Math.max(0, Math.min(1, 1 - (level[x]! - y) / TURN)), under = 0.2 * Math.max(0, 1 - up / 11) ** 2;
          const row = Math.min(body.length - 1, n + Math.min(n, 10 * turn * turn)), y0 = Math.floor(row), y1 = Math.min(body.length - 1, y0 + 1), fy = row - y0;
          const at = Math.max(body[n].l, Math.min(body[n].r, sl + (x - el) / (er - el) * (sr - sl) + pull)), a = Math.floor(at), fx = at - a;
          const own = body[n], cloth = (row: Row, j: number) => {
            const p = Math.max(row.l, Math.min(row.r, a)), line = !row.clean[p] && own.clean[p] ? own.line : row.line;
            return line[p * 3 + j]! * (1 - fx) + line[Math.min(row.r, p + 1) * 3 + j]! * fx;
          };
          for (let j = 0; j < 3; j++) shown[x * 4 + j] = (cloth(body[y0]!, j) * (1 - fy) + cloth(body[y1]!, j) * fy) * (1 + light) * (1 - under) + light * 10;
          shown[x * 4 + 3] = 255 * cover;
        }
      }
      // Below the end of a sleeve, what is between the arm and the body is a scrap of the body as it was before it was gathered.
      const inner = c === 2 ? [-1, COL] : [skin.lastIndexOf(1, COL / 2), skin.indexOf(1, COL / 2)].map((x, n) => x < 0 ? (n ? COL : -1) : x);
      const scrap = (x: number) => c !== 2 && (x < COL / 2 ? inner[0]! >= 0 && x > inner[0]! && y > sleeves[0]! + 2 : inner[1]! < COL && x < inner[1]! && y > sleeves[1]! + 2);
      for (let x = 0; x < COL; x++) {
        const o = x * 4;
        if (sleeve(x) && scrap(x)) continue;
        if (sleeve(x)) { if (src[o + 3]! >= SOLID || !shown[o + 3]) shown.set(src.subarray(o, o + 4), o); }
        // The far arm of the three-quarter view is behind the body. The soft outline of an arm belongs to it.
        else if (c === 1 && x > COL / 2 && shown[o + 3]! >= SOLID) continue;
        else if (skin[x] || (figure[px(x, y) + 3]! < 250 && (skin[x - 1] || skin[x + 1] || skin[x - 2] || skin[x + 2]))) shown.set(figure.subarray(px(x, y), px(x, y) + 4), o);
      }
      if (y >= H * 0.68) shown.fill(0); // only the feet are bare down there
      out.set(shown, px(0, y));
    }
  }
  return { top: out, band };
}

/** Dress the figure. Inputs are left untouched. */
export function dress(figure: Pixels, pieces: Piece[]): Pixels {
  const get = (c: Category) => pieces.find((l) => l.category === c && l.worn);
  const tops = pieces.filter((l) => l.category === "top" && l.worn), base = tops.length > 1 ? tops.find((l) => l.base) : undefined;
  const middle = tops.length > 2 ? tops.find((l) => l.middle) : undefined, over = tops.find((l) => l !== base && l !== middle);
  // Only the inner one is tucked in.
  const stack = (hidden: boolean) => {
    const under = base && middle ? overBase(middle.worn!, base.worn!, figure, !!base.tucked, middle.short, hidden).px : base?.worn;
    return under && over ? overBase(over.worn!, under, figure, !!base?.tucked && !middle, over.short) : { px: over?.worn, sleeveless: true };
  };
  let stacked = stack(false);
  if (middle && !stacked.sleeveless) stacked = stack(true);
  const top = stacked.px;
  const coat = get("outer")?.worn, whole = get("dress")?.worn, bottom = get("bottom"), shoes = get("shoes")?.worn, socks = get("socks")?.worn;
  const shod = shoes && socks ? overSocks(shoes, socks, figure) : shoes ?? socks;
  const outer = coat && layerUp(coat, top ?? whole, figure, !whole && (!!middle || !(base ?? tops[0])?.tucked)), upper = outer ?? top;

  // From the ground up: feet, legs, then the upper half over the waist.
  let out: Pixels = new Uint8ClampedArray(figure.length);
  const into = top && !coat && !whole && !base && tops[0]!.base && tops[0]!.tucked && bottom?.worn ? tuckIn(top, bottom.worn, bottom.px, figure, tops[0]!.tucked === 2) : null;
  if (coat) paint(out, coatBack(coat, topHem(top) - 45)); // from behind the top, whose hem is not level
  const lower = whole?.slice() ?? (bottom?.long ? offShoes(bottom.worn!, figure) : (bottom?.worn ?? figure).slice());
  const hem = upper ? hemRow(upper) : 0;
  if (into) {
    for (let x = 0; x < W; x++) for (let y = 0; y < into.band[x]!; y++) lower[(y * W + x) * 4 + 3] = 0;
    dropHands(lower); // the arms come with the top
  } else if (upper) {
    // Under an open coat the legs start at the waist, otherwise just above the hem.
    const from = Math.max(0, Math.min(hem, outer ? topHem(top) : hem) - 45);
    if (!whole) lower.fill(0, 0, from * W * 4);
    if (!whole) dropHands(lower);
    const legs = lower.slice();
    trim(lower, upper, hem, coat);
    // Above the hem nothing may stand out further than the top itself; a round shirt tail leaves the hips free.
    if (!whole) for (let c = 0; c < VIEWS; c++) {
      const e = torso(upper, c, from);
      if (!outer) for (let y = from + 1; y <= hem; y++) { // a loose top is widest near its hem; a wider jump is an arm
        const row = torso(upper, c, y);
        if (e[0] - row[0] < 6) e[0] = Math.min(e[0], row[0]);
        if (row[1] - e[1] < 6) e[1] = Math.max(e[1], row[1]);
      }
      if (e[1] - e[0] > 60) for (let y = from; y < Math.min(H, hem + 170); y++) {
        const out = 2 + Math.max(0, y - hem) * 0.35; // below it they come out gradually, not in a step
        for (let x = c * COL; x < (c + 1) * COL; x++) if (x < e[0] - out || x > e[1] + out) lower[(y * W + x) * 4 + 3] = 0;
      }
    }
    if (!whole && !outer) {
      meetHem(lower, legs, upper, hem);
      dropHands(lower); // and scraps left by the cutting
    }
  }
  if (bottom?.long && !whole) {
    if (socks) putSocks(out, shod!, socks, figure);
    putFeet(out, shod ?? figure, figure, shoes ?? figure);
    wear(out, lower, 0.45);
  } else {
    if (socks) putSocks(lower, shod!, socks, figure, !!bottom || !!whole);
    if (shod) putFeet(lower, shod, figure, shoes ?? figure);
    paint(out, lower);
  }
  if (into) wear(out, into.top, 0.4);
  else if (upper) wear(out, upper, 0.45);

  for (const { category, px, worn } of pieces) if (category === "accessory") {
    if (worn) out = swapHead(out, worn, figure);
    else {
      const last = pieces.find((l) => l.category === "outer" && l.worn) ?? over;
      const hood = upper && last?.hood && onNeck(px, figure) ? hoodOf(upper, figure) : null, laid = hood ? px.slice() : px;
      if (hood) {
        wear(laid, hood, 0.6); // the shadow of the hood falls on the scarf only
        for (let i = 3; i < laid.length; i += 4) laid[i] = Math.min(px[i]!, 255 - hood[i]!);
      }
      wear(out, laid, 0.35);
    }
  }
  for (let i = 3; i < out.length; i += 4) if (out[i]! < 60) out[i] = 0; // specks left along the cuts
  return out;
}
