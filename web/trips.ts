/** Packing for a trip: outfits for each day, one list of what to put in the bag, and what the user says about it afterwards. */
import { BAGS, RIDES, STAYS, type Section } from "../src/packing.ts";
import { isBase, type Trip } from "../src/types.ts";
import { $, dateName, dateWithin, el, itemsOf, json, outfitButton, today, type Page } from "./dom.ts";
import { menuSelect } from "./menu.ts";
import { addVoice } from "./voice.ts";
import { tr } from "../src/i18n.ts";

export function initTrips(page: Page) {
  const form = $<HTMLFormElement>("trip-form"), start = $<HTMLInputElement>("trip-start"), end = $<HTMLInputElement>("trip-end"), error = $("trip-error");
  const later = (days: number) => new Date(Date.now() + days * 86_400_000).toLocaleDateString("sv");
  for (const [name, options] of Object.entries({ stay: STAYS, bag: BAGS, ride: RIDES })) {
    // Asked every time: no answer is chosen beforehand.
    form.querySelector(`[name=${name}]`)!.replaceChildren(el("option", { value: "", textContent: tr("Выбери"), disabled: true, selected: true }),
      ...Object.entries(options).map(([value, name]) => el("option", { value, textContent: tr(name) })));
  }
  for (const select of form.querySelectorAll("select")) menuSelect(select, select.closest("label")!.firstChild!.textContent!.trim());
  start.min = end.min = today();
  start.max = end.max = later(180);
  start.value = later(1);
  end.value = later(3);
  start.onchange = () => { end.min = start.value; if (end.value < start.value) end.value = start.value; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const submit = form.querySelector<HTMLButtonElement>("button.solid")!;
    submit.disabled = true;
    submit.textContent = tr("Собираю, до двух минут…");
    error.textContent = "";
    try { await page.call("trips", json(Object.fromEntries(new FormData(form)))); } catch (err) { error.textContent = (err as Error).message; }
    submit.disabled = false;
    submit.textContent = tr("Собрать");
  };
}

/** What the page remembers between redraws: opened kits and reviews being written. */
const opened = new Set<string>(), drafts = new Map<string, string>();

function reviewForm(page: Page, t: Trip) {
  const field = el("textarea", { rows: 3, maxLength: 2000, value: drafts.get(t.id) ?? t.review, placeholder: tr("Маек было много, носков не хватило, дождевик не пригодился"),
    oninput: () => { drafts.set(t.id, field.value); } });
  field.dataset.voice = "add";
  const label = el("label", {}, tr("Как съездил: чего не хватило, что было лишним"), field);
  addVoice(field);
  return el("div", { className: "review" }, label,
    el("div", { className: "actions" }, el("p", { textContent: t.review ? tr("Отзыв учтётся в следующих сборах.") : tr("Следующие сборы это учтут.") }),
      el("button", { type: "button", className: "solid", textContent: t.review ? tr("Сохранить изменения") : tr("Сохранить отзыв"), onclick: () => {
        const review = field.value;
        void page.attempt(page.call(`trips/${t.id}`, json({ review }, "PATCH")).then(() => { drafts.delete(t.id); }));
      } })));
}

/** Go to the search for new things with this one asked for. */
function find(name: string) {
  document.querySelector<HTMLButtonElement>("[data-panel=ideas]")!.click();
  const wish = document.querySelector<HTMLTextAreaElement>("#idea-form [name=wish]")!;
  wish.value = name;
  wish.focus();
}

