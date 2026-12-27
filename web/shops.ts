/** The user's own shops: links in, a list out. The search for things to buy starts with them. */
import { hostOf, shopOf } from "../src/shops.ts";
import type { Shop } from "../src/types.ts";
import { logo } from "./logo.ts";
import { $, el, json, type Page } from "./dom.ts";
import { POPULAR, type Known } from "../src/catalog.ts";
import { count, tr } from "../src/i18n.ts";

export function initShops(page: Page) {
  const form = $<HTMLFormElement>("shop-form"), field = form.querySelector("textarea")!, submit = form.querySelector<HTMLButtonElement>("button.solid")!;
  form.onsubmit = async (e) => {
    e.preventDefault();
    submit.disabled = true;
    submit.textContent = tr("Подключаю…");
    $("shop-error").textContent = "";
    try {
      await page.call("shops", json({ links: field.value }));
      field.value = "";
    } catch (err) {
      $("shop-error").textContent = (err as Error).message;
      await page.call("state").catch(() => {}); // some of them may have been added
    }
    submit.disabled = false;
    submit.textContent = tr("Подключить");
  };
}

function card(page: Page, s: Shop, search: (s: Shop) => void) {
  const finds = page.state().ideas.filter((i) => shopOf(i.url, [s])).length;
  return el("div", { className: "shop" },
    logo(s),
    el("div", {},
      el("h3", {}, el("a", { href: s.url, target: "_blank", rel: "noopener noreferrer", textContent: s.name })),
      el("small", { textContent: finds ? count(finds, "находка|находки|находок") : hostOf(s.url) })),
    el("button", { type: "button", className: "remove", textContent: "×", title: tr("Убрать"), ariaLabel: tr("Убрать {0}", s.name), onclick: () => {
      if (confirm(tr("Убрать «{0}» из твоих магазинов?", s.name))) void page.attempt(page.call(`shops/${s.id}`, { method: "DELETE" }));
    } }),
    el("button", { type: "button", className: "search", textContent: tr("Искать здесь"), ariaLabel: tr("Искать в {0}", s.name), onclick: () => search(s) }));
}

/** Shops that are not on the list yet, by groups: from the finds and the popular ones. One press adds a shop or the whole group. */
function renderSets(page: Page) {
  const { ideas, shops, country } = page.state(), found: Known[] = [];
  for (const i of ideas) if (!shopOf(i.url, [...shops, ...found])) found.push({ name: i.shop, url: i.url });
  const add = (button: HTMLButtonElement, body: object) => {
    button.disabled = true;
    void page.attempt(page.call("shops", json(body))).finally(() => { button.disabled = false; });
  };
  const groups = [{ title: tr("Из находок"), shops: found }, ...(POPULAR[country] ?? []).map((s) => ({ title: tr(s.title), shops: s.shops.filter((k) => !shopOf(k.url, [...shops, ...found])) }))].filter((g) => g.shops.length);
  $("shop-sets").replaceChildren(...groups.map((g) => {
    const every: HTMLButtonElement = el("button", { type: "button", className: "every", textContent: tr("Подключить все"), ariaLabel: `${tr("Подключить все")}: ${g.title}`, onclick: () => add(every, { links: g.shops.map((s) => s.url).join("\n") }) });
    return el("div", { className: "shop-set" }, el("h3", { textContent: g.title }), ...(g.shops.length > 1 ? [every] : []),
      el("div", {}, ...g.shops.map((s) => {
        const b: HTMLButtonElement = el("button", { type: "button", textContent: `+ ${s.name}`, ariaLabel: tr("{0}: в мои магазины", s.name), onclick: () => add(b, { links: s.url, name: s.name }) });
        return b;
      })));
  }));
}

export function renderShops(page: Page, search: (place: string) => void) {
  const { shops } = page.state();
  renderSets(page);
  $("shop-search").hidden = !shops.length;
  $("shop-search").onclick = () => search("mine");
  $("shops").replaceChildren(...(shops.length ? shops.map((s) => card(page, s, (one) => search(one.id)))
    : [el("p", { textContent: tr("Пока пусто: ищу где угодно. Напиши название или выбери из популярных ниже.") })]));
}
