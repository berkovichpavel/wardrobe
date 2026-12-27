import { expect, test } from "bun:test";
import { check, history, recently, settle, waysToWear } from "./advice.ts";
import { safeListing } from "./backup.ts";
import { priceOn, sharedImage, usable } from "./ideas.ts";
import { shopUrl } from "./shops.ts";
import { clash, hasHood, type Kind } from "./types.ts";
import type { Category, Item, Trip, Wear } from "./types.ts";

const items = (["top", "top", "bottom", "dress", "shoes", "accessory", "accessory"] as Category[])
  .map((category, n) => ({ id: `i${n}`, category }) as Item);
const ids = (...sets: number[][]) => check({ outfits: sets.map((s) => ({ items: s, reason: "" })) }, items).map((o) => o.itemIds);

test("accepts a full outfit with several accessories", () => expect(ids([0, 2, 4, 5, 6])).toEqual([["i0", "i2", "i4", "i5", "i6"]]));
test("ignores unknown numbers and a second top", () => expect(ids([0, 1, 2, 99])).toEqual([["i0", "i2"]]));
test("a T-shirt and a longsleeve go together only where the stylist may do so, and the order is kept", () => {
  const closet = (["tshirt", "longsleeve", "sweater", "pants", "shirt"] as Kind[]).map((kind, n) => ({ id: `k${n}`, kind, category: kind === "pants" ? "bottom" : "top" }) as Item);
  const one = (numbers: number[], swapped: boolean, pairs: boolean) => check({ outfits: [{ items: numbers, swapped, reason: "" }] }, closet, 3, pairs)[0]!;
  expect([one([0, 1, 2, 3], true, true).itemIds, one([0, 1, 2, 3], true, true).swapped]).toEqual([["k0", "k1", "k2", "k3"], true]);
  expect(one([0, 1, 2, 3], true, false).itemIds).toEqual(["k0", "k2", "k3"]);
  expect([one([0, 2, 3], true, true).swapped, one([0, 1, 3], false, true).swapped]).toEqual([undefined, undefined]);
  expect(one([0, 4, 3], false, true).itemIds).toEqual(["k0", "k3"]);
  const chosen = [{ itemIds: ["k0", "k1", "k3"], tucked: false, reason: "а" }];
  expect(settle(chosen, [{ number: 1, good: false, items: [0, 1, 3], tucked: false, swapped: true, reason: "б" }], closet).outfits[0]!.swapped).toBe(true);
});
test("a dress is enough and does not mix with trousers", () => expect(ids([3, 2])).toEqual([["i3"]]));
test("drops incomplete and repeated outfits", () => expect(ids([0, 4], [0, 2], [2, 0])).toEqual([["i0", "i2"]]));
test("the advice knows what was worn lately", () => {
  const wear = (day: string, ...ids: string[]) => ({ id: day, day, item_ids: ids, created_at: 0 }) as Wear;
  const past = recently(items, [wear("2026-12-25", "i0", "i2"), wear("2026-12-01", "i0", "i4"), wear("2026-12-24", "gone", "i1")], "2026-12-26");
  expect([past.note(items[0]!), past.note(items[4]!), past.note(items[5]!), past.combos]).toEqual([", last worn 1 days ago", ", last worn 25 days ago", ", not worn yet", "[0, 2]"]);
});
test("a backup may only hold our own files", () => {
  const file = (name: string, type = "-rw-r--r--") => `${type}  0 me staff 10 Dec 26 01:00 ${name}`;
  const good = [file("wardrobe.sqlite"), file("files/", "drwx------"), file("files/0a-b.png")];
  expect(safeListing(good.join("\n"))).toBe(true);
  for (const bad of [file("../x.png"), file("files/../../x.png"), file("/etc/x"), file("files/a.sh"), `${file("files/a.png", "lrwxr-xr-x")} -> /etc/passwd`, file("files/a.png", "lrwxr-xr-x")]) {
    expect(safeListing([...good, bad].join("\n"))).toBe(false);
  }
  expect(safeListing(file("files/a.png"))).toBe(false);
});

test("a T-shirt goes under a sweater, two sweaters or two T-shirts do not go together", () => {
  const top = (kind: Kind) => ({ category: "top" as const, kind });
  expect(clash(top("tshirt"), top("sweater"))).toBe(false);
  expect(clash(top("sweater"), top("shirt"))).toBe(false);
  expect(clash(top("sweater"), top("sweater"))).toBe(true);
  expect(clash(top("tshirt"), top("shirt"))).toBe(true);
  expect(clash({ category: "dress", kind: "dress" }, top("tshirt"))).toBe(true);
  const extra = (kind: Kind) => ({ category: "accessory" as const, kind });
  expect(clash(extra("hat"), extra("hat"))).toBe(true);
  expect(clash(extra("hat"), extra("accessory"))).toBe(false);
  expect(clash(extra("accessory"), extra("accessory"))).toBe(false);
});

