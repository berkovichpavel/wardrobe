/** The user's own shops: where to look first. Used by the server and by the page. */
import type { Shop } from "./types.ts";

/** A web address of a shop: https and a real host name. */
export function shopUrl(value: string): URL | null {
  if (!URL.canParse(value)) return null;
  const u = new URL(value);
  return u.protocol === "https:" && !u.port && !u.username && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) && !/\.(local|internal|localhost|test)$/i.test(u.hostname) ? u : null;
}

export const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** The shop a page belongs to. A shop's subdomains are the same shop. */
export const shopOf = <T extends Pick<Shop, "url">>(url: string, shops: T[]): T | undefined => {
  const host = hostOf(url);
  return shops.find((s) => { const own = hostOf(s.url); return host === own || host.endsWith(`.${own}`) || own.endsWith(`.${host}`); });
};

/** The front page behind any link to a shop, with the country when it is in the path: /pl/, /pl/pl/, /pl-pl/. */
export function frontPage(link: string): string | null {
  const u = shopUrl(/^[a-z]+:/i.test(link) ? link.replace(/^http:/i, "https:") : `https://${link}`);
  if (!u) return null;
  const parts = u.pathname.split("/").filter(Boolean), end = parts.findIndex((p) => !/^[a-z]{2}([-_][a-z]{2})?$/i.test(p));
  const country = parts.slice(0, Math.min(2, end < 0 ? parts.length : end));
  return `${u.origin}/${country.map((p) => `${p}/`).join("")}`;
}

/** What the user wrote: links, with anything between them, and names, with commas or on lines of their own. */
export function readShops(text: string): { pages: string[]; names: string[]; bad: string[] } {
  const pages = new Set<string>(), names = new Set<string>(), bad: string[] = [];
  for (const part of text.split(/[\n,;]+/)) {
    const name: string[] = [];
    for (const word of part.split(/\s+/).filter(Boolean)) {
      const page = frontPage(word);
      if (page) pages.add(page); else if (/[:/]/.test(word)) bad.push(word); else name.push(word);
    }
    if (/[\p{L}\p{N}]/u.test(name.join(""))) names.add(name.join(" "));
  }
  return { pages: [...pages], names: [...names], bad };
}

/** The logo a page names for itself: the smallest that is still sharp at 40 points, or else the largest. */
export function shopIcon(html: string, page: string): string {
  const icons = [...html.matchAll(/<link\b[^>]*>/gi)].flatMap(([tag]) => {
    const read = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find((v) => v !== undefined) ?? "";
    const link = read("href").replaceAll("&amp;", "&");
    if (!/(^|\s)(apple-touch-icon(-precomposed)?|icon)(\s|$)/i.test(read("rel")) || !link || !URL.canParse(link, page)) return [];
    const url = shopUrl(new URL(link, page).href);
    const size = /\.svg$/i.test(url?.pathname ?? "") ? 96 : Number(/(\d+)x\d+/i.exec(read("sizes") || link)?.[1] ?? (/apple/i.test(read("rel")) ? 180 : 32));
    return url ? [{ url: url.href, size }] : [];
  }).toSorted((a, b) => a.size - b.size);
  return (icons.find((i) => i.size >= 80) ?? icons.at(-1))?.url ?? "";
}

/** What to call a shop: the name the site gives itself, or else its address. */
export function shopName(url: string, html: string): string {
  const tag = [...html.matchAll(/<meta\b[^>]*>/gi)].find(([t]) => /["']og:site_name["']/i.test(t))?.[0];
  const own = tag && /content\s*=\s*(["'])(.*?)\1/i.exec(tag)?.[2]?.replaceAll("&amp;", "&").trim();
  if (own && own.length <= 30 && !/\.[a-z]{2,}$/i.test(own)) return own;
  const labels = hostOf(url).split("."), label = labels.at(/^(com|co|net|org)$/.test(labels.at(-2)!) && labels.length > 2 ? -3 : -2)!;
  return label[0]!.toUpperCase() + label.slice(1);
}
