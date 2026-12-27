import { expect, test } from "bun:test";
import { checklist, lacking, readInfo, type Judged, type Lesson, type TripInfo } from "./packing.ts";

const info: TripInfo = { stay: "hotel", bag: "cabin", ride: "plane", wash: false, abroad: "Испания" };
const calm: Judged = { sport: 0, spf: "none", perfume: true };
const week = (high: number, days = 7) => Array<number>(days).fill(high);
const counts = (i: Partial<TripInfo>, highs: number[], j: Partial<Judged> = {}, lessons: Lesson[] = []) =>
  Object.fromEntries(checklist({ ...info, ...i }, highs, { ...calm, ...j }, lessons, ["residence", "lenses"]).flatMap((s) => s.rows.map((r) => [r.key, r.count])));

test("a T-shirt lasts a day in the heat and two days when it is cool", () => {
  expect(counts({}, week(27))).toMatchObject({ underwear: 8, socks: 8, shirts: 7, sleep: 1 });
  expect(counts({}, week(12))).toMatchObject({ underwear: 8, socks: 8, shirts: 4, sleep: 1 });
});
test("T-shirts are counted by the advice, not by what is in the closet", () => {
  const list = (highs: number[], days: boolean[], sport = 0) => checklist(info, highs, { ...calm, sport }, [], [], { days, owned: 3 });
  const shirts = (...a: Parameters<typeof list>) => list(...a).flatMap((s) => s.rows).find((r) => r.key === "shirts");
  const all = (n: number, on: boolean) => Array<boolean>(n).fill(on);
  expect(shirts(week(6, 8), all(8, false))).toBeUndefined();
  expect(shirts(week(6, 8), [false, true, false, false, true, true, true, true])).toMatchObject({ count: 3, why: "на 5 дней; в остальные дни майка под верх не нужна; в прохладу одна на два дня; майки из образов входят в это число" });
  expect(shirts(week(6, 4), all(4, false), 2)).toMatchObject({ count: 2, why: "на спорт (2); в остальные дни майка под верх не нужна" });
  expect(shirts(week(30, 14), all(14, true))!.count).toBe(14);
  expect(lacking(list(week(30, 14), all(14, true)), 3)).toMatchObject({ name: "Базовые майки, 11 шт." });
  expect(lacking(list(week(6, 8), all(8, false)), 0)).toBeNull();
  expect(lacking(list(week(6, 8), all(8, true)), 4)).toBeNull();
});
test("training needs a clean set and lenses", () => {
  expect(counts({}, week(12), { sport: 2 })).toMatchObject({ underwear: 10, socks: 10, shirts: 6, lenses: 1 });
  expect(counts({}, week(12)).lenses).toBeUndefined();
});
test("a residence card and lenses are only for those who asked for them", () => {
  const keys = checklist({ ...info }, week(12), { ...calm, sport: 2 }, [{ key: "lenses", delta: 1, why: "" }]).flatMap((s) => s.rows.map((r) => r.key));
  expect(keys).toContain("passport");
  expect(keys).not.toContain("residence");
  expect(keys).not.toContain("lenses");
});
test("with washing a long trip needs no more than five days of clothes", () => expect(counts({ wash: true }, week(27, 20))).toMatchObject({ underwear: 6, shirts: 5 }));
test("shower gel only where nobody gives it", () => {
  expect((["hotel", "friends", "flat", "hostel"] as const).map((stay) => counts({ stay }, week(20)).gel)).toEqual([undefined, undefined, 1, 1]);
});
test("passport and first aid only abroad", () => {
  const home = counts({ abroad: "" }, week(20));
  expect([home.passport, home.charcoal, home.residence]).toEqual([undefined, undefined, 1]);
  expect(counts({}, week(20))).toMatchObject({ passport: 1, charcoal: 1, thermometer: 1 });
});
test("razor from five days, trimmer from three weeks", () => {
  const at = (n: number) => { const c = counts({}, week(20, n)); return [c.razor, c.trimmer]; };
  expect([at(4), at(5), at(20), at(21)]).toEqual([[undefined, undefined], [1, undefined], [1, undefined], [1, 1]]);
});
test("nothing for the night on a day trip", () => {
  const day = counts({}, week(20, 1));
  expect([day.underwear, day.sleep, day.toothbrush, day.phone]).toEqual([undefined, undefined, undefined, 1]);
});
test("reviews correct the numbers a little, but never leave the essentials at home", () => {
  const lesson = (key: string, delta: number): Lesson => ({ key, delta, why: "не хватило" });
  expect(counts({}, week(12), {}, [lesson("socks", 2), lesson("shirts", -1), lesson("headphones", -1), lesson("gel", 1)])).toMatchObject({ socks: 10, shirts: 3, gel: 1 });
  const wild = counts({}, week(12, 2), {}, [lesson("underwear", -99), lesson("passport", -1), lesson("headphones", -1), lesson("phone", 5), lesson("rocket", 1)]);
  expect([wild.underwear, wild.passport, wild.headphones, wild.phone, wild.rocket]).toEqual([1, 1, undefined, 1, undefined]);
});
test("the form has to be answered", () => {
  expect(readInfo({ stay: "flat", bag: "backpack", ride: "train", wash: "yes" })).toEqual({ stay: "flat", bag: "backpack", ride: "train", wash: true });
  expect(() => readInfo({ stay: "toString", bag: "backpack", ride: "train" })).toThrow("где живёшь");
});
