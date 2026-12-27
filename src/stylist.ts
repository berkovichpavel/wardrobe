/** What the advice knows: the rules of a stylist, and what every garment looks like. */
import { unlink } from "node:fs/promises";
import { ask } from "./chatgpt.ts";
import { one, pathOf, run } from "./db.ts";
import { contactSheet } from "./images.ts";
import type { Item } from "./types.ts";
import { IN_ENGLISH, language } from "./i18n.ts";
import { rulesFrom } from "./settings.ts";
import { sign } from "./translate.ts";

export const rules = async () => `The rules you work by:\n<rules>\n${await rulesFrom("stylist.md")}\n</rules>`;

const text = { type: "string" };
const FIELDS = {
  number: { type: "integer" },
  colours: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "hex", "share"], properties: { name: text, hex: text, share: { type: "integer" } } } },
  undertone: { type: "string", enum: ["warm", "cool", "neutral"] },
  pattern: text, texture: text, shape: text, style: text,
  formality: { type: "integer" }, warmth: { type: "integer" },
  role: { type: "string", enum: ["base", "accent", "statement"] },
  pairs: text, avoid: text, about: text,
};
const schema = { type: "object", additionalProperties: false, required: ["garments"],
  properties: { garments: { type: "array", items: { type: "object", additionalProperties: false, required: Object.keys(FIELDS), properties: FIELDS } } } };
export type Seen = { number: number; colours: { name: string; hex: string; share: number }[]; undertone: string; pattern: string; texture: string; shape: string;
  style: string; formality: number; warmth: number; role: string; pairs: string; avoid: string; about: string };

const within = (n: number) => Math.min(5, Math.max(1, Math.round(n)));
/** One line for the prompts. */
export const traits = (s: Seen) => [
  s.colours.slice(0, 5).map((c) => `${c.name}${/^#[0-9a-f]{6}$/i.test(c.hex) ? ` ${c.hex}` : ""} ${c.share}%`).join(", "),
  s.undertone, `pattern: ${s.pattern || "none"}`, `texture: ${s.texture}`, `shape: ${s.shape}`, `style: ${s.style}`,
  `formality ${within(s.formality)}/5`, `warmth ${within(s.warmth)}/5`, s.role,
  ...(s.pairs ? [`goes with: ${s.pairs}`] : []), ...(s.avoid ? [`avoid: ${s.avoid}`] : []),
].join("; ").replace(/\s+/g, " ").slice(0, 1000);

const SHEET = 4, BATCH = 12;
const PLACES = ["top left", "top right", "bottom left", "bottom right"];
const prompt = (items: Item[], how: string) => `You are a stylist making an inventory of a wardrobe. Look at the attached photos and describe every garment, so that outfits can be put together from your words alone. Run no commands.
${how}
The images are sheets with up to four photos each, read left to right, then down. A sheet with one photo shows only that one, a sheet with two shows them side by side.
${items.map((i, n) => `${n}. sheet ${Math.floor(n / SHEET) + 1}, ${PLACES[n % SHEET]}: ${JSON.stringify(i.name)}${i.note ? `. Known about it: ${JSON.stringify(i.note.slice(0, 500))}` : ""}${i.traits ? `. Described earlier, keep every fact that is right: ${JSON.stringify(i.traits)}` : ""}`).join("\n")}
Describe only the garment that is named, not other clothes, the person, the bed or the floor. Allow for yellow or dim room light: give the colour of the cloth itself.
"colours": up to 4, largest first, "share" in percent of the garment. "pattern": what is printed, knitted or written, how large and how loud, and where; "none" if plain. "texture": material, thickness, matt or shiny. "shape": cut, looseness and length. "style": two or three words such as sporty, workwear, smart casual. "formality": 1 for sport to 5 for a suit. "warmth": 1 for a thin summer thing to 5 for a winter coat. "role": statement if it draws the eye first, accent if it adds a note, base if it stays in the background.
"pairs": which colours, shapes and textures suit this very garment, by the rules above, up to 20 words. "avoid": what spoils it, up to 12 words. "about": the garment for its owner in ${IN_ENGLISH[language()]}, up to 30 words: what it is, exact colour, material, cut and length, pattern, role in an outfit; plain words, no praise.
Short plain English phrases everywhere but in "about". One answer per number, all ${items.length} numbers.`;

let learning: Promise<unknown> = Promise.resolve();

/** The garments with their descriptions. Each one is looked at once, in one question for all that are new. */
export async function learn(items: Item[]): Promise<Item[]> {
  const look = async () => {
    const read = (i: Item) => one<{ traits: string | null }>("SELECT traits FROM items WHERE id = ?", i.id)?.traits ?? null;
    const words = (i: Item) => one<{ about: string | null }>("SELECT about FROM items WHERE id = ?", i.id)?.about ?? null;
    const all = items.filter((i) => !read(i) || words(i) === null).map((i) => ({ ...i, traits: read(i) }));
    const describe = async (fresh: Item[]) => {
      const sheets: string[] = [], lang = language();
      try {
        for (let n = 0; n < fresh.length; n += SHEET) {
          const file = pathOf(`${crypto.randomUUID()}.png`);
          sheets.push(file);
          await Bun.write(file, await contactSheet(await Promise.all(fresh.slice(n, n + SHEET).map(async (i) => pathOf(i.layer && !await Bun.file(pathOf(i.photo)).exists() ? i.layer : i.photo)))) as Uint8Array<ArrayBuffer>);
        }
        const { garments } = await ask<{ garments: Seen[] }>(prompt(fresh, await rules()), schema, { images: sheets, timeout: 100_000 });
        for (const g of garments) if (fresh[g.number]) {
          sign(lang, g.about.trim().slice(0, 400));
          run("UPDATE items SET traits = ?, about = coalesce(about, ?) WHERE id = ?", traits(g), g.about.trim().slice(0, 400), fresh[g.number]!.id);
        }
      } catch (e) {
        console.error("traits", (e as Error).message); // names alone still give some advice
      } finally { await Promise.all(sheets.map((f) => unlink(f).catch(() => {}))); }
    };
    await Promise.all(Array.from({ length: Math.ceil(all.length / BATCH) }, (_, n) => describe(all.slice(n * BATCH, (n + 1) * BATCH))));
    return items.map((i) => ({ ...i, traits: read(i), about: words(i) }));
  };
  const mine = learning.then(look);
  learning = mine.catch(() => {});
  return mine;
}
