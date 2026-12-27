import { expect, test } from "bun:test";
import { pathOf } from "./db.ts";
import { contactSheet, toPng } from "./images.ts";

test("a sheet is made of any number of photos, one included", async () => {
  const file = pathOf("sheet-test.png");
  await Bun.write(file, await toPng(new Uint8Array(8 * 8 * 4).fill(200), 8, 8) as Uint8Array<ArrayBuffer>);
  const size = async (n: number) => { const d = new DataView((await contactSheet(Array(n).fill(file))).buffer as ArrayBuffer); return [d.getUint32(16), d.getUint32(20)]; };
  expect(await Promise.all([1, 2, 3].map(size))).toEqual([[720, 720], [1440, 720], [1440, 1440]]);
});
