/** What was worn and when, and what has been forgotten in the closet. */
import type { Item } from "../src/types.ts";
import { $, dateName, daysAgo, el, itemsOf, outfitButton, type Page } from "./dom.ts";
import { tr } from "../src/i18n.ts";

const FORGOTTEN = 45; // days

/** Days since a garment was last worn, or null. */
export function lastWorn(page: Page, i: Item): number | null {
  const wear = page.state().wears.find((w) => w.item_ids.includes(i.id)); // newest first
  return wear ? daysAgo(wear.day) : null;
}

export function timesWorn(page: Page, i: Item): string {
  const n = page.state().wears.filter((w) => w.item_ids.includes(i.id)).length, last = lastWorn(page, i);
  if (last === null) return tr("ещё не отмечалась");
  return tr("надето раз: {0}, {1}", n, last === 0 ? tr("сегодня") : last === 1 ? tr("вчера") : tr("{0} дн. назад", last));
}

export function renderHistory(page: Page) {
  const { wears, items } = page.state();
  const rows = wears.flatMap((w) => {
    const names = itemsOf(page, w.item_ids);
    const b = outfitButton(page, names.map((i) => i.id), dateName(w.day));
    if (!b) return [];
    return [el("div", { className: "tile" }, b, el("button", { type: "button", className: "del", textContent: "×", ariaLabel: tr("Убрать отметку: {0}", dateName(w.day)),
      onclick: () => void page.attempt(page.call(`wears/${w.id}`, { method: "DELETE" })) }))];
  });
  const forgotten = wears.length ? items.filter((i) => {
    if (i.candidate || !i.layer) return false;
    const last = lastWorn(page, i);
    return (last ?? (Date.now() - i.created_at) / 86_400_000) >= FORGOTTEN;
  }) : [];
  $("history").replaceChildren(
    ...(forgotten.length ? [el("h3", { textContent: tr("Давно лежит без дела") }), el("div", { className: "strip" }, ...forgotten.map((i) =>
      el("figure", {}, page.picture(i), el("small", { textContent: i.name }))))] : []),
    ...(rows.length ? [el("h3", { textContent: tr("Что было надето") }), el("div", { className: "tiles" }, ...rows)]
      : [el("p", { textContent: tr("Собери образ и нажми «Сегодня в этом». Здесь появится история, а советы перестанут повторяться.") })]));
}
