import { afterAll, beforeEach, expect, test } from "bun:test";
import { run } from "./db.ts";
import { language, setLanguage } from "./i18n.ts";
import { adopt, choose, chosen, inLanguage, portions, said, sign, textsOf } from "./translate.ts";
import type { Item, Trip } from "./types.ts";

afterAll(() => setLanguage("ru"));
beforeEach(() => { run("DELETE FROM texts"); run("DELETE FROM meta"); setLanguage("ru"); });

const item = { id: "a", name: "Синяя худи", about: "Мягкая", verdict: null } as Item;
const trip = { id: "t", city: "Гданьск", purpose: "", info: null, plan: { days: [{ day: "2027-01-01", weather: "снег", itemIds: ["a"], note: "" }], extras: ["Зонт"], whys: { Зонт: "дождь" },
  list: [{ title: "Техника", rows: [{ key: "phone", name: "Телефон", count: 1, why: "" }] }] } } as unknown as Trip;
const made = { items: [item], styles: [], ideas: [], trips: [trip] };

test("an old wardrobe is Russian and needs no translation; a new one has no language yet", () => {
  adopt({ items: [], styles: [], ideas: [], trips: [] });
  expect(chosen()).toBeNull();
  adopt(made);
  expect([chosen(), language(), inLanguage(made).missing]).toEqual(["ru", "ru", 0]);
});
test("a wardrobe that comes in several languages asks for the choice", () => {
  sign("en", "Coat");
  adopt(made);
  expect(chosen()).toBeNull();
});
test("each language is translated once, and going back is free", () => {
  adopt(made);
  choose("en");
  expect(inLanguage(made).missing).toBe(textsOf(made).length);
  run("INSERT INTO texts SELECT 'en', source, 'EN ' || source FROM texts WHERE lang = 'ru'");
  const { made: english, missing } = inLanguage(made);
  expect([missing, english.items[0]!.name, said("Синяя худи")]).toEqual([0, "EN Синяя худи", "EN Синяя худи"]);
  choose("ru");
  expect(inLanguage(made)).toMatchObject({ missing: 0, made: { items: [{ name: "Синяя худи" }] } });
});
test("what is made after a switch needs a translation into the other language only", () => {
  adopt(made);
  choose("pl");
  sign("pl", "Czapka");
  const cap = { ...made, items: [{ ...item, name: "Czapka", about: null }], trips: [] };
  expect(inLanguage(cap).missing).toBe(0);
  choose("ru");
  expect(inLanguage(cap).missing).toBe(1);
});
test("a packed trip keeps its ticks: extras go by their first name, the checklist by its keys", () => {
  adopt(made);
  choose("en");
  run("INSERT INTO texts VALUES ('en', 'Зонт', 'Umbrella')");
  const { plan } = inLanguage(made).made.trips[0]!;
  expect([plan.extras, plan.names, plan.list![0]!.title, plan.list![0]!.rows[0]!.name]).toEqual([["Зонт"], { Зонт: "Umbrella" }, "Electronics", "Phone"]);
});
test("texts are sent in parts, none is lost", () => {
  const texts = Array.from({ length: 150 }, (_, n) => `${n} ${"x".repeat(60)}`), parts = portions(texts);
  expect(parts.flat()).toEqual(texts);
  expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(70);
  expect(portions([])).toEqual([]);
});
