import { expect, test } from "bun:test";
import { Glob } from "bun";
import { join } from "node:path";
import en from "./lang/en.ts";
import pl from "./lang/pl.ts";
import { count, setLanguage, tr } from "./i18n.ts";

const root = join(import.meta.dir, ".."), RUSSIAN = /[А-Яа-яЁё]/;
/** Only for the prompts, never shown. */
const UNSEEN = ["ты", "Русский"];

/** Every Russian text that can be shown: strings in the code, and texts and labels in the markup. */
export async function shown(): Promise<Set<string>> {
  const found = new Set<string>();
  for await (const f of new Glob("{src,web}/*.ts").scan(root)) if (!f.endsWith(".test.ts")) {
    const code = (await Bun.file(join(root, f)).text()).replace(/(^|[\s{(,])\/\*[\s\S]*?\*\//gm, "$1") /* not the one in "image/*" */.replace(/(^|\s)\/\/ .*$/gm, "$1");
    for (const [text] of code.matchAll(/"(?:[^"\\\n]|\\.)*"/g)) if (RUSSIAN.test(text) && !/\$\{|\\"/.test(text)) {
      const said = JSON.parse(text) as string;
      if (!UNSEEN.includes(said)) found.add(said);
    }
  }
  for await (const f of new Glob("web/*.html").scan(root)) {
    const add = (text: string | null) => { const t = text?.trim(); if (t && RUSSIAN.test(t)) found.add(t); };
    const body = (await Bun.file(join(root, f)).text()).replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)[\s\S]*?<\/\1>/g, "");
    for (const [, text] of body.matchAll(/>([^<]+)</g)) add(text!);
    for (const [, , text] of body.matchAll(/(placeholder|aria-label|title|data-t)="([^"]*)"/g)) add(text!);
  }
  return found;
}

test("every text of the site is in every language, and nothing else is", async () => {
  const texts = await shown();
  expect(texts.size).toBeGreaterThan(300);
  for (const book of [en, pl]) {
    expect([...texts].filter((t) => !book[t])).toEqual([]);
    expect(Object.keys(book).filter((t) => !texts.has(t))).toEqual([]);
  }
});
test("translations keep the places for values and have all plural forms", () => {
  const places = (t: string) => (t.match(/\{\d\}/g) ?? []).toSorted().join();
  for (const [book, forms] of [[en, 2], [pl, 3]] as const) for (const [ru, text] of Object.entries(book)) {
    expect([ru, places(text)]).toEqual([ru, places(ru)]);
    expect(RUSSIAN.test(text)).toBe(false);
    if (ru.includes("|")) expect(text.split("|").length).toBe(forms);
  }
});
test("numbers take the right form in each language", () => {
  const days = (l: "ru" | "en" | "pl") => { setLanguage(l); return [1, 3, 5, 12, 22].map((n) => count(n, "день|дня|дней")); };
  try {
    expect(days("ru")).toEqual(["1 день", "3 дня", "5 дней", "12 дней", "22 дня"]);
    expect(days("en")).toEqual(["1 day", "3 days", "5 days", "12 days", "22 days"]);
    expect(days("pl")).toEqual(["1 dzień", "3 dni", "5 dni", "12 dni", "22 dni"]);
    expect(tr("Не нашёл город «{0}»", "X")).toContain("X");
  } finally { setLanguage("ru"); }
});
