/** The language of the site. Texts in the code are Russian and are looked up here: tr("Убрать"). The other languages are in lang/. */
import en from "./lang/en.ts";
import pl from "./lang/pl.ts";

export const LANGS = { en: "English", ru: "Русский", pl: "Polski" } as const;
export type Lang = keyof typeof LANGS;
export const isLang = (v: unknown): v is Lang => typeof v === "string" && Object.hasOwn(LANGS, v);
/** For the prompts. */
export const IN_ENGLISH: Record<Lang, string> = { en: "English", ru: "Russian", pl: "Polish" };
/** How the user is spoken to, for the prompts. */
export const YOU: Record<Lang, string> = { en: 'in a friendly way as "you"', ru: 'as "ты"', pl: 'as "ty", without guessing whether it is a man or a woman' };
const BOOKS: Record<Lang, Record<string, string>> = { ru: {}, en, pl };

const page = typeof document !== "undefined";
/** On the page the choice is known before the first text; the server sets it from the wardrobe. */
let lang: Lang = page ? guess() : "ru";
function guess(): Lang {
  const kept = localStorage.getItem("lang");
  if (isLang(kept)) return kept;
  return navigator.languages.map((l) => l.slice(0, 2)).find(isLang) ?? "en";
}
export const language = () => lang;
export const setLanguage = (l: Lang) => { lang = l; };

/** A Russian text in the present language, with {0}, {1} filled in. What is not in the book stays as it is. */
export const tr = (text: string, ...values: unknown[]): string => fill(BOOKS[lang][text] ?? text, values);
/** A Russian text of the code in English, for the prompts: they do not depend on the language of the site. */
export const inEnglish = (text: string): string => (en as Record<string, string>)[text] ?? text;
const fill = (text: string, values: unknown[]) => values.length ? text.replace(/\{(\d)\}/g, (_, n) => String(values[Number(n)] ?? "")) : text;

/** "5 дней": the forms are divided by |, for one, a few and many. */
export function count(n: number, forms: string): string {
  const list = tr(forms).split("|"), rule = new Intl.PluralRules(lang).select(n);
  return `${n} ${rule === "one" ? list[0] : rule === "few" ? list[1] : list.at(-1)}`;
}

/** Translate the markup of a page: every text and label that is in the book. */
export function translatePage(root: HTMLElement = document.documentElement): void {
  root.lang = lang;
  if (lang === "ru") return;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.nodeValue!.trim();
    if (text) n.nodeValue = n.nodeValue!.replace(text, () => tr(text));
  }
  for (const node of root.querySelectorAll("*")) for (const name of ["placeholder", "aria-label", "title", "data-t"]) {
    const text = node.getAttribute(name);
    if (text) node.setAttribute(name, tr(text));
  }
}
