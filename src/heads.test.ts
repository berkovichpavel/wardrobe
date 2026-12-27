import { expect, test } from "bun:test";
import { keepAbove, toHands } from "./body.ts";
import { enlarge, NEAR, overlayHead, ROWS } from "./closeup.ts";
import { placeHeads, withHead, zoomHeads } from "./heads.ts";
import { COL, H, W } from "./layers.ts";

type RGB = [number, number, number];
const SKIN: RGB = [210, 160, 130], GREY: RGB = [150, 150, 150], RED: RGB = [180, 30, 30], HAIR: RGB = [60, 40, 25];
const rect = (px: Uint8Array, x: number, y: number, w: number, h: number, c: RGB) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px.set([...c, 255], (j * W + i) * 4); };
const every = (draw: (px: Uint8Array, x: number) => void) => { const px = new Uint8Array(W * H * 4); for (let c = 0; c < 4; c++) draw(px, c * COL); return px; };
const at = (px: ArrayLike<number>, x: number, y: number) => [0, 1, 2].map((j) => px[(y * W + x) * 4 + j]!);
const near = (a: number[], b: number[]) => expect(Math.max(...a.map((v, j) => Math.abs(v - b[j]!)))).toBeLessThan(6);
const person = every((px, x) => { rect(px, x + 142, 50, 100, 120, SKIN); rect(px, x + 162, 170, 60, 45, SKIN); rect(px, x + 102, 210, 180, 730, GREY); });

test("heads that come back unchanged change nothing", () => {
  const big = zoomHeads(person);
  for (let i = 0; i < big.length; i += 4) if (big[i]! < 60 && big[i + 1]! > 200) big.fill(0, i, i + 4); // cut out the green
  const { sheet: out } = placeHeads(person, big);
  for (const [x, y] of [[192, 100], [COL + 192, 190], [192, 400], [2 * COL + 192, 230]] as const) near(at(out, x, y), at(person, x, y));
  expect(out[(20 * W + 192) * 4 + 3]).toBe(0);
});
test("a new haircut goes over any clothes, and their collar stays in front of it", () => {
  const styled = person.slice(), dressed = person.slice();
  for (let c = 0; c < 4; c++) {
    rect(styled, c * COL + 142, 50, 100, 30, HAIR);
    rect(dressed, c * COL + 98, 205, 188, 330, RED);
    rect(dressed, c * COL + 140, 185, 25, 25, RED); // one side of a stand-up collar
  }
  const out = withHead(dressed, styled, person);
  near(at(out, 192, 60), HAIR);
  near(at(out, 192, 120), SKIN);
  near(at(out, 152, 197), RED);
  near(at(out, 192, 400), RED);
});

test("hands drawn too low come back to where those of the figure are, and the clothes with them", () => {
  const dressed = (hand: number, hem: number) => every((px, x) => { rect(px, x + 142, 50, 100, 165, SKIN); rect(px, x + 102, 210, 180, hem - 210, RED); rect(px, x + 60, 330, 36, hand - 330, SKIN); rect(px, x + 290, 330, 36, hand - 330, SKIN); });
  const figure = every((px, x) => { rect(px, x + 142, 50, 100, 165, SKIN); rect(px, x + 102, 210, 180, 730, GREY); rect(px, x + 60, 330, 36, 300, SKIN); rect(px, x + 290, 330, 36, 300, SKIN); });
  const low = dressed(660, 560), same = dressed(630, 560);
  expect(toHands(low, figure)).toEqual([30, 30, 30, 30]);
  const alpha = (px: Uint8Array, x: number, y: number) => px[(y * W + x) * 4 + 3]!;
  expect([alpha(low, 75, 626) > 200, alpha(low, 75, 634)]).toEqual([true, 0]);
  expect([alpha(low, 192, 530) > 200, alpha(low, 192, 552)]).toEqual([true, 0]);
  expect(toHands(same, figure)).toEqual([0, 0, 0, 0]);
});

test("shorts leave everything above the waist as it is on the figure", () => {
  const px = person.slice();
  for (let i = 0; i < px.length; i += 4) if (px[i + 3]) px[i + 2] = Math.min(255, px[i + 2]! + 18); // a tint all over
  const shorts = every((out, x) => rect(out, x + 98, 500, 188, 200, GREY)); // grey on grey
  for (let c = 0; c < 4; c++) rect(px, c * COL + 98, 500, 188, 200, RED);
  for (const row of keepAbove(px, person, shorts)) expect(row).toBe(492);
  expect(at(px, 192, 300)).toEqual(GREY);
  near(at(px, 192, 600), RED);
});

test("from near the large head lies exactly over the small one, behind a collar", () => {
  const big = zoomHeads(person), seen = new Uint8Array(W * H), dressed = person.slice();
  for (let i = 0; i < big.length; i += 4) if (big[i]! < 60 && big[i + 1]! > 200) big.fill(0, i, i + 4);
  for (let c = 0; c < 4; c++) { rect(dressed, c * COL + 98, 205, 188, 330, RED); rect(dressed, c * COL + 140, 185, 25, 25, RED); }
  const { sheet, large } = placeHeads(person, big);
  withHead(dressed, sheet, person, seen);
  for (let i = 0; i < large.length; i += 4) if (large[i + 3]) large.set(HAIR, i); // to tell the two apart
  const view = enlarge(dressed, 1), point = (x: number, y: number) => { const i = ((y * NEAR + 1) * COL * NEAR + x * NEAR + 1) * 4; return [0, 1, 2].map((j) => view[i + j]!); };
  expect(view.length).toBe(COL * NEAR * ROWS * NEAR * 4);
  near(point(192, 100), SKIN);
  near(point(192, 400), RED);
  overlayHead(view, large, person, seen, 1);
  for (const [x, y] of [[192, 100], [145, 53], [239, 53], [145, 165]] as const) near(point(x, y), HAIR); // up to its corners
  near(point(152, 197), RED);
  near(point(192, 400), RED);
  expect(view[((40 * NEAR) * COL * NEAR + 192 * NEAR) * 4 + 3]).toBe(0);
});
