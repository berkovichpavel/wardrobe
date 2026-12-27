/** Things that are only being tried on before buying. */
import type { Item } from "../src/types.ts";
import { $, el, itemsOf, outfitButton, type Page } from "./dom.ts";
import { tr } from "../src/i18n.ts";

export const VERDICT = { take: tr("Стоит брать"), maybe: tr("Можно подумать"), skip: tr("Лучше не брать") };

/** Asks for a verdict and 3 to 5 outfits with this thing. The answer comes with the state. */
export function matchButton(page: Page, i: Item) {
  const m = page.state().matching[i.id];
  return el("button", { type: "button", className: "solid", disabled: !!m?.running, title: m?.error ?? tr("Совет и от трёх до пяти образов с твоими вещами"),
    textContent: m?.running ? tr("Подбираю образы…") : m?.error ? tr("Не вышло, повторить") : tr("С чем носить и брать ли?"),
    onclick: () => void page.attempt(page.call(`items/${i.id}/verdict`, { method: "POST" })) });
}

function card(page: Page, i: Item) {
  const ready = i.status === "done" && !!i.layer, v = i.verdict;
  const act = (path: string, init: RequestInit) => page.attempt(page.call(`items/${i.id}${path}`, init));
  const similar = v ? itemsOf(page, v.similar) : [];
  return el("div", { className: "buy" },
    el("button", { type: "button", className: "buy-picture", disabled: !ready, ariaLabel: tr("Надеть: {0}", i.name || tr("вещь")), onclick: () => page.wear([i.id]) }, page.picture(i)),
    el("div", {},
      el("h3", { textContent: [i.name || tr("Новая вещь"), i.price].filter(Boolean).join(", ") }),
      ...(v ? [el("p", {}, el("strong", { textContent: `${VERDICT[v.verdict]}. ` }), v.reason),
        ...(similar.length ? [el("p", { textContent: tr("Похожее уже есть: {0}.", similar.map((s) => s.name).join(", ")) })] : []),
        el("div", { className: "tiles" }, ...v.outfits.map((o) => outfitButton(page, o.itemIds, o.reason, o.tucked, !!o.swapped)).filter((b) => b !== null))]
        : [el("p", { textContent: ready ? tr("Надень её с тем, что есть в шкафу, или спроси совета.")
          : i.status === "failed" ? tr("Не получилось примерить.") : page.state().figure ? tr("Примеряю на тебя, это пара минут.") : tr("Сначала добавь своё фото.") })]),
      el("div", { className: "actions" },
        ...(ready && !v ? [matchButton(page, i)] : []),
        ...(i.status === "failed" ? [el("button", { type: "button", textContent: tr("Повторить"), onclick: () => void act("/retry", { method: "POST" }) })] : []),
        ...(ready ? [el("button", { type: "button", textContent: tr("Куплено, в шкаф"), onclick: () => void act("/keep", { method: "POST" }) })] : []),
        el("button", { type: "button", textContent: tr("Не брать"), disabled: i.status === "running", onclick: () => {
          if (confirm(tr("Убрать вещь? Её картинки удалятся."))) void act("", { method: "DELETE" });
        } }))));
}

export function renderBuying(page: Page) {
  const { items: all, ideas } = page.state(), items = all.filter((i) => i.candidate && !ideas.some((x) => x.item_id === i.id));
  $("buying").replaceChildren(...items.map((i) => card(page, i)));
}