function tripCard(page: Page, t: Trip) {
  const packed = new Set(t.packed), { plan, info } = t;
  const items = itemsOf(page, [...new Set(plan.days.flatMap((d) => d.itemIds))]);
  const keys = [...items.map((i) => i.id), ...(plan.list ?? []).flatMap((s) => s.rows.map((r) => `#${r.key}`)), ...plan.extras.map((x) => `+${x}`)];
  const done = (of: string[]) => of.filter((k) => packed.has(k)).length;
  const check = (key: string, name: string, why = "", count = 1, picture?: HTMLElement) => {
    const box = el("input", { type: "checkbox", checked: packed.has(key), onchange: () => {
      if (box.checked) packed.add(key); else packed.delete(key);
      void page.attempt(page.call(`trips/${t.id}`, json({ packed: [...packed] }, "PATCH")));
    } });
    return el("label", { className: "pack" }, box, ...(picture ? [picture] : []),
      el("div", {}, el("span", { textContent: name }), ...(count > 1 ? [el("strong", { textContent: `${count}` })] : []), ...(why ? [el("small", { textContent: why })] : [])));
  };
  const group = (title: string, rows: HTMLElement[]) => rows.length ? [el("div", { className: "group" }, el("strong", { textContent: title }), el("div", { className: "packs" }, ...rows))] : [];
  const section = (s: Section): HTMLElement[] => {
    const rows = s.rows.map((r) => check(`#${r.key}`, r.name, r.why, r.count));
    if (!s.folded) return group(s.title, rows);
    const id = `${t.id} ${s.title}`;
    const kit = el("details", { className: "group", open: opened.has(id), ontoggle: () => { if (kit.open) opened.add(id); else opened.delete(id); } },
      el("summary", {}, el("strong", { textContent: s.title }), el("small", { textContent: tr("{0} из {1}", done(s.rows.map((r) => `#${r.key}`)), s.rows.length) })),
      el("div", { className: "packs" }, ...rows));
    return [kit];
  };
  const facts = info ? [info.abroad, tr(STAYS[info.stay]), tr(BAGS[info.bag]), tr(RIDES[info.ride]), info.wash ? tr("есть стирка") : "", t.purpose].filter(Boolean).join(" · ") : t.purpose;
  return el("div", { className: "trip" },
    el("h3", {}, el("span", { textContent: `${t.city}, ${dateWithin(t.start)}${t.end === t.start ? "" : ` – ${dateWithin(t.end)}`}` }),
      el("small", { textContent: tr("собрано {0} из {1}", done(keys), keys.length) }),
      el("button", { type: "button", textContent: tr("Удалить"), onclick: () => {
        if (confirm(tr("Удалить сборы «{0}»?{1}", t.city, t.review ? tr(" Отзыв тоже удалится, и сборщик его забудет.") : ""))) void page.attempt(page.call(`trips/${t.id}`, { method: "DELETE" }));
      } })),
    ...(facts ? [el("p", { className: "facts", textContent: facts })] : []),
    ...(plan.summary ? [el("p", { className: "summary", textContent: plan.summary })] : []),
    // Once the trip has begun there is something to say about it.
    ...(t.start <= today() ? [reviewForm(page, t)] : []),
    el("div", { className: "tiles" }, ...plan.days.map((d) => {
      const text = `${dateName(d.day)}: ${d.weather}. ${d.wear ? `${d.wear[0]!.toUpperCase()}${d.wear.slice(1)}. ` : ""}${d.note}`;
      // A T-shirt under a sweater does not hang out below it.
      const tops = itemsOf(page, d.itemIds).filter((i) => i.category === "top"), layered = tops.length > 1 && tops.some(isBase);
      return outfitButton(page, d.itemIds, text, layered || undefined) ?? el("p", { textContent: text });
    })),
    ...(plan.buy?.length ? [el("div", { className: "group" }, el("strong", { textContent: tr("Стоит купить до поездки") }),
      ...plan.buy.map((b) => el("div", { className: "need" }, el("div", {}, el("span", { textContent: b.name }), el("small", { textContent: b.why })),
        el("button", { type: "button", textContent: tr("Найти"), onclick: () => find(b.name) }))))] : []),
    ...group(tr("Одежда из образов"), items.map((i) => check(i.id, i.name, "", 1, page.picture(i)))),
    ...(plan.list ?? []).flatMap(section),
    ...group(tr("Под эту поездку"), plan.extras.map((x) => check(`+${x}`, plan.names?.[x] ?? x, plan.whys?.[x]))),
    ...(plan.spfThere ? [el("p", { className: "facts", textContent: tr("Крем от солнца проще купить на месте.") })] : []));
}

export function renderTrips(page: Page) {
  const box = $("trips");
  // A redraw would take away the field while the user is writing or dictating in it.
  if (box.querySelector("textarea:focus, .mic[data-on=true]")) return;
  box.replaceChildren(...page.state().trips.map((t) => tripCard(page, t)));
}
