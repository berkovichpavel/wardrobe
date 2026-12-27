import { expect, test } from "bun:test";
import { align, centre, COL, cutBlack, cutOut, darkenHook, dress, H, matchColour, pickKey, pieces, register, SPIN_FRAMES, spinStrip, toLength, W } from "./layers.ts";

type RGB = [number, number, number];
const blank = (): Uint8Array => new Uint8Array(W * H * 4);
const rect = (px: Uint8Array, x: number, y: number, w: number, h: number, [r, g, b]: RGB) => {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px.set([r, g, b, 255], (j * W + i) * 4);
  return px;
};
const at = (px: ArrayLike<number>, x: number, y: number) => Array.from({ length: 4 }, (_, i) => px[(y * W + x) * 4 + i]!);

test("backdrop becomes transparent, garment colour stays", () => {
  const px = new Uint8Array([0, 254, 1, 255, 200, 150, 20, 255]);
  cutOut(px, "green");
  expect([...px]).toEqual([0, 0, 0, 0, 200, 150, 20, 255]);
});
test("a backdrop that came out black goes, dark clothes stay", () => {
  const px = rect(rect(blank(), 0, 0, W, H, [0, 0, 0]), 100, 100, 200, 300, [25, 35, 60]);
  rect(px, 180, 200, 20, 20, [0, 0, 0]); // a black button
  expect(cutBlack(px)).toBe(true);
  expect([at(px, 50, 50)[3], at(px, 150, 150)[3], at(px, 190, 210)[3]]).toEqual([0, 255, 255]);
  expect(cutBlack(rect(blank(), 0, 0, W, H, [0, 255, 0]))).toBe(false);
});
test("green clothes get a magenta backdrop", () => {
  expect(pickKey(new Uint8Array([30, 120, 40, 255]))).toBe("magenta");
  expect(pickKey(new Uint8Array([20, 60, 44, 255]))).toBe("magenta");
  expect(pickKey(new Uint8Array([30, 40, 120, 255]))).toBe("green");
});
test("a drifted garment is centred on the body, per view", () => {
  const body = rect(rect(blank(), 100, 200, 200, 300, [128, 128, 128]), COL + 100, 200, 200, 300, [128, 128, 128]);
  const g = rect(rect(blank(), 75, 200, 220, 300, [9, 9, 200]), COL + 90, 200, 220, 300, [9, 9, 200]);
  expect(align(g, body)).toEqual([15, 0, 0, 0]);
  expect(at(g, 90, 300)[3]).toBe(255);
  expect(at(g, 89, 300)[3]).toBe(0);
});
test("an arm that crosses into the next column goes back to its own figure", () => {
  const px = blank();
  for (const x of [60, COL + 60, 2 * COL + 60]) rect(px, x, 200, 200, 300, [128, 128, 128]);
  rect(px, 3 * COL - 30, 200, 300, 300, [200, 150, 120]);
  centre(px);
  expect(at(px, 3 * COL - 1, 300)[3]).toBe(0);
  expect([at(px, 3 * COL + 41, 300)[3], at(px, 3 * COL + 42, 300)[3], at(px, 3 * COL + 341, 300)[3], at(px, 3 * COL + 342, 300)[3]]).toEqual([0, 255, 255, 0]);
});
test("frames of a full turn share one axis, head line and foot line", () => {
  const sheet = (y: number, h: number, dx: number) => [0, 1, 2, 3].reduce<Uint8Array>((px, c) => rect(px, c * COL + 100 + dx, y, 120, h, [200, 100, 50]), blank());
  const strip = spinStrip([sheet(100, 800, 0), sheet(100, 800, 25), sheet(120, 760, -10)]);
  const wide = COL * SPIN_FRAMES, seen = (n: number, x: number, y: number) => strip[(y * wide + n * COL + x) * 4 + 3]! >= 128;
  for (let n = 0; n < SPIN_FRAMES; n++) {
    expect([seen(n, COL / 2 - 55, 500), seen(n, COL / 2 + 55, 500), seen(n, COL / 2 - 70, 500), seen(n, COL / 2 + 70, 500)]).toEqual([true, true, false, false]);
    expect([seen(n, COL / 2, 96), seen(n, COL / 2, 103), seen(n, COL / 2, 896), seen(n, COL / 2, 903)]).toEqual([false, true, true, false]);
  }
});
test("a tinted garment gets the colour of its photo back", () => {
  const layer = rect(blank(), 100, 100, 200, 200, [60, 75, 62]), photo = new Uint8Array(100 * 4).fill(255);
  for (let i = 0; i < 50; i++) photo.set([66, 66, 66, 255], i * 4);
  matchColour(layer, photo);
  const [r, g, b] = at(layer, 200, 200);
  expect(Math.max(r!, g!, b!) - Math.min(r!, g!, b!)).toBeLessThan(3);
});

