/** Where the user lives and what only they pack. Kept with their data, never in the code: see settings.example.json. */
import { join } from "node:path";
import { DATA } from "./db.ts";
import { tr } from "./i18n.ts";

export type Settings = {
  /** City for the weather until another one is typed in. */ city: string;
  /** In English, for the search in shops. */ country: string;
  /** Two letters; trips to other countries need a passport and a first-aid kit. */ code: string;
  /** Three letters, as in PLN. */ currency: string;
  /** What to ask shop sites for, as in pl. */ language: string;
  /** Who the clothes are for, in a few words, as in "a man". */ about: string;
  /** Optional rows of the packing list, see "own" in packing.ts. */ packing: string[];
};
export const DEFAULTS: Settings = { city: "", country: "Poland", code: "PL", currency: "PLN", language: "pl", about: "", packing: [] };

/** Fields of the right type; anything else falls back to the default. */
export function readSettings(input: unknown): Settings {
  const given = (typeof input === "object" && input ? input : {}) as Record<string, unknown>, out = { ...DEFAULTS };
  for (const key of ["city", "country", "code", "currency", "language", "about"] as const) if (typeof given[key] === "string") out[key] = given[key].trim();
  if (Array.isArray(given.packing)) out.packing = given.packing.filter((k) => typeof k === "string");
  out.code = out.code.toUpperCase();
  if (!/^[A-Za-z]{3}$/.test(out.currency)) out.currency = DEFAULTS.currency;
  out.currency = out.currency.toUpperCase();
  return out;
}

/** Read every time, so that an edit works at once. */
export async function settings(): Promise<Settings> {
  const file = Bun.file(join(DATA, "settings.json"));
  if (!await file.exists()) return DEFAULTS;
  return readSettings(await file.json().catch(() => { throw new Error(tr("Не могу прочитать data/settings.json: проверь запятые и кавычки")); }));
}

/** The rules for the prompts: the user's own version in data/rules/, or else the one that comes with the app. Read every time, so that an edit works at once. */
export async function rulesFrom(name: (typeof RULES)[number]): Promise<string> {
  const own = Bun.file(join(DATA, "rules", name));
  return (await (await own.exists() ? own : Bun.file(join(import.meta.dir, name))).text()).trim();
}
export const RULES = ["stylist.md", "adviser.md", "packer.md"] as const;

/** Habits for packing in the user's own words, or "" when they wrote none. */
export async function habits(): Promise<string> {
  const file = Bun.file(join(DATA, "packer.md"));
  return await file.exists() ? (await file.text()).trim() : "";
}
