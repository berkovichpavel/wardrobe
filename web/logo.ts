/** The small logo of a shop. The browser takes it from the shop itself: many shops give it to a browser and not to a program. */
import { POPULAR } from "../src/catalog.ts";
import { shopOf } from "../src/shops.ts";
import type { Shop } from "../src/types.ts";
import { el } from "./dom.ts";

/** By shop address: the picture that opened, or null when none did. Kept so that a new drawing of the page does not blink. */
const known = new Map<string, Promise<string | null>>();
const popular = Object.values(POPULAR).flat().flatMap((s) => s.shops);

const opens = (src: string) => new Promise<boolean>((done) => {
  const img = new Image();
  img.referrerPolicy = "no-referrer";
  img.onload = () => done(img.naturalWidth > 1);
  img.onerror = () => done(false);
  img.src = src;
});
async function find(s: Shop): Promise<string | null> {
  const own = [s.icon, shopOf(s.url, popular)?.icon, new URL("/apple-touch-icon.png", s.url).href, new URL("/favicon.ico", s.url).href];
  for (const src of own) if (src && await opens(src)) return src;
  return null;
}

/** The first letter of the name until the logo is there, and for good when the shop gives none. */
export function logo(s: Shop): HTMLElement {
  const mark = el("span", { className: "mark", textContent: s.name[0]!.toUpperCase(), ariaHidden: "true" });
  if (!known.has(s.url)) known.set(s.url, find(s));
  void known.get(s.url)!.then((src) => {
    if (!src) return;
    mark.replaceChildren(el("img", { src, alt: "", referrerPolicy: "no-referrer" }));
    mark.classList.add("logo");
  });
  return mark;
}