// A simple person: head, neck, torso with arms, legs; the same in every view.
const SKIN: RGB = [210, 160, 130], GREY: RGB = [128, 128, 128];
const every = (draw: (px: Uint8Array, x: number) => void) => { const px = blank(); for (let c = 0; c < 4; c++) draw(px, c * COL); return px; };
const head = (px: Uint8Array, x: number) => { rect(px, x + 142, 60, 100, 100, SKIN); rect(px, x + 172, 160, 40, 40, SKIN); };
const person = every((px, x) => { head(px, x); rect(px, x + 112, 200, 160, 740, GREY); });
const inTop = (colour: RGB, dx = 0) => every((px, x) => { head(px, x + dx); rect(px, x + 107 + dx, 200, 170, 300, colour); });

test("a shifted picture of the dressed person is lined up with the figure", () => {
  const px = inTop([20, 20, 200], 9);
  register(px, person);
  expect([at(px, 107, 300)[3], at(px, 106, 300)[3], at(px, 276, 300)[3], at(px, 277, 300)[3]]).toEqual([255, 0, 255, 0]);
});
test("a hat swaps the head and leaves the clothes", () => {
  const hatted = every((px, x) => { head(px, x); rect(px, x + 137, 50, 110, 50, [150, 20, 40]); rect(px, x + 112, 200, 160, 740, GREY); });
  const out = dress(person, [{ category: "top", px: blank(), worn: inTop([20, 20, 200]) }, { category: "accessory", px: blank(), worn: hatted }]);
  expect([at(out, 192, 70)[0], at(out, 192, 130)[0], at(out, 192, 300)[2]]).toEqual([150, 210, 200]);
});
test("from behind a scarf goes under a hood, and over a coat without one", () => {
  const scarf = every((px, x) => rect(px, x + 132, 170, 120, 70, [180, 40, 40]));
  const coat = every((px, x) => { head(px, x); rect(px, x + 107, 190, 170, 310, [90, 90, 95]); });
  const back = (hood: boolean) => { const out = dress(person, [{ category: "outer", px: blank(), worn: coat, hood }, { category: "accessory", px: scarf }]); return [at(out, 192, 230)[0]! > 150, at(out, 3 * COL + 192, 180)[0]! > 150, at(out, 3 * COL + 192, 230)[0]! > 150]; };
  expect([back(true), back(false)]).toEqual([[true, true, false], [true, true, true]]);
});
test("a T-shirt on its own goes into the trousers when tucked in, and hangs out otherwise", () => {
  const trousers = every((px, x) => rect(px, x + 112, 430, 160, 500, [20, 20, 25])), worn = every((px, x) => { head(px, x); rect(px, x + 112, 200, 160, 230, GREY); rect(px, x + 112, 430, 160, 500, [20, 20, 25]); });
  const shirt = every((px, x) => { head(px, x); rect(px, x + 100, 200, 184, 350, [230, 40, 40]); });
  const red = (tucked: boolean) => { const out = dress(person, [{ category: "top", px: blank(), worn: shirt, base: true, tucked }, { category: "bottom", px: trousers, worn, long: true }]); return [at(out, 192, 420)[0]! > 150, at(out, 192, 520)[0]! > 150]; };
  expect([red(true), red(false)]).toEqual([[true, false], [true, true]]);
  // Bare feet of the figure do not come along with its arms.
  const barefoot = every((px, x) => { head(px, x); rect(px, x + 112, 200, 160, 680, GREY); rect(px, x + 122, 880, 60, 70, SKIN); }), shod = every((px, x) => { head(px, x); rect(px, x + 112, 200, 160, 680, GREY); rect(px, x + 118, 880, 68, 78, [90, 40, 20]); });
  const out = dress(barefoot, [{ category: "top", px: blank(), worn: shirt, base: true, tucked: true }, { category: "bottom", px: trousers, worn: every((px, x) => rect(px, x + 112, 430, 160, 440, [20, 20, 25])), long: true }, { category: "shoes", px: blank(), worn: shod }]);
  expect(at(out, 150, 930)[0]).toBeLessThan(120);
});
test("a tucked top follows the waistband and rounds in to the waist", () => {
  // The waistband sags by 10 pixels in the middle; the shirt is 30 pixels wider than the waist on each side.
  const sag = (x: number) => Math.round(10 * (1 - ((x - 80) / 80) ** 2)), dark: RGB = [20, 20, 25];
  const legs = (px: Uint8Array, x: number) => { for (let n = 0; n < 160; n++) rect(px, x + 112 + n, 430 + sag(n), 1, 500 - sag(n), dark); };
  const worn = every((px, x) => { head(px, x); rect(px, x + 112, 200, 160, 240, GREY); legs(px, x); });
  const shirt = every((px, x) => { head(px, x); rect(px, x + 82, 200, 220, 350, [230, 40, 40]); });
  const out = dress(person, [{ category: "top", px: blank(), worn: shirt, base: true, tucked: 2 }, { category: "bottom", px: every(legs), worn, long: true }]);
  const loose = dress(person, [{ category: "top", px: blank(), worn: shirt, base: true, tucked: 1 }, { category: "bottom", px: every(legs), worn, long: true }]);
  const edge = (x: number, px = out) => { let y = 400; while (at(px, x, y)[0]! > 100) y++; return y; };
  const width = (y: number) => { let n = 0; for (let x = 0; x < COL; x++) if (at(out, x, y)[0]! > 100 && at(out, x, y)[3]! > 128) n++; return n; };
  expect(edge(192) - edge(125)).toBeGreaterThan(4);
  expect(edge(192)).toBeLessThan(447); // flat: the waistband shows
  expect(edge(192, loose) - edge(192)).toBeGreaterThan(9); // pulled out it hangs lower
  expect(width(432)).toBeLessThan(180);
  expect(width(380)).toBeGreaterThan(205);
  for (let y = 425; y < 460; y++) expect(at(out, 192, y)[2]).not.toBe(GREY[2]); // nothing of the grey top is left between them
});
test("without trousers socks go over the grey leggings up to their edge", () => {
  const legged = every((px, x) => { head(px, x); rect(px, x + 112, 200, 160, 680, GREY); rect(px, x + 132, 880, 120, 70, SKIN); });
  const socks = every((px, x) => { head(px, x); rect(px, x + 112, 200, 160, 620, GREY); rect(px, x + 132, 820, 120, 130, [245, 245, 245]); });
  const out = dress(legged, [{ category: "socks", px: blank(), worn: socks }]);
  expect([at(out, 192, 850)[2], at(out, 192, 700)[2]]).toEqual([245, 128]);
});
test("shoes come with the feet and leave the legs alone", () => {
  const legs = (px: Uint8Array, x: number) => { head(px, x); rect(px, x + 112, 200, 160, 680, GREY); };
  const barefoot = every((px, x) => { legs(px, x); rect(px, x + 122, 880, 60, 70, SKIN); });
  const shod = every((px, x) => { legs(px, x); rect(px, x + 118, 890, 80, 60, [10, 90, 50]); });
  const out = dress(barefoot, [{ category: "shoes", px: blank(), worn: shod }]);
  expect([at(out, 150, 920)[1], at(out, 150, 700)[1], at(out, 192, 300)[1]]).toEqual([90, 128, 128]);
});
const BEIGE: RGB = [205, 170, 140]; // close to SKIN on purpose
test("beige trousers go over the shoes, and nothing of the figure shows beside them", () => {
  const legs = (px: Uint8Array, x: number) => { head(px, x); rect(px, x + 112, 200, 160, 680, GREY); };
  const barefoot = every((px, x) => { legs(px, x); rect(px, x + 122, 880, 60, 70, SKIN); });
  const shod = every((px, x) => { legs(px, x); rect(px, x + 118, 890, 80, 60, [10, 90, 50]); });
  const trousers = every((px, x) => { head(px, x); rect(px, x + 112, 200, 160, 260, GREY); rect(px, x + 142, 460, 100, 450, BEIGE); });
  const out = dress(barefoot, [{ category: "bottom", px: blank(), worn: trousers, long: true }, { category: "top", px: blank(), worn: inTop([20, 20, 200]) }, { category: "shoes", px: blank(), worn: shod }]);
  const colour = (x: number, y: number) => at(out, x, y).slice(0, 3);
  expect([colour(192, 700), colour(150, 905)]).toEqual([BEIGE, BEIGE]);
  expect(at(out, 150, 935)[0]).toBe(10);
  expect(at(out, 120, 700)[3]).toBe(0);
});
test("a beige coat opens on the top under it, or on a white T-shirt", () => {
  const coat = every((px, x) => { head(px, x); rect(px, x + 107, 200, 170, 300, BEIGE); rect(px, x + 172, 200, 40, 300, [255, 0, 255]); });
  const alone = dress(person, [{ category: "outer", px: blank(), worn: coat }]);
  const over = dress(person, [{ category: "outer", px: blank(), worn: coat }, { category: "top", px: blank(), worn: inTop([20, 160, 20]) }]);
  expect([at(alone, 192, 280)[1]! > 200, at(over, 192, 280)[1], at(over, 140, 280)[1], at(over, 140, 420)[1]]).toEqual([true, 160, BEIGE[1], BEIGE[1]]);
});
test("below the top an open coat shows the trousers", () => {
  const long = (colour: RGB, height: number) => every((px, x) => { head(px, x); rect(px, x + 107, 200, 170, height, colour); });
  const coat = long(BEIGE, 500);
  for (let c = 0; c < 2; c++) rect(coat, c * COL + 172, 200, 40, 500, [255, 0, 255]);
  const trousers = every((px, x) => rect(px, x + 122, 450, 140, 460, [30, 40, 90]));
  const out = dress(person, [{ category: "outer", px: blank(), worn: coat }, { category: "top", px: blank(), worn: inTop([20, 160, 20]) }, { category: "bottom", px: blank(), worn: trousers, long: true }]);
  expect([at(out, 192, 400)[1], at(out, 192, 600)[2], at(out, 3 * COL + 192, 600)[1]]).toEqual([160, expect.any(Number), BEIGE[1]]);
  expect(at(out, 192, 600)[1]).toBeLessThan(60);
});
test("below the crotch both legs are still seen through an open coat", () => {
  const coat = every((px, x) => { head(px, x); rect(px, x + 107, 200, 170, 500, BEIGE); });
  rect(coat, 172, 200, 40, 500, [255, 0, 255]);
  const trousers = every((px, x) => { rect(px, x + 122, 450, 140, 90, [30, 40, 90]); rect(px, x + 122, 540, 62, 370, [30, 40, 90]); rect(px, x + 200, 540, 62, 370, [30, 40, 90]); });
  const out = dress(person, [{ category: "outer", px: blank(), worn: coat }, { category: "top", px: blank(), worn: inTop([20, 160, 20]) }, { category: "bottom", px: blank(), worn: trousers, long: true }]);
  const blue = (x: number, y: number) => { const [r, , b, a] = at(out, x, y); return a === 255 && b! > r! + 15; };
  expect([blue(177, 600), blue(206, 600), blue(192, 600), at(out, 192, 600)[3]]).toEqual([true, true, false, 255]);
});
test("a jacket that hangs lower in front leaves no gap above the shirt under it", () => {
  const jacket = every((px, x) => { head(px, x); rect(px, x + 107, 200, 170, 250, [10, 10, 10]); });
  rect(jacket, 172, 200, 40, 250, [255, 0, 255]);
  for (const x of [145, 212]) rect(jacket, x, 450, 27, 20, [10, 10, 10]);
  const out = dress(person, [{ category: "outer", px: blank(), worn: jacket }, { category: "top", px: blank(), worn: inTop([120, 150, 220]) }]);
  for (const x of [120, 192, 264]) for (const y of [454, 461, 466, 475]) { const [r, , b, a] = at(out, x, y); expect([a, b! - r! > 25]).toEqual([255, true]); }
});
test("a hoodie longer than the jacket shows below it, its sleeves do not", () => {
  const jacket = every((px, x) => { head(px, x); rect(px, x + 107, 200, 170, 250, [10, 10, 10]); });
  const hoodie = every((px, x) => { head(px, x); rect(px, x + 107, 200, 170, 300, [200, 150, 20]); rect(px, x + 40, 200, 40, 300, [200, 150, 20]); });
  const out = dress(person, [{ category: "outer", px: blank(), worn: jacket }, { category: "top", px: blank(), worn: hoodie }]);
  expect(at(out, 192, 490).slice(0, 2)).toEqual([200, 150]);
  expect([at(out, 192, 350)[0], at(out, 60, 400)[3]]).toEqual([10, 0]);
});
test("a mustard hoodie beside an arm is not taken for skin", () => {
  const side = 2 * COL, figure = person.slice();
  rect(figure, side + 180, 300, 30, 250, SKIN);
  const jacket = every((px, x) => { head(px, x); rect(px, x + 107, 200, 170, 250, [10, 10, 10]); });
  const hoodie = every((px, x) => { head(px, x); rect(px, x + 107, 200, 170, 300, [215, 164, 28]); });
  const out = dress(figure, [{ category: "outer", px: blank(), worn: jacket }, { category: "top", px: blank(), worn: hoodie }]);
  for (const x of [130, 170, 176, 214, 220, 250]) expect(at(out, side + x, 485)[2]).toBeLessThan(40);
});
test("trousers fall on a technical shoe that gives way to the real one", () => {
  const legs = (px: Uint8Array, x: number) => { head(px, x); rect(px, x + 112, 200, 160, 680, GREY); };
  const shod = every((px, x) => { legs(px, x); rect(px, x + 118, 890, 80, 60, [10, 90, 50]); });
  const trousers = every((px, x) => { head(px, x); rect(px, x + 118, 890, 80, 60, [255, 0, 255]); rect(px, x + 122, 450, 70, 460, BEIGE); });
  const out = dress(every((px, x) => { legs(px, x); rect(px, x + 122, 880, 60, 70, SKIN); }), [{ category: "bottom", px: blank(), worn: trousers, long: true }, { category: "shoes", px: blank(), worn: shod }]);
  expect(at(out, 150, 700).slice(0, 3)).toEqual(BEIGE);
  expect(at(out, 150, 940)[0]).toBeLessThan(20);
});
test("a sheet of hangers is cut into one picture per column", () => {
  const px = rect(rect(blank(), 50, 60, 200, 500, BEIGE), COL + 30, 60, 300, 800, GREY);
  expect(pieces(px).map((p) => p && [p.w, p.h])).toEqual([[200, 500], [300, 800], null, null]);
});
test("a sleeve that reaches into the next column stays with its own garment", () => {
  const px = rect(rect(blank(), 60, 100, 200, 600, [20, 20, 20]), COL - 40, 100, 420, 300, [240, 240, 240]);
  const cut = pieces(px);
  expect([cut[0]!.w, cut[1]!.w, cut[1]!.h, cut[2]]).toEqual([200, 420, 300, null]);
});
test("only the steel hook gets darker, not the wood", () => {
  const w = 100, h = 100, px = new Uint8Array(w * h * 4);
  px.set([180, 180, 180, 255], (5 * w + 50) * 4);
  px.set([220, 180, 130, 255], (10 * w + 50) * 4);
  darkenHook(px, w, h);
  expect([px[(5 * w + 50) * 4], px[(10 * w + 50) * 4]]).toEqual([90, 220]);
});
test("an open jacket throws no shadow where there is no jacket", () => {
  const jacket = every((px, x) => { head(px, x); rect(px, x + 107, 200, 170, 250, [10, 10, 10]); });
  for (let c = 0; c < 2; c++) rect(jacket, c * COL + 162, 200, 60, 250, [255, 0, 255]);
  const out = dress(person, [{ category: "outer", px: blank(), worn: jacket }, { category: "top", px: blank(), worn: inTop([120, 150, 220]) }]);
  const blue = (x: number, y: number) => at(out, x, y)[2]!;
  expect(Math.abs(blue(192, 440) - blue(192, 456))).toBeLessThan(6);
  expect(blue(192, 456) - blue(125, 456)).toBeGreaterThan(30);
});
test("the hem of the technical T-shirt leaves no line, and the jacket keeps its corners", () => {
  const jacket = every((px, x) => { head(px, x); rect(px, x + 107, 200, 170, 250, [10, 10, 10]); });
  for (let c = 0; c < 2; c++) { rect(jacket, c * COL + 162, 200, 60, 247, [255, 0, 255]); rect(jacket, c * COL + 162, 447, 60, 3, [70, 40, 70]); }
  const out = dress(person, [{ category: "outer", px: blank(), worn: jacket }, { category: "top", px: blank(), worn: inTop([120, 150, 220]) }]);
  expect(at(out, 192, 448)[2]).toBeGreaterThan(200);
  expect(at(out, 158, 447)[0]).toBeLessThan(20);
});

