/** The figure stays the same in everything it wears: pictures of the dressed person are brought to its height. */
import { bare, COL, H, SOLID, topRow, VIEWS, W, type Pixels } from "./layers.ts";

/** Only large pieces: a button or a warm fold is not an arm. */
function large(mask: Uint8Array): Uint8Array {
  const kept = new Uint8Array(COL * H), seen = new Uint8Array(COL * H);
  for (let s = 0; s < mask.length; s++) if (mask[s] && !seen[s]) {
    const own = [s];
    seen[s] = 1;
    for (let k = 0; k < own.length; k++) {
      const n = own[k]!, x = n % COL;
      for (const q of [x ? n - 1 : -1, x < COL - 1 ? n + 1 : -1, n - COL, n + COL]) if (q >= 0 && q < mask.length && mask[q] && !seen[q]) { seen[q] = 1; own.push(q); }
    }
    if (own.length > 260) for (const n of own) kept[n] = 1;
  }
  return kept;
}

/** Bare arms and hands of the figure in one view, and the row where they end. */
function armsOf(figure: Pixels, c: number) {
  const top = topRow(figure, c), from = top + 270, to = Math.min(H, top + 620), arm = new Uint8Array(COL * H);
  let bottom = 0;
  for (let y = from; y < to; y++) for (let x = 0; x < COL; x++) {
    const i = (y * W + c * COL + x) * 4;
    // The outline is paler than skin: it belongs to the arm when it touches it.
    if (!bare(figure, i) && !(figure[i + 3]! > 20 && [-4, 4, -8, 8, -W * 4, W * 4].some((d) => bare(figure, i + d)) && figure[i]! - figure[i + 2]! > 8)) continue;
    arm[y * COL + x] = 1;
  }
  const whole = large(arm);
  for (let y = from; y < to; y++) { let n = 0; for (let x = 0; x < COL; x++) if (whole[y * COL + x] && figure[(y * W + c * COL + x) * 4 + 3]! >= SOLID) n++; if (n > 3) bottom = y; }
  return { arm: whole, bottom };
}

/** Pixels within `r` steps of the mask, sideways and up and down. */
function grow(mask: Uint8Array, r: number): Uint8Array {
  const row = new Uint8Array(mask.length), out = new Uint8Array(mask.length);
  for (let y = 0; y < H; y++) for (let x = 0, last = -1e9, n = y * COL; x < COL; x++) { if (mask[n + x]) { last = x; for (let k = Math.max(0, x - r); k <= x; k++) row[n + k] = 1; } else if (x - last <= r) row[n + x] = 1; }
  for (let x = 0; x < COL; x++) for (let y = 0, last = -1e9; y < H; y++) { const n = y * COL + x; if (row[n]) { last = y; for (let k = Math.max(0, y - r); k <= y; k++) out[k * COL + x] = 1; } else if (y - last <= r) out[n] = 1; }
  return out;
}

/**
 * The model draws the person a little taller or with longer arms in every picture. Bring the picture to the height at which its hands
 * end where those of the figure do: everything from the chest down is squeezed or stretched alike, clothes included.
 */
export function toHands(px: Pixels, figure: Pixels): number[] {
  const src = px.slice();
  return Array.from({ length: VIEWS }, (_, c) => {
    const own = armsOf(figure, c), zone = grow(own.arm, 44), start = topRow(figure, c) + 190;
    // Below the hem there is nothing but the hands.
    let end = 0;
    for (let y = own.bottom - 60; y < Math.min(H, own.bottom + 50); y++) { let n = 0; for (let x = 0; x < COL; x++) if (zone[y * COL + x] && px[(y * W + c * COL + x) * 4 + 3]! >= SOLID) n++; if (n > 3) end = y; }
    const off = end - own.bottom;
    if (!end || Math.abs(off) < 2 || Math.abs(off) > 48) return 0;
    const k = (end - start) / (own.bottom - start), SOFT = 40;
    let at = start;
    const rows: number[] = [];
    // Sets in gradually, and still ends at the same row.
    const steep = 1 + (k - 1) * (own.bottom - start) / (own.bottom - start - SOFT / 2);
    for (let y = start; y < H; y++) { rows[y] = at; at += 1 + (steep - 1) * Math.min(1, (y - start) / SOFT); }
    for (let y = start; y < H; y++) for (let x = c * COL; x < (c + 1) * COL; x++) {
      const f = rows[y]!, a = Math.floor(f), t = f - a, o = (y * W + x) * 4, i = (a * W + x) * 4, n = i + W * 4;
      const p = a < H ? src[i + 3]! * (1 - t) : 0, q = a + 1 < H ? src[n + 3]! * t : 0;
      for (let j = 0; j < 3; j++) px[o + j] = p + q ? ((src[i + j] ?? 0) * p + (src[n + j] ?? 0) * q) / (p + q) : 0;
      px[o + 3] = p + q;
    }
    return off;
  });
}

/** Trousers and shorts change nothing above the waist, known from the picture of the garment alone: there it is the figure itself, whatever tint the model gave it. */
export function keepAbove(px: Pixels, figure: Pixels, garment: Pixels): number[] {
  return Array.from({ length: VIEWS }, (_, c) => {
    const mid = (c + 0.5) * COL, SOFT = 6, SAFE = 8; // the two pictures differ by a few pixels
    let row = 0;
    const filled = (y: number) => { let n = 0; for (let x = mid - 30; x < mid + 30; x++) if (garment[(y * W + x) * 4 + 3]! >= SOLID) n++; return n > 20; };
    while (row < H && !filled(row)) row++;
    const waist = row < H ? Math.max(0, row - SAFE) : 0;
    for (let y = 0; y < waist; y++) for (let x = c * COL; x < (c + 1) * COL; x++) {
      const i = (y * W + x) * 4, k = Math.min(1, (waist - y) / SOFT), a = figure[i + 3]! * k, b = px[i + 3]! * (1 - k);
      for (let j = 0; j < 3; j++) px[i + j] = a + b ? (figure[i + j]! * a + px[i + j]! * b) / (a + b) : 0;
      px[i + 3] = a + b;
    }
    return waist;
  });
}
