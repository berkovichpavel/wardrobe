import type { Item, State } from "../src/types.ts";
import { language, tr } from "../src/i18n.ts";

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type Tag = "a" | "button" | "details" | "div" | "figure" | "h3" | "img" | "input" | "label" | "option" | "p" | "s" | "select" | "small" | "span" | "strong" | "summary" | "textarea";
export function el<K extends Tag>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

export function say(text = "", error = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", error);
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/${path}`, init);
  if (res.status === 401 && path !== "login") location.assign("/login");
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? tr("Ошибка {0}", res.status));
  return body;
}
export const json = (body: unknown, method = "POST"): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** What the parts of the page need from the page. */
export type Page = {
  state(): State;
  /** A request that answers with the new state. */
  call(path: string, init?: RequestInit): Promise<void>;
  attempt(p: Promise<unknown>): Promise<unknown>;
  picture(i: Item): HTMLElement;
  wear(itemIds: string[], tucked?: boolean, swapped?: boolean): void;
  wornKey(): string;
  /** The same with what was taken off for a moment at the figure. */
  outfitKey(): string;
};

/** Garments by id, without those deleted since. */
export const itemsOf = (page: Page, ids: string[]) => ids.map((id) => page.state().items.find((i) => i.id === id)).filter((i) => i !== undefined);

/** An outfit as a row of pictures that puts it on. */
export function outfitButton(page: Page, itemIds: string[], text: string, tucked?: boolean, swapped?: boolean): HTMLElement | null {
  const items = itemsOf(page, itemIds);
  if (!items.length || items.length !== itemIds.length) return null;
  const b = el("button", { type: "button", className: "outfit", title: items.map((i) => i.name).join(", "), onclick: () => page.wear(itemIds, tucked, swapped) },
    el("div", { className: "pieces" }, ...items.map(page.picture)), el("span", { textContent: text }));
  b.setAttribute("aria-pressed", String(page.outfitKey() === itemIds.toSorted().join()));
  return b;
}

const DATE = new Intl.DateTimeFormat(language(), { day: "numeric", month: "long" });
export const today = () => new Date().toLocaleDateString("sv");
export const daysAgo = (day: string) => Math.round((Date.parse(today()) - Date.parse(day)) / 86_400_000);
export const dateName = (day: string) => ({ 0: tr("Сегодня"), 1: tr("Вчера") })[daysAgo(day)] ?? DATE.format(new Date(`${day}T12:00`));
/** The same inside a sentence. */
export const dateWithin = (day: string) => daysAgo(day) === 0 || daysAgo(day) === 1 ? dateName(day).toLowerCase() : dateName(day);