test("a T-shirt under a sweater shows in its neck and below its hem, not through the cloth", () => {
  const WHITE: RGB = [235, 235, 235], WARM: RGB = [150, 144, 132];
  const tee = every((px, x) => { head(px, x); rect(px, x + 107, 200, 170, 320, WHITE); });
  const sweater = every((px, x) => { head(px, x); rect(px, x + 107, 195, 170, 305, WARM); rect(px, x + 172, 160, 40, 80, SKIN); });
  const both = [{ category: "top" as const, px: tee, worn: tee, base: true }, { category: "top" as const, px: sweater, worn: sweater }];
  const out = dress(person, both);
  expect(at(out, 192, 220)[0]).toBeGreaterThan(200);
  expect(at(out, 192, 220)[2]).toBeGreaterThan(200); // white, no longer skin
  expect(at(out, 192, 180).slice(0, 3)).toEqual(SKIN);
  expect(at(out, 192, 350).slice(0, 3)).toEqual(WARM);
  expect(at(out, 130, 215).slice(0, 3)).toEqual(WARM);
  expect(at(out, 192, 512)[0]).toBeGreaterThan(130); // its tail, in the shadow of the sweater
  expect(at(out, 192, 512)[0]! - at(out, 192, 512)[2]!).toBe(0);
  expect(dress(person, both.toReversed())).toEqual(out);
});

