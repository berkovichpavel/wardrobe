/** What to buy: finds from the shops, shown on the user together with their own clothes. */
import type { Idea, Shop } from "../src/types.ts";
import { matchButton, VERDICT } from "./buying.ts";
import { $, el, json, outfitButton, type Page } from "./dom.ts";
import { shopOf } from "../src/shops.ts";
import { logo } from "./logo.ts";
import { opensMenu } from "./menu.ts";
import { normalize } from "./photo.ts";
import { count, tr } from "../src/i18n.ts";

/** What is open in the section: all finds, only the liked ones, or the user's shops. */
let view: "all" | "liked" | "shops" = "all";
export function showIdeas(page: Page, next: typeof view) {
  view = next;
  renderIdeas(page);
}

const MODES = ["mine", "any", "new"];
/** Where the next search looks: "mine", "any" (mine and new ones), "new" or the id of a shop. */
let place = localStorage.getItem("place") ?? "mine";
export function choosePlace(page: Page, next: string) {
  place = next;
  if (MODES.includes(next)) localStorage.setItem("place", next);
  renderPlace(page);
}
const places = (shops: Shop[]): { id: string; title: string; shop?: Shop }[] => [{ id: "mine", title: tr("Во всех моих магазинах") }, { id: "any", title: tr("В моих и в новых") }, { id: "new", title: tr("Только в новых") }, ...shops.map((s) => ({ id: s.id, title: s.name, shop: s }))];
function renderPlace(page: Page) {
  const { shops } = page.state(), all = places(shops);
  if (!all.some((p) => p.id === place)) place = "mine"; // that shop was removed
  $("place").hidden = !shops.length;
  const { title, shop } = all.find((p) => p.id === place)!;
  $("place-choice").replaceChildren(...(shop ? [logo(shop)] : []), el("span", { textContent: title }));
}

export function initIdeas(page: Page) {
  const form = $<HTMLFormElement>("idea-form");
  opensMenu($<HTMLButtonElement>("place-choice"), tr("Где искать"), () => places(page.state().shops).map((p, n) =>
    ({ title: p.title, mark: p.shop && logo(p.shop), on: p.id === place, apart: n === MODES.length, run: () => choosePlace(page, p.id) })));
  form.onsubmit = (e) => {
    e.preventDefault();
    view = "all"; // the new finds come there
    void page.attempt(page.call("ideas", json({ wish: new FormData(form).get("wish"), place })));
  };
}

function card(page: Page, i: Idea) {
  const item = page.state().items.find((x) => x.id === i.item_id), ready = item?.status === "done" && !!item.layer;
  // Once the thing is on the figure, the outfits chosen for it by eye take the place of those from the search.
  const found = i.outfits.length ? i.outfits : i.item_ids.length ? [{ itemIds: i.item_ids, reason: "" }] : [];
  const verdict = item?.verdict, ways = verdict?.outfits.length ? verdict.outfits : found.map((o) => ({ ...o, itemIds: item ? [...o.itemIds, item.id] : o.itemIds }));
  const look = ways[0]?.itemIds ?? (item ? [item.id] : []), tucked = ways[0]?.tucked;
  const act = (path: string, init: RequestInit) => page.attempt(page.call(path, init));
  const upload = (text: string) => el("label", { className: "file button" }, text, el("input", { type: "file", accept: "image/*,.heic", onchange: async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const body = new FormData();
    await page.attempt(normalize(file).then((photo) => { body.set("photo", photo); return page.call(`ideas/${i.id}/try`, { method: "POST", body }); }));
  } }));
  const outfits = ways.flatMap((o) => {
    const b = o.itemIds.length > 1 ? outfitButton(page, o.itemIds, o.reason || (ready ? tr("Надеть весь образ") : tr("Твои вещи к ней")), o.tucked) : null;
    if (b && !ready) (b as HTMLButtonElement).disabled = true;
    return b ? [b] : [];
  });
  const like = el("button", { type: "button", className: "like", title: tr("Нравится"), ariaLabel: tr("Нравится"), onclick: () => void act(`ideas/${i.id}`, { ...json({ liked: !i.liked }), method: "PATCH" }) });
  like.setAttribute("aria-pressed", String(!!i.liked));
  const fresh = !shopOf(i.url, page.state().shops);
  return el("div", { className: "buy" },
    el("button", { type: "button", className: "buy-picture", disabled: !ready, ariaLabel: tr("Надеть: {0}", i.name), onclick: () => page.wear(look, tucked) },
      ready ? page.picture(item) : i.photo ? el("img", { src: `/files/${i.photo}`, alt: "" }) : el("small", { textContent: tr("Магазин не отдал фото") })),
    el("div", {},
      el("h3", { textContent: i.name }),
      ...(fresh ? [el("div", { className: "fresh" }, ...(page.state().shops.length ? [el("small", { className: "new-shop", textContent: tr("Новый магазин") })] : []),
        el("button", { type: "button", textContent: tr("{0}: в мои магазины", i.shop), title: tr("Этого магазина нет в твоём списке. Добавить, чтобы искать в нём в первую очередь"),
          onclick: () => void act("shops", json({ links: i.url, name: i.shop })) }))] : []),
      el("p", { className: "price" }, el("strong", { textContent: i.price }), ...(i.old_price ? [" ", el("s", { textContent: i.old_price })] : []), ` · ${i.shop}`, ...(i.checked ? [] : [el("small", { textContent: tr(" · цену проверь в магазине") })])),
      el("p", { textContent: i.reason }),
      ...(i.size ? [el("p", {}, el("strong", { textContent: tr("Размер ") }), i.size)] : []),
      ...(item?.status === "failed" ? [el("p", { className: "error", textContent: item.error ?? tr("Не получилось примерить.") })] : []),
      ...(verdict ? [el("p", {}, el("strong", { textContent: `${VERDICT[verdict.verdict]}. ` }), verdict.reason)] : []),
      ...(outfits.length ? [el("p", { className: "ways", textContent: tr("С чем носить, образов: {0}", outfits.length) }), el("div", { className: "tiles" }, ...outfits)] : []),
      ...(ready && !verdict ? [el("p", {}, matchButton(page, item))] : [])),
    el("div", { className: "actions" },
        like,
        ...(ready ? [el("div", { className: "modes" }, ...[[tr("Весь образ"), look], [tr("Только вещь"), [item.id]]].map(([text, ids]) => {
          const on = page.wornKey() === (ids as string[]).toSorted().join();
          const b = el("button", { type: "button", textContent: text as string, onclick: () => page.wear(ids as string[], ids === look ? tucked : undefined) });
          b.setAttribute("aria-pressed", String(on));
          return b;
        }))]
          : item?.status === "failed" ? [el("button", { type: "button", className: "solid", textContent: tr("Повторить"), onclick: () => void act(`items/${item.id}/retry`, { method: "POST" }) })]
          : item ? [el("button", { type: "button", disabled: true, textContent: tr("Рисую на тебе…") })]
          : i.photo ? [el("button", { type: "button", className: "solid", textContent: tr("Примерить"), title: tr("Две генерации"), onclick: () => void act(`ideas/${i.id}/try`, { method: "POST" }) })]
          : [upload(tr("Добавить снимок и примерить"))]),
        el("a", { className: "button", href: i.url, target: "_blank", rel: "noopener noreferrer", textContent: tr("В магазин") }),
        ...(ready ? [el("button", { type: "button", textContent: tr("Купил, в шкаф"), onclick: () => void act(`items/${item.id}/keep`, { method: "POST" }) })] : []),
        el("button", { type: "button", className: "drop", textContent: "×", title: tr("Убрать"), ariaLabel: tr("Убрать {0}", i.name), disabled: item?.status === "running", onclick: () => {
          if (confirm(tr("Убрать «{0}»?", i.name))) void act(`ideas/${i.id}`, { method: "DELETE" });
        } })));
}

