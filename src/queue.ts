/** Works through everything marked "queued": the figure first, then garments, then finished looks. */
import { unlink } from "node:fs/promises";
import { syncAlbum } from "./album.ts";
import { generate } from "./chatgpt.ts";
import { all, one, pathOf, run } from "./db.ts";
import { contactSheet, flatten, readPixels, toPng } from "./images.ts";
import { align, centre, cleanLegs, COL, cutBlack, cutOut, darkenHook, defringe, dress, garmentOnly, H, hemsOf, markLining, matchColour, onHead, pickKey, pieces, register, roundSocks, SPIN_FRAMES, spinStrip, toLength, W, type Key, type Pixels } from "./layers.ts";
import { keepAbove, toHands } from "./body.ts";
import { placeHeads, withHead, zoomHeads } from "./heads.ts";
import { figurePrompt, hangPrompt, headsPrompt, layerPrompt, layerSchema, liningOf, lookPrompt, newHeadPrompt, spinPrompts, stylesPrompt, stylesSchema, wornPrompt, type Part } from "./prompts.ts";
import { hasHood, innerTop, isMiddle, isKind, KINDS, type Figure, type Item, type Kind, type Look, type Style } from "./types.ts";
import { language, tr } from "./i18n.ts";
import { sign } from "./translate.ts";

const PARALLEL = 3;
/** Told about every garment that has just been drawn. */
export const on = { ready: (_id: string) => {} };
let busy = 0;

export const drop = (...files: (string | null | undefined)[]) =>
  Promise.all(files.map((f) => f && unlink(pathOf(f)).catch(() => {})));

/** Generated sheet -> transparent RGBA. */
async function cutSheet(png: Uint8Array, key: Key) {
  const tmp = `${crypto.randomUUID()}.png`;
  await Bun.write(pathOf(tmp), png);
  try {
    const px = await readPixels(pathOf(tmp));
    if (!cutBlack(px)) {
      cutOut(px, key);
      defringe(px, key);
    }
    return px;
  } finally { await drop(tmp); }
}

async function save(bytes: Uint8Array) {
  const file = `${crypto.randomUUID()}.png`;
  await Bun.write(pathOf(file), bytes);
  return file;
}

async function makeFigure(f: Figure) {
  const faces = JSON.parse(f.faces as unknown as string) as string[];
  const { png } = await generate(figurePrompt(!!f.back, faces.length, f.note), [f.front, f.back, ...faces].filter((p) => p !== null).map(pathOf));
  const px = await cutSheet(png, "green");
  centre(px);
  const file = await save(await toPng(px));
  if (!run("UPDATE figures SET status = 'done', sheet = ? WHERE id = ?", file, f.id)) await drop(file);
}

async function makeItem(i: Item, sheet: string) {
  const photo = await readPixels(pathOf(i.photo), 128, 128), figure = await readPixels(pathOf(sheet));
  const key = pickKey(photo), more = [i.fit, i.back].filter((f) => f !== null);
  // Whatever is ready is saved at once, so a failure later does not cost another generation.
  const fits = "AND status = 'running' AND EXISTS (SELECT 1 FROM figures WHERE sheet = ?)";
  const lang = language(); // it may be changed while this is being drawn
  let item = i;
  if (!item.layer) {
    const { png, message } = await generate(layerPrompt(key, i.kind, !!i.fit, !!i.back, i.note), [sheet, i.photo, ...more].map(pathOf), layerSchema);
    const answer = JSON.parse(message) as { kind: Kind; name: string };
    // The shelf the user picked wins over the model's guess.
    const kind = one<Item>("SELECT * FROM items WHERE id = ?", i.id)?.kind ?? answer.kind;
    if (!isKind(kind)) throw new Error(tr("Не удалось понять, что это за вещь"));
    const { category } = KINDS[kind];
    const px = await cutSheet(png, key);
    matchColour(px, photo);
    if (category !== "accessory") align(px, figure);
    const file = await save(await toPng(px));
    if (!run(`UPDATE items SET layer = ?, kind = ?, category = ?, name = CASE name WHEN '' THEN ? ELSE name END WHERE id = ? ${fits}`, file, kind, category, answer.name.slice(0, 80), i.id, sheet)) return void await drop(file);
    sign(lang, answer.name.slice(0, 80));
    item = { ...i, layer: file, kind, category };
  }

  const c = item.category;
  const part: Part | null = c === "top" ? "upper" : c === "outer" ? "outer" : c === "dress" ? "whole" : c === "shoes" ? "feet" : c === "socks" ? "socks"
    : c === "bottom" ? item.kind === "pants" ? "long" : "lower"
    : c === "accessory" && (item.kind === "hat" || onHead(await readPixels(pathOf(item.layer!)), figure)) ? "head" : null;
  let worn = "";
  if (part) {
    const { png } = await generate(wornPrompt(key, part, !!i.fit, !!i.back, i.note), [sheet, i.photo, ...(part === "long" ? [item.layer!] : []), ...more].map(pathOf));
    const px = await cutSheet(png, key);
    register(px, figure);
    if (part === "upper" || part === "outer") toHands(px, figure);
    if (part === "outer" || part === "long") markLining(px, liningOf(key));
    if (part !== "head" && part !== "feet") {
      // The figure has leggings where shorts leave the calves bare: below the hem there is only skin.
      const cloth = garmentOnly(px, figure), hems = part === "lower" ? hemsOf(await readPixels(pathOf(item.layer!))) : null;
      matchColour(px, photo, hems ? (i) => Math.floor(i / 4 / W) <= hems[Math.floor(i / 4 % W / COL)]! + 4 && cloth(i) : cloth);
      if (hems) cleanLegs(px, hems.map((y) => y + 6));
    }
    if (part === "lower" || part === "long") keepAbove(px, figure, await readPixels(pathOf(item.layer!)));
    if (part === "socks") roundSocks(px, figure);
    worn = await save(await toPng(px));
  }
  if (!run(`UPDATE items SET status = 'done', worn = ? WHERE id = ? ${fits}`, worn, i.id, sheet)) return void await drop(worn);
  on.ready(i.id);
}

