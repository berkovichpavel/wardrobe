import { expect, test } from "bun:test";
import { where } from "./ideas.ts";
import { byName, POPULAR } from "./catalog.ts";
import { frontPage, readShops, shopIcon, shopName, shopOf } from "./shops.ts";
import { DEFAULTS } from "./settings.ts";
import type { Shop } from "./types.ts";

const shops: Shop[] = [["Zara", "https://www.zara.com/pl/", 0], ["Select Shop", "https://selectshop.pl/", 1], ["Nike", "https://www.nike.com/pl/", 1]]
  .map(([name, url, open], n) => ({ id: `s${n}`, name, url, open, created_at: n }) as Shop);

test("any link leads to the front page of the shop, with the country", () => {
  expect(readShops("https://www.zara.com/pl/pl/koszula-p123.html?v1=5, http://bershka.com\nwww.nike.com/pl/w/buty").pages)
    .toEqual(["https://www.zara.com/pl/pl/", "https://bershka.com/", "https://www.nike.com/pl/"]);
  expect(readShops("Zara https://localhost/ https://192.168.0.1/ javascript:alert(1)")).toEqual({ pages: [], names: ["Zara"], bad: ["https://localhost/", "https://192.168.0.1/", "javascript:alert(1)"] });
});
test("shops can be named, with links among them", () => {
  expect(readShops("Pull & Bear, sizeer; https://8a.pl/buty\nDr. Martens, , &")).toEqual({ pages: ["https://8a.pl/"], names: ["Pull & Bear", "sizeer", "Dr. Martens"], bad: [] });
  const known = POPULAR.PL!.flatMap((s) => s.shops);
  expect(byName("pull & bear", known)?.name).toBe("Pull&Bear");
  expect(byName("Pull", known)).toBeUndefined();
});
test("popular shops are front pages, each one once", () => {
  for (const sets of Object.values(POPULAR)) {
    const known = sets.flatMap((s) => s.shops);
    for (const s of known) { expect(frontPage(s.url)).toBe(s.url); expect(known.filter((k) => shopOf(k.url, [s]))).toEqual([s]); }
    for (const s of sets) expect(s.shops.length).toBeLessThanOrEqual(20);
  }
});
test("a product page is matched to its shop, and look-alikes are not", () => {
  expect(shopOf("https://selectshop.pl/szorty", shops)?.name).toBe("Select Shop");
  expect(shopOf("https://shop.nike.com/x", shops)?.name).toBe("Nike");
  expect(shopOf("https://notnike.com/x", shops)).toBeUndefined();
});
test("a shop gets a readable name", () => {
  expect(shopName("https://www.nike.com/pl/", '<meta property="og:site_name" content="Nike.com"/>')).toBe("Nike");
  expect(shopName("https://sklep.sizeer.com/", "")).toBe("Sizeer");
  expect(shopName("https://www.next.co.uk/", "")).toBe("Next");
  expect(shopName("https://a.pl/", '<meta content="Marks &amp; Spencer" property="og:site_name">')).toBe("Marks & Spencer");
});
test("the logo is taken from the page, sharp but not huge", () => {
  const page = "https://a.pl/pl/";
  expect(shopIcon('<link rel="shortcut icon" href="/f.ico"><link rel="icon" sizes="512x512" href="/512.png"><link sizes=192x192 rel=icon href=/192.png>', page)).toBe("https://a.pl/192.png");
  expect(shopIcon(`<link rel='icon' href='//cdn.a.pl/f.png?a=1&amp;b=2'>`, page)).toBe("https://cdn.a.pl/f.png?a=1&b=2");
  expect(shopIcon('<link rel="mask-icon" href="/m.svg"><link rel="stylesheet" href="/icon.css"><link rel="icon" href="data:image/png;base64,AA"><link rel="icon" href="https://localhost/x.png">', page)).toBe("");
});
test("the search is told about every shop, and works without any", () => {
  for (const s of shops) expect(where(shops, DEFAULTS)).toContain(s.url);
  expect(where([], DEFAULTS)).not.toContain("favourite shops, where");
  expect(where(shops, DEFAULTS)).toContain("The other 2 come");
  expect(where(shops, DEFAULTS, "mine")).toContain("Look only in these shops");
  expect(where(shops, DEFAULTS, "new")).toContain("not on this list");
  for (const text of ["The other 2 come", "Polish shops"]) expect(where(shops, DEFAULTS, "mine")).not.toContain(text);
});
