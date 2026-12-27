/** Outfits as the user would see them: put on the figure from ready pictures, side by side, for the stylist to look at. Nothing is generated. */
import { one, pathOf } from "./db.ts";
import { readPixels, toPng } from "./images.ts";
import { COL, dress, H, W, type Pixels } from "./layers.ts";
import { hasHood, innerTop, isMiddle, type Figure, type Item } from "./types.ts";

const BACK = [220, 221, 226] as const;

/** Front views in a row on light grey. Null while there is no figure. */
export async function lineUp(outfits: { items: Item[]; tucked: boolean; swapped: boolean }[]): Promise<Uint8Array | null> {
  const sheet = one<Figure>("SELECT * FROM figures WHERE status = 'done' ORDER BY created_at DESC")?.sheet;
  if (!sheet || !outfits.length) return null;
  const read = new Map<string, Promise<Pixels>>();
  const pixels = (file: string) => { let p = read.get(file); if (!p) read.set(file, p = readPixels(pathOf(file))); return p; };
  const figure = await pixels(sheet), width = outfits.length * COL, out = new Uint8Array(width * H * 4);
  for (const [n, { items, tucked, swapped }] of outfits.entries()) {
    const px = dress(figure, await Promise.all(items.map(async (i) => ({
      category: i.category!, long: i.kind === "pants", base: i === innerTop(items, swapped), middle: isMiddle(i, items, swapped), short: i.kind === "tshirt", hood: hasHood(i), tucked, px: await pixels(i.layer!), worn: i.worn ? await pixels(i.worn) : undefined,
    }))));
    for (let y = 0; y < H; y++) for (let x = 0; x < COL; x++) {
      const from = (y * W + x) * 4, to = (y * width + n * COL + x) * 4, a = px[from + 3]! / 255;
      for (let c = 0; c < 3; c++) out[to + c] = px[from + c]! * a + BACK[c]! * (1 - a);
      out[to + 3] = 255;
    }
    await Bun.sleep(0); // dressing is heavy: let the page's requests through
  }
  return toPng(out, width, H);
}