/** A hat was drawn with the hair under it, so the haircut does not go over it. */
const hatted = (items: Item[]) => items.some((i) => i.category === "accessory" && i.worn);

/** Backdrop that no garment of the outfit clashes with. */
async function outfitKey(photos: string[]): Promise<Key> {
  const keys = await Promise.all(photos.map(async (p) => pickKey(await readPixels(pathOf(p), 128, 128))));
  return keys.includes("magenta") ? "magenta" : "green";
}

async function makeLook(l: Look, sheet: string) {
  const items = (JSON.parse(l.item_ids as unknown as string) as string[])
    .map((id) => one<Item>("SELECT * FROM items WHERE id = ? AND status = 'done'", id)).filter((i) => i !== null);
  if (!items.length) throw new Error(tr("Вещи из этого образа удалены"));
  const layers = await Promise.all(items.map(async (i) => ({
    category: i.category!, long: i.kind === "pants", base: i === innerTop(items, !!l.swapped), middle: isMiddle(i, items, !!l.swapped), short: i.kind === "tshirt", hood: hasHood(i), tucked: l.tucked, px: await readPixels(pathOf(i.layer!)), worn: i.worn ? await readPixels(pathOf(i.worn)) : undefined,
  })));
  // The image tool takes five references: the collage and up to four photos. More photos go into one.
  let photos = items.map((i) => i.photo), extra: string | null = null;
  if (photos.length > 4) photos = [extra = await save(await contactSheet(photos.map(pathOf)))];
  const figure = await readPixels(pathOf(sheet));
  let dressed = dress(figure, layers);
  const styled = l.style && one<Style>("SELECT * FROM styles WHERE id = ?", l.style)?.sheet;
  if (styled && !hatted(items)) dressed = withHead(dressed, await readPixels(pathOf(styled)), figure);
  const collage = await save(await toPng(dressed as Uint8Array));
  try {
    const key = await outfitKey(items.map((i) => i.photo));
    const { png } = await generate(lookPrompt(items.length, key, l.tucked === 2), [collage, ...photos].map(pathOf));
    const px = await cutSheet(png, key);
    centre(px);
    const file = await save(await toPng(px));
    if (!run("UPDATE looks SET status = 'done', file = ? WHERE id = ?", file, l.id)) await drop(file);
  } finally { await drop(collage, extra); }
}

async function makeSpin(l: Look) {
  const photos = (JSON.parse(l.item_ids as unknown as string) as string[])
    .map((id) => one<Item>("SELECT * FROM items WHERE id = ?", id)?.photo).filter((p) => p !== undefined);
  const key = await outfitKey(photos);
  const reference = await save(await flatten(pathOf(l.file!)));
  let sheets;
  try {
    sheets = await Promise.all(spinPrompts(key).map(async (p) => cutSheet((await generate(p, [pathOf(reference)])).png, key)));
  } finally { await drop(reference); }
  const file = await save(await toPng(spinStrip(sheets), COL * SPIN_FRAMES, H));
  if (!run("UPDATE looks SET spin_status = 'done', spin = ? WHERE id = ?", file, l.id)) await drop(file);
}