/** Takes away at once everything that was not liked. What is being drawn now stays: it cannot be stopped. */
function renderClear(page: Page, liked: number) {
  const { items, ideas } = page.state(), itemOf = (i: Idea) => items.find((x) => x.id === i.item_id);
  const rest = ideas.filter((i) => !i.liked), gone = rest.filter((i) => itemOf(i)?.status !== "running"), busy = rest.length - gone.length;
  const tried = gone.filter((i) => itemOf(i)?.status === "done").length, button = $<HTMLButtonElement>("idea-clear");
  button.hidden = view !== "all" || !gone.length;
  const things = count(gone.length, "вещь|вещи|вещей");
  button.textContent = liked ? tr("Убрать {0} без ♥", things) : tr("Убрать {0}", things);
  button.onclick = () => {
    const question = [tr("Убрать {0}?", things),
      ...(tried ? [tr("Из них уже примерено: {0}.", tried)] : []),
      ...(liked ? [tr("Понравившиеся останутся: {0}.", liked)] : []),
      ...(busy ? [tr("Сейчас рисуются и тоже останутся: {0}.", busy)] : []),
      tr("Убранное больше не предложу.")].join("\n");
    if (confirm(question)) void page.attempt(page.call("ideas", json({ ids: gone.map((i) => i.id) }, "DELETE")));
  };
}

export function renderIdeas(page: Page) {
  const { hunt, ideas, shops } = page.state(), busy = hunt?.status === "running", submit = $("idea-form").querySelector<HTMLButtonElement>("button.solid")!;
  submit.disabled = busy;
  submit.textContent = busy ? tr("Ищу…") : ideas.length ? tr("Искать ещё") : tr("Найти вещи");
  $("idea-note").textContent = hunt?.status === "failed" ? (hunt.error && tr(hunt.error)) || tr("Не получилось. Попробуй ещё раз.")
    : busy ? tr("Смотрю магазины и скидки, это около пяти минут. Страницу можно закрыть.")
    : tr("Ищу до шести вещей под твой гардероб, к каждой 3–5 образов с твоими вещами. Две лучшие сразу примеряю: поиск и четыре генерации.");
  $("idea-note").classList.toggle("error", hunt?.status === "failed");
  const liked = ideas.filter((i) => i.liked);
  const chip = (text: string, name: typeof view, n: number) => {
    const b = el("button", { type: "button", onclick: () => showIdeas(page, name) }, text, el("span", { textContent: String(n) }));
    b.setAttribute("aria-pressed", String(view === name));
    return b;
  };
  const heart = chip("♥", "liked", liked.length);
  heart.title = tr("Понравившиеся");
  heart.setAttribute("aria-label", `${tr("Понравившиеся")}: ${liked.length}`);
  renderPlace(page);
  $("finds").hidden = view === "shops";
  $("my-shops").hidden = view !== "shops";
  $("idea-tabs").replaceChildren(chip(tr("Находки"), "all", ideas.length), heart, chip(tr("Мои магазины"), "shops", shops.length));
  renderClear(page, liked.length);
  $("no-liked").hidden = view !== "liked" || !!liked.length;
  $("ideas").replaceChildren(...(view === "liked" ? liked : ideas).map((i) => card(page, i)));
}