test("a longsleeve under a vest has its sleeves, and its body does not stick out at the sides", () => {
  const NAVY: RGB = [25, 35, 70], WOOL: RGB = [212, 205, 190], arms = (px: Uint8Array, x: number) => { rect(px, x + 60, 230, 30, 360, SKIN); rect(px, x + 294, 230, 30, 360, SKIN); };
  const me = every((px, x) => { head(px, x); rect(px, x + 112, 200, 160, 740, GREY); arms(px, x); });
  const shirt = every((px, x) => { head(px, x); rect(px, x + 100, 200, 184, 340, NAVY); rect(px, x + 55, 215, 40, 330, NAVY); rect(px, x + 289, 215, 40, 330, NAVY); rect(px, x + 60, 545, 30, 45, SKIN); rect(px, x + 294, 545, 30, 45, SKIN); });
  const vest = every((px, x) => { head(px, x); arms(px, x); rect(px, x + 110, 200, 164, 320, WOOL); rect(px, x + 176, 200, 32, 60, SKIN); });
  const out = dress(me, [{ category: "top", px: shirt, worn: shirt, base: true }, { category: "top", px: vest, worn: vest }]);
  const near = (x: number, y: number, c: RGB) => expect(Math.max(...at(out, x, y).slice(0, 3).map((v, j) => Math.abs(v - c[j]!)))).toBeLessThan(40);
  near(75, 400, NAVY);
  near(310, 400, NAVY);
  near(75, 570, SKIN);
  near(192, 235, NAVY);
  near(192, 400, WOOL);
  expect(at(out, 104, 450)[3]).toBe(0);
});
test("a longsleeve under a T-shirt with wide sleeves comes out of them, and does not stand out above their hems", () => {
  const NAVY: RGB = [25, 35, 70], WHITE: RGB = [225, 226, 228], arms = (px: Uint8Array, x: number) => { rect(px, x + 60, 230, 30, 360, SKIN); rect(px, x + 294, 230, 30, 360, SKIN); };
  const me = every((px, x) => { head(px, x); rect(px, x + 112, 200, 160, 740, GREY); arms(px, x); });
  const long = every((px, x) => { head(px, x); rect(px, x + 100, 200, 184, 340, NAVY); rect(px, x + 40, 215, 60, 330, NAVY); rect(px, x + 284, 215, 60, 330, NAVY); rect(px, x + 60, 545, 30, 45, SKIN); rect(px, x + 294, 545, 30, 45, SKIN); });
  const tee = every((px, x) => { head(px, x); arms(px, x); rect(px, x + 105, 200, 174, 330, WHITE); rect(px, x + 50, 210, 60, 190, WHITE); rect(px, x + 274, 210, 60, 190, WHITE); });
  const out = dress(me, [{ category: "top", px: long, worn: long, base: true }, { category: "top", px: tee, worn: tee, short: true }]);
  const near = (x: number, y: number, c: RGB) => expect(Math.max(...at(out, x, y).slice(0, 3).map((v, j) => Math.abs(v - c[j]!)))).toBeLessThan(40);
  near(75, 300, WHITE);
  near(75, 480, NAVY);
  near(310, 480, NAVY);
  near(75, 570, SKIN);
  near(192, 400, WHITE);
  expect([at(out, 44, 300)[3], at(out, 340, 300)[3]]).toEqual([0, 0]);
});
test("a sweater goes over a T-shirt and a longsleeve, and the order of these shows below its hem", () => {
  const RED: RGB = [190, 40, 40], WHITE: RGB = [235, 235, 235], WOOL: RGB = [150, 144, 132];
  const made = (colour: RGB, hem: number) => every((px, x) => { head(px, x); rect(px, x + 107, 200, 170, hem - 200, colour); });
  const tee = made(WHITE, 540), long = made(RED, 520), wool = made(WOOL, 490);
  const on = (longInside: boolean) => dress(person, [{ category: "top", px: wool, worn: wool }, { category: "top", px: tee, worn: tee, base: !longInside, middle: longInside }, { category: "top", px: long, worn: long, base: longInside, middle: !longInside }]);
  const usual = on(false), swapped = on(true);
  expect(at(usual, 192, 350).slice(0, 3)).toEqual(WOOL);
  const red = (px: Uint8Array | Uint8ClampedArray, y: number) => px[(y * W + 192) * 4]! - px[(y * W + 192) * 4 + 1]! > 60;
  expect([red(usual, 510), red(usual, 532), red(swapped, 510)]).toEqual([true, false, false]);
});
test("two garments drawn so close that they touch are still parted", () => {
  const px = rect(rect(rect(blank(), 60, 100, 300, 500, [20, 20, 20]), COL + 30, 100, 300, 500, [240, 240, 240]), 350, 300, 80, 6, [90, 90, 90]);
  const cut = pieces(px);
  expect([!!cut[0], !!cut[1], cut[2], cut[3]]).toEqual([true, true, null, null]);
});
test("on a hanger a garment gets the length it has on the figure, and the hanger stays", () => {
  const layer = rect(blank(), 90, 200, 200, 200, [20, 20, 20]), w = 220, h = 700, px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (y < 120 ? Math.abs(x - 110) < 5 : x > 5 && x < 215) px.set([20, 20, 20, 255], (y * w + x) * 4);
  const out = toLength(layer, { px, w, h }, false);
  expect(out.h - 120).toBeGreaterThan(355); // drawn 580 long, really about 1.44 × 200, never shortened by more than a third
  expect(out.h - 120).toBeLessThan(400);
  expect(out.px[(60 * out.w + Math.round(out.w / 2 - w / 2 + 110)) * 4 + 3]).toBe(255);
  expect(out.w).toBeGreaterThan(w); // it was squeezed into its column
  // On the person it ends higher than in the picture of the garment alone: that decides.
  const worn = rect(blank(), 100, 100, 184, 300, [90, 90, 90]);
  expect(toLength(rect(blank(), 100, 200, 184, 330, [90, 90, 90]), { px, w, h }, false, worn).h).toBeLessThan(toLength(rect(blank(), 100, 200, 184, 330, [90, 90, 90]), { px, w, h }, false).h);
});
