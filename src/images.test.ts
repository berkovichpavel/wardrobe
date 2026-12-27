import { expect, test } from "bun:test";
import { pathOf } from "./db.ts";
import { contactSheet, readPixels, toJpeg, toPng } from "./images.ts";

test("a sheet is made of any number of photos, one included", async () => {
  const file = pathOf("sheet-test.png");
  await Bun.write(file, await toPng(new Uint8Array(8 * 8 * 4).fill(200), 8, 8) as Uint8Array<ArrayBuffer>);
  const size = async (n: number) => { const d = new DataView((await contactSheet(Array(n).fill(file))).buffer as ArrayBuffer); return [d.getUint32(16), d.getUint32(20)]; };
  expect(await Promise.all([1, 2, 3].map(size))).toEqual([[720, 720], [1440, 720], [1440, 1440]]);
});

test("a photo from an iPhone becomes a JPEG", async () => {
  const jpeg = await toJpeg(await Bun.file(new URL("./sample.heic", import.meta.url)).bytes()), file = pathOf("heic-test.jpg");
  expect([jpeg[0], jpeg[1]]).toEqual([0xff, 0xd8]);
  await Bun.write(file, jpeg as Uint8Array<ArrayBuffer>);
  // Red on the left, blue on the right: every tile is in its place.
  const px = await readPixels(file, 4, 4);
  expect(px[0]! > 180 && px[2]! < 80).toBe(true);
  expect(px[12]! < 80 && px[14]! > 180).toBe(true);
});
