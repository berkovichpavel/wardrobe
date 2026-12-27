/** Haircuts and beards: suggestions on the user's own face, trying one on from all sides, and the real head after a visit to the barber. */
import type { State, Style } from "../src/types.ts";
import { $, el, json, type Page } from "./dom.ts";
import { tr } from "../src/i18n.ts";

const pending = (s: string | null | undefined) => s === "queued" || s === "running";
/** The haircut that is on, if it is not the one of the figure itself. */
export const styleOn = (s: State) => s.styles.find((x) => x.id === s.figure?.style_id && x.sheet) ?? null;

/** The head of the figure itself, as it was drawn first. */
const FIRST = "none";
/** The haircut that is told about below the row; without a choice it is the one that is on. */
let picked: string | null = null;
export const pickStyle = (id: string | null) => { picked = id; };
let wasOn = "";

export function initStyles(page: Page) {
  const form = $<HTMLFormElement>("style-form");
  form.onsubmit = (e) => {
    e.preventDefault();
    void page.attempt(page.call("styles", json({ wish: new FormData(form).get("wish") })));
  };
}

type Choice = { id: string; name: string; reason: string; sheet: string | null; style: Style | null };
/** The real heads first, the newest before the older ones, then the suggestions. */
function choices({ figure, styles }: State): Choice[] {
  const own = styles.filter((s) => s.photos).toReversed(), newest = own.find((s) => s.sheet);
  return [
    ...own.map((s) => ({ id: s.id, sheet: s.sheet, style: s, name: !s.sheet ? tr("Новое лицо") : s === newest ? tr("Как сейчас") : tr("Как раньше"), reason: s.sheet ? tr("Твоя причёска и борода с фото.") : "" })),
    { id: FIRST, sheet: figure!.sheet, style: null, name: newest ? tr("Как раньше") : tr("Как сейчас"), reason: tr("Твоя причёска и борода с фото.") },
    ...styles.filter((s) => !s.photos).map((s) => ({ id: s.id, sheet: s.sheet, style: s, name: s.name, reason: s.reason })),
  ];
}

export function renderStyles(page: Page) {
  const { figure, styles } = page.state(), busy = pending(figure?.style_status), form = $("style-form");
  const submit = form.querySelector<HTMLButtonElement>("button.solid")!;
  submit.disabled = busy || figure?.status !== "done";
  submit.textContent = busy ? tr("Подбираю…") : styles.some((s) => !s.photos) ? tr("Добавить варианты") : tr("Подобрать");
  $("style-note").textContent = figure?.style_error ?? (busy ? tr("Рисую четыре варианта на тебе, это пара минут.")
    : tr("Подбор: одна генерация на четыре варианта. Примерить один со всех сторон: ещё одна. Примеренные остаются, непримеренные уступят место новым."));
  $("style-note").classList.toggle("error", !!figure?.style_error);
  if (!figure?.sheet) { $("styles").replaceChildren(); $("style-about").replaceChildren(); return; }

  const list = choices(page.state()), on = styleOn(page.state())?.id ?? FIRST;
  if (on !== wasOn) { picked = null; wasOn = on; } // a head that has just been drawn is put on by itself
  const send = (id: string, action: string) => void page.attempt(page.call(`styles/${id}/${action}`, { method: "POST" }));
  const now = list.find((c) => c.id === picked) ?? list.find((c) => c.id === on)!;
  const row = $("styles"), held = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("#styles button")?.dataset.id;
  row.replaceChildren(...list.map((c) => {
    const portrait = el("span", { className: c.style && !c.style.photos || !c.sheet ? "portrait" : "portrait own" });
    portrait.style.backgroundImage = `url(/files/${portrait.classList.contains("own") ? c.sheet : c.style!.face})`;
    // What is already drawn goes on at once; the rest is only told about, for it costs a generation.
    const tile = el("button", { type: "button", className: "style", title: c.name, onclick: () => {
      picked = c.id;
      renderStyles(page);
      if (c.sheet && c.id !== on) send(c.id, "wear");
    } }, portrait, el("span", { textContent: c.name }));
    tile.dataset.id = c.id;
    tile.dataset.tried = String(!!c.sheet);
    tile.setAttribute("aria-pressed", String(c === now));
    return tile;
  }));
  if (held) row.querySelector<HTMLElement>(`[data-id="${held}"]`)?.focus({ preventScroll: true });

  const s = now.style, wait = pending(s?.status), renewed = styles.some((x) => x.photos);
  // Heads drawn before the large pictures were kept can be drawn once more; that of the figure needs photos of the face.
  const again = s ? s.sheet && !s.large : !renewed && figure.faces.length;
  const sharper = again ? [el("button", { type: "button", disabled: wait, textContent: wait ? tr("Рисую со всех сторон…") : tr("Сделать чётче: одна генерация"),
    onclick: () => s ? send(s.id, "sharpen") : void page.attempt(page.call("figure/face/known", { method: "POST" })) })] : [];
  const buttons = !s ? sharper : [
    ...sharper,
    ...(s.sheet ? [] : [el("button", { type: "button", className: "solid", disabled: wait, title: tr("Одна генерация"),
      textContent: wait ? tr("Рисую со всех сторон…") : s.status === "failed" ? tr("Повторить") : tr("Примерить"), onclick: () => send(s.id, "try") })]),
    ...(wait ? [] : [el("button", { type: "button", textContent: tr("Удалить"), ariaLabel: tr("Удалить: {0}", now.name), onclick: () => {
      if (confirm(tr("Удалить «{0}»?", now.name))) { picked = null; void page.attempt(page.call(`styles/${s.id}`, { method: "DELETE" })); }
    } })]),
  ];
  $("style-about").replaceChildren(el("h3", { textContent: s?.best ? `${now.name} · ${tr("Советую")}` : now.name }),
    el("p", { className: s?.error ? "error" : "", textContent: s?.error ?? now.reason }), ...(buttons.length ? [el("div", { className: "actions" }, ...buttons)] : []));
}