test("finds from shops: only real addresses, and the new thing takes its place in the outfit", () => {
  const thing = { name: "Кроссовки", kind: "shoes" as Kind, shop: "Shop", image: "", price: "300 zł", old_price: "", reason: "", size: " EU 43: стопа 27 см ", url: "https://shop.pl/a", outfits: [{ items: [0, 2, 4], reason: "" }, { items: [1, 2], reason: "" }, { items: [0, 2], reason: "" }, { items: [4], reason: "" }] };
  const own = items.map((i) => ({ ...i, kind: ({ top: "tshirt", bottom: "pants", dress: "dress", shoes: "shoes" } as Record<string, Kind>)[i.category!] ?? "accessory" })) as Item[];
  const [find, ...rest] = usable([thing, thing, { ...thing, url: "http://shop.pl/b" }, { ...thing, url: "https://shop.pl/c", price: "" }], own);
  expect(rest).toEqual([]);
  expect(find!.size).toBe("EU 43: стопа 27 см");
  expect(find!.item_ids.toSorted()).toEqual([own[0]!.id, own[2]!.id].toSorted()); // own shoes give way
  expect(find!.outfits.map((o) => o.itemIds.length)).toEqual([2, 2]); // a repeat and an outfit without clothes are left out
  for (const bad of ["https://localhost/x", "https://127.0.0.1/x", "https://router.local/", "https://a.pl:8080/", "file:///etc/passwd", "нет"]) expect(shopUrl(bad)).toBeNull();
  expect(sharedImage('<meta content="/i.jpg?a=1&amp;b=2" property="og:image">', "https://shop.pl/a")).toBe("https://shop.pl/i.jpg?a=1&b=2");
});

test("the price of today comes from the shop's page", () => {
  const meta = '<meta property="product:price:amount" content="299.99"><meta property="product:price:currency" content="PLN"><meta property="product:original_price:amount" content="499.99">';
  expect(priceOn(meta)).toEqual({ price: "299,99 zł", old: "499,99 zł" });
  const ld = (...p: number[]) => `<script type="application/ld+json">{"offers":[${p.map((v) => `{"price":${v},"priceCurrency":"PLN"}`)}]}</script>`;
  expect(priceOn(ld(105, 105))).toEqual({ price: "105 zł", old: null });
  expect(priceOn(ld(105, 90))).toBeNull();
  expect(priceOn(meta.replace("PLN", "EUR"))).toBeNull();
  expect(priceOn(meta.replace("PLN", "EUR"), "EUR")).toEqual({ price: "299,99 €", old: "499,99 €" });
  expect(priceOn(ld(105).replace("PLN", "EUR"), "EUR")).toEqual({ price: "105 €", old: null });
});

test("a hood is known from the words about the garment", () => {
  const thing = (name: string, note = "", traits: string | null = null) => hasHood({ name, note, traits });
  expect([thing("Серая худи"), thing("Куртка", "Hood is down"), thing("Свитер", "", "drawstring hood; warm"), thing("Куртка с капюшоном")]).toEqual([true, true, true, true]);
  expect([thing("Флиска"), thing("Куртка", "", "stand collar, no hood"), thing("Куртка", "without a hood")]).toEqual([false, false, false]);
});

test("packing learns only from trips with a review, newest first", () => {
  const trip = (city: string, end: string, review: string, packed: string[] = []) => ({ id: city, city, start: end, end, purpose: "отпуск", review, packed, info: null, created_at: 0,
    plan: { days: [{ day: end, weather: "9…15°, дождь", itemIds: [], note: "" }], extras: ["Зонт"], list: [{ title: "Бельё", rows: [{ key: "socks", name: "Носки", count: 4, why: "" }, { key: "sleep", name: "Майка", count: 1, why: "" }] }] } }) as Trip;
  const text = history([trip("Краков", "2026-10-02", "Носков не хватило", ["#socks"]), trip("Гданьск", "2026-11-02", " "), trip("Берлин", "2026-12-02", "Всё хорошо")]);
  expect([...text.matchAll(/^- \S+ (\S+),/gm)].map((m) => m[1])).toEqual(["Берлин", "Краков"]);
  expect(text).toContain("advised: socks 4, sleep 1; also Зонт");
  expect(text).toContain("not ticked as packed: sleep");
  expect(text).toContain('said afterwards: "Носков не хватило"');
});

test("what is in the laundry is not put on", () => {
  const some = items.map((i, n) => ({ ...i, laundry: n === 0 ? 1 : 0 }));
  expect(check({ outfits: [{ items: [0, 2], reason: "" }, { items: [1, 2], reason: "" }] }, some).map((o) => o.itemIds)).toEqual([["i1", "i2"]]);
});

test("a fuller wardrobe gives more ways to wear a new thing", () => {
  const tops = (n: number) => Array.from({ length: n }, () => ({ category: "top", laundry: 0 }) as Item);
  expect([5, 10, 25].map((n) => waysToWear(tops(n)))).toEqual([3, 4, 5]);
  expect(waysToWear([...tops(9), ...Array(20).fill({ category: "socks", laundry: 0 })])).toBe(3);
});

test("after a look only outfits that work better are changed", () => {
  const chosen = [{ itemIds: ["i0", "i2"], tucked: false, reason: "а" }, { itemIds: ["i1", "i2"], tucked: false, reason: "б" }];
  const look = (number: number, good: boolean, items: number[], reason = "новое") => ({ number, good, items, tucked: false, reason });
  expect(settle(chosen, [look(1, true, [3]), look(2, false, [1, 2, 4])], items)).toEqual({ changed: 1, outfits: [chosen[0]!, { itemIds: ["i1", "i2", "i4"], tucked: false, reason: "новое" }] });
  for (const bad of [look(2, false, [0, 2]), look(2, false, [4]), look(2, false, [1, 2]), look(9, false, [3]), look(2, false, [3], " ")]) expect(settle(chosen, [bad], items)).toEqual({ changed: 0, outfits: chosen });
  expect(settle(chosen, [look(2, false, [3])], items, (ids) => ids.includes("i1")).changed).toBe(0);
});