const photosOf = (s: Style) => JSON.parse(s.photos as unknown as string) as string[];
/** The latest real head, if it was renewed after the figure was made. */
const ownHead = () => one<Style>("SELECT * FROM styles WHERE photos IS NOT NULL AND sheet IS NOT NULL ORDER BY created_at DESC");
/** Close-ups of the head as it is now. */
export function facesNow(): string[] {
  const own = ownHead(), f = one<Figure>("SELECT * FROM figures ORDER BY created_at DESC");
  return own ? photosOf(own) : f ? JSON.parse(f.faces as unknown as string) as string[] : [];
}

/** Four portraits with different haircuts and beards, and what the barber thinks of them. */
async function makeStyles(f: Figure) {
  const base = await save(await toPng(zoomHeads(await readPixels(pathOf(ownHead()?.sheet ?? f.sheet!))))), faces = facesNow();
  const kept = all<Style>("SELECT * FROM styles WHERE sheet IS NOT NULL AND photos IS NULL"); // tried on: these stay
  try {
    const lang = language();
    const { png, message } = await generate(stylesPrompt(faces.length, f.style_wish, kept.map((s) => s.name)), [base, ...faces].map(pathOf), stylesSchema);
    const answer = JSON.parse(message) as { styles: { name: string; reason: string }[]; best: number };
    const tmp = await save(png);
    const px = await readPixels(pathOf(tmp)).finally(() => drop(tmp));
    const SIDE = H / 2, left = (W / 2 - SIDE) / 2, made: string[] = [];
    for (let n = 0; n < 4; n++) {
      const cell = new Uint8Array(SIDE * SIDE * 4), x0 = (n % 2) * W / 2 + left, y0 = Math.floor(n / 2) * SIDE;
      for (let y = 0; y < SIDE; y++) cell.set(px.subarray(((y0 + y) * W + x0) * 4, ((y0 + y) * W + x0 + SIDE) * 4), y * SIDE * 4);
      made.push(await save(await toPng(cell, SIDE, SIDE)));
    }
    if (!run("UPDATE figures SET style_status = 'done' WHERE id = ?", f.id)) return void await drop(...made);
    // Earlier suggestions that were never tried on make room for the new ones.
    const stale = all<Style>("SELECT * FROM styles WHERE sheet IS NULL AND photos IS NULL AND (status IS NULL OR status = 'failed')");
    for (const s of stale) run("DELETE FROM styles WHERE id = ?", s.id);
    await drop(...stale.map((s) => s.face));
    for (const [n, s] of answer.styles.entries()) {
      run("INSERT INTO styles (id, name, reason, best, face, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        crypto.randomUUID(), s.name.slice(0, 80), s.reason.slice(0, 300), n === answer.best && !kept.some((s) => s.best) ? 1 : 0, made[n]!, Date.now() + n);
      sign(lang, s.name.slice(0, 80), s.reason.slice(0, 300));
    }
  } finally { await drop(base); }
}

/** The chosen haircut, or the real new head, from all sides, on the figure. It is put on at once: that is what was asked for. */
async function makeHead(s: Style, f: Figure) {
  const figure = await readPixels(pathOf(f.sheet!)), base = await save(await toPng(zoomHeads(figure))), faces = s.photos ? photosOf(s) : facesNow();
  try {
    const { png } = await (s.photos ? generate(newHeadPrompt(faces.length), [base, ...faces].map(pathOf)) : generate(headsPrompt(faces.length), [base, s.face, ...faces].map(pathOf)));
    const placed = placeHeads(figure, await cutSheet(png, "green")), file = await save(await toPng(placed.sheet as unknown as Uint8Array)), large = await save(await toPng(placed.large));
    if (!run("UPDATE styles SET status = 'done', sheet = ?, large = ? WHERE id = ? AND EXISTS (SELECT 1 FROM figures WHERE sheet = ?)", file, large, s.id, f.sheet)) return void await drop(file, large);
    await drop(s.sheet, s.large); // it was drawn again
    run("UPDATE figures SET style_id = ? WHERE id = ?", s.id, f.id);
  } finally { await drop(base); }
}

async function makeHung(items: Item[]) {
  const photos = items.map((i) => i.photo), key = await outfitKey(photos);
  const cut = pieces(await cutSheet((await generate(hangPrompt(items.length, key), photos.map(pathOf))).png, key));
  if (items.some((_, n) => !cut[n])) throw new Error(tr("Не все вещи получились на вешалках. Попробуй ещё раз."));
  for (const [n, i] of items.entries()) {
    const { px, w, h } = toLength(await readPixels(pathOf(i.layer!)), cut[n]!, i.category === "bottom", i.worn ? await readPixels(pathOf(i.worn)) : undefined);
    darkenHook(px, w, h);
    const file = await save(await toPng(px, w, h));
    if (run("UPDATE items SET hang_status = 'done', hung = ? WHERE id = ?", file, i.id)) await drop(i.hung);
    else await drop(file);
  }
}

type Job = { table: "figures" | "items" | "looks" | "styles"; prefix?: "spin_" | "hang_" | "style_"; ids: string[]; slots: number; work: () => Promise<void> };

function next(): Job | null {
  const figure = one<Figure>("SELECT * FROM figures ORDER BY created_at DESC");
  if (figure?.status === "queued") return { table: "figures", ids: [figure.id], slots: 1, work: () => makeFigure(figure) };
  const hang = all<Item>("SELECT * FROM items WHERE hang_status = 'queued' ORDER BY created_at LIMIT 4");
  if (hang.length) return { table: "items", prefix: "hang_", ids: hang.map((i) => i.id), slots: 1, work: () => makeHung(hang) };
  if (figure?.status !== "done") return null; // garments are fitted to the figure, so they wait for it
  if (figure.style_status === "queued") return { table: "figures", prefix: "style_", ids: [figure.id], slots: 1, work: () => makeStyles(figure) };
  const style = one<Style>("SELECT * FROM styles WHERE status = 'queued' ORDER BY created_at");
  if (style) return { table: "styles", ids: [style.id], slots: 1, work: () => makeHead(style, figure) };
  const item = one<Item>("SELECT * FROM items WHERE status = 'queued' ORDER BY created_at");
  if (item) return { table: "items", ids: [item.id], slots: 1, work: () => makeItem(item, figure.sheet!) };
  const look = one<Look>("SELECT * FROM looks WHERE status = 'queued' ORDER BY created_at");
  if (look) return { table: "looks", ids: [look.id], slots: 1, work: () => makeLook(look, figure.sheet!) };
  const spin = one<Look>("SELECT * FROM looks WHERE spin_status = 'queued' ORDER BY created_at");
  if (spin) return { table: "looks", prefix: "spin_", ids: [spin.id], slots: 3, work: () => makeSpin(spin) };
  return null;
}

export function pump(): void {
  while (busy < PARALLEL) {
    const job = next();
    if (!job || busy + job.slots > PARALLEL) return;
    busy += job.slots;
    const status = `${job.prefix ?? ""}status`, error = `${job.prefix ?? ""}error`;
    run(`UPDATE ${job.table} SET ${status} = 'running', ${error} = NULL WHERE id IN (SELECT value FROM json_each(?))`, JSON.stringify(job.ids));
    job.work()
      .catch((e: Error) => {
        console.error(job.table, e.message);
        run(`UPDATE ${job.table} SET ${status} = 'failed', ${error} = ? WHERE id IN (SELECT value FROM json_each(?)) AND ${status} = 'running'`, e.message, JSON.stringify(job.ids));
      })
      .finally(() => { busy -= job.slots; void syncAlbum(); pump(); });
  }
}

/** New photo of me: everything fitted to the old figure is made again. */
export async function replaceFigure(front: string, back: string | null, faces: string[], note: string) {
  const old = all<Figure>("SELECT * FROM figures");
  const looks = all<Look>("SELECT * FROM looks");
  const items = all<Item>("SELECT * FROM items"), styles = all<Style>("SELECT * FROM styles");
  run("DELETE FROM figures");
  run("DELETE FROM looks");
  run("DELETE FROM styles");
  run("UPDATE items SET status = 'queued', layer = NULL, worn = NULL, error = NULL");
  run("INSERT INTO figures (id, front, back, faces, note, status, created_at) VALUES (?, ?, ?, ?, ?, 'queued', ?)",
    crypto.randomUUID(), front, back, JSON.stringify(faces), note, Date.now());
  await drop(...old.flatMap((f) => [f.front, f.back, f.sheet, ...JSON.parse(f.faces as unknown as string) as string[]]), ...looks.flatMap((l) => [l.file, l.spin]), ...items.flatMap((i) => [i.layer, i.worn]), ...styles.flatMap((s) => [s.face, s.sheet, s.large, ...(s.photos ? photosOf(s) : [])]));
  pump();
}
