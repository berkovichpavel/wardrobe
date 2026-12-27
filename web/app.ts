import { COL, dress, extent, H, SPIN_FRAMES, topRow, VIEWS, W, type Pixels } from "../src/layers.ts";
import { withHead } from "../src/heads.ts";
import { canSwap, HANGS, hasHood, innerTop, isMiddle, isKind, KINDS, outermost, putOn, undress, type Advice, type Item, type Kind, type Look, type State, type Tuck, type Weather } from "../src/types.ts";
import { CHOICES, isChoice, resolve, type Choice } from "../src/theme.ts";
import { initAdd } from "./add.ts";
import { renderBuying } from "./buying.ts";
import { $, el, json, dateWithin, outfitButton, request, say, today, type Page } from "./dom.ts";
import { renderHistory, timesWorn } from "./history.ts";
import { initMeasures, renderMeasures } from "./measures.ts";
import { initAdviser, renderAdviser } from "./adviser.ts";
import { menuButton, menuSelect, opensMenu, type Entry } from "./menu.ts";
import { normalize } from "./photo.ts";
import { choosePlace, initIdeas, renderIdeas, showIdeas } from "./ideas.ts";
import { initShops, renderShops } from "./shops.ts";
import { enlarge, NEAR, overlayHead, ROWS } from "../src/closeup.ts";
import { initStyles, pickStyle, renderStyles, styleOn } from "./styles.ts";
import { initTips } from "./tip.ts";
import { initTrips, renderTrips } from "./trips.ts";
import { initVoice } from "./voice.ts";
import { isLang, language, LANGS, tr, translatePage } from "../src/i18n.ts";

translatePage(); // before anything below fills in texts of its own
initTips();
const canvas = $<HTMLCanvasElement>("canvas"), polish = $<HTMLButtonElement>("polish"), spinBtn = $<HTMLButtonElement>("spin");
const ANGLES = [tr("спереди"), tr("вполоборота"), tr("сбоку"), tr("сзади")];

let state: State;
let worn: string[] = JSON.parse(localStorage.getItem("worn") ?? "[]");
/** Taken off at the figure to see the outfit without it; still at hand to put back. */
let aside: string[] = JSON.parse(localStorage.getItem("aside") ?? "[]");
let view = 0;
let mode: "board" | "me" = localStorage.getItem("mode") === "board" ? "board" : "me";
/** T-shirts that go over a longsleeve instead of under it, by id. */
const overSleeves = new Set<string>(JSON.parse(localStorage.getItem("over-sleeves") ?? "[]"));
/** How each top is worn when it is the innermost one, by id, whatever goes over it. Before there was a choice, tucked in meant loosely. */
const tucks = new Map<string, Tuck>(JSON.parse(localStorage.getItem("tucks") ?? "null")
  ?? (JSON.parse(localStorage.getItem("tucked-in") ?? "[]") as string[]).map((id) => [id, 1]));
const TUCKS: [Tuck, string][] = [[0, tr("Не заправлено")], [2, tr("Заправлено")], [1, tr("С напуском")]];

const pending = (s: string) => s === "queued" || s === "running";
const wornItems = () => state.items.filter((i) => worn.includes(i.id) && i.status === "done" && i.layer);
const asideItems = () => state.items.filter((i) => aside.includes(i.id) && !worn.includes(i.id) && i.status === "done" && i.layer);
const currentLook = () => {
  const key = wornItems().map((i) => i.id).toSorted().join();
  return state.looks.find((l) => l.item_ids.join() === key && l.style === (state.figure?.style_id ?? null) && l.tucked === tuckNow() && !!l.swapped === isSwapped());
};
const isSwapped = () => canSwap(wornItems()) && wornItems().some((i) => i.kind === "tshirt" && overSleeves.has(i.id));
function setSwapped(on: boolean) {
  for (const i of wornItems()) if (i.kind === "tshirt") { if (on) overSleeves.add(i.id); else overSleeves.delete(i.id); }
  localStorage.setItem("over-sleeves", JSON.stringify([...overSleeves]));
}
/** The top next to the body, if it can go into the trousers: a T-shirt, longsleeve or shirt. A sweater is not tucked in. */
const innermost = () => {
  const items = wornItems(), tops = items.filter((i) => i.category === "top");
  return items.some((i) => i.category === "bottom" || i.category === "outer") || tops.length > 1 ? innerTop(tops, isSwapped()) : undefined;
};
const canTuck = () => !!innermost();
/** Only a top on its own shows whether it is pulled out over the waistband; under a sweater or a coat it is just tucked in. */
const alone = (items: Item[]) => items.filter((i) => i.category === "top").length === 1 && items.some((i) => i.category === "bottom") && !items.some((i) => i.category === "outer" || i.category === "dress");
/** What is chosen for the innermost top, and what of it the figure shows. */
const tuckChosen = (): Tuck => tucks.get(innermost()?.id ?? "") ?? 0;
const tuckNow = (): Tuck => { const t = tuckChosen(); return t && !alone(wornItems()) ? 1 : t; };
/** Not exact: a top that is already tucked in stays the way it is. */
function setTuck(to: Tuck, exact = true) {
  const id = innermost()?.id;
  if (!id || (!exact && to && tucks.get(id))) return;
  tucks.set(id, to);
  localStorage.setItem("tucks", JSON.stringify([...tucks]));
}

const call = async (path: string, init?: RequestInit) => apply(await request<State>(path, init));
const attempt = (p: Promise<unknown>) => p.catch((e: Error) => say(e.message, true));

const page: Page = {
  state: () => state, call, attempt, picture: (i) => picture(i),
  wear: (ids, tuck, swap) => { worn = ids; aside = []; if (swap !== undefined && canSwap(wornItems())) setSwapped(swap); if (tuck !== undefined) setTuck(tuck ? 1 : 0, false); changed(); },
  wornKey: () => wornItems().map((i) => i.id).toSorted().join(),
  outfitKey: () => [...wornItems(), ...asideItems()].map((i) => i.id).toSorted().join(),
};

// ---- figure ----

const cache = new Map<string, Promise<ImageData>>();
function pixels(file: string): Promise<ImageData> {
  let p = cache.get(file);
  if (!p) {
    p = (async () => {
      const res = await fetch(`/files/${file}`);
      if (!res.ok) throw new Error(tr("Не загрузилась картинка"));
      const ctx = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(await createImageBitmap(await res.blob()), 0, 0, W, H);
      return ctx.getImageData(0, 0, W, H);
    })();
    p.catch(() => cache.delete(file));
    cache.set(file, p);
  }
  return p;
}

// ---- full turn ----

let spin: { file: string; strip: ImageBitmap } | null = null;
let turnPos = 0; // in frames, 0 is the front
let speed = 0; // frames per second
let playing = false;
let dragging = false;
let tick = 0;

function drawSpin() {
  if (!spin) return;
  const pos = ((turnPos % SPIN_FRAMES) + SPIN_FRAMES) % SPIN_FRAMES;
  const a = Math.floor(pos), t = pos - a;
  // Hold each frame and dissolve quickly between neighbours, otherwise both show as ghosts.
  const mix = Math.max(0, Math.min(1, (t - 0.3) / 0.4));
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, COL, H);
  const put = (n: number, alpha: number) => {
    ctx.globalAlpha = alpha;
    ctx.drawImage(spin!.strip, (n % SPIN_FRAMES) * COL, 0, COL, H, 0, 0, COL, H);
  };
  if (mix < 1) put(a, 1);
  if (mix > 0) put(a + 1, mix);
  ctx.globalAlpha = 1;
  $("angle").textContent = `${Math.round(pos * 360 / SPIN_FRAMES) % 360}°`;
}

function animate() {
  cancelAnimationFrame(tick);
  let last = performance.now();
  const step = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!spin) return;
    if (!dragging) {
      if (playing) speed = 3;
      else {
        speed *= Math.exp(-3 * dt);
        // When slow enough, settle on the nearest real frame.
        if (Math.abs(speed) < 1.5) { speed = 0; turnPos += (Math.round(turnPos) - turnPos) * Math.min(1, dt * 10); }
      }
      turnPos += speed * dt;
      drawSpin();
      if (!playing && !speed && Math.abs(turnPos - Math.round(turnPos)) < 0.01) { turnPos = Math.round(turnPos); return drawSpin(); }
    }
    tick = requestAnimationFrame(step);
  };
  tick = requestAnimationFrame(step);
}

async function showSpin(file: string, mine: number) {
  if (spin?.file !== file) {
    const res = await fetch(`/files/${file}`);
    if (!res.ok) throw new Error(tr("Не загрузилось вращение"));
    const strip = await createImageBitmap(await res.blob());
    if (mine !== turn) return;
    spin = { file, strip };
    turnPos = [0, 1.5, 3, 6][view]!;
  }
  drawSpin();
  if (playing) animate();
}

/** The person in these clothes from all four sides, put together from ready pictures. */
async function compose(items: Item[], tucked: Tuck, swapped: boolean, styled?: string | null, seen?: Uint8Array): Promise<ImageData> {
  const inner = innerTop(items, swapped);
  const [base, pieces] = await Promise.all([pixels(state.figure!.sheet!), Promise.all(items.map(async (i) => ({
    category: i.category!, long: i.kind === "pants", base: i === inner, middle: isMiddle(i, items, swapped), short: i.kind === "tshirt", hood: hasHood(i), tucked, px: (await pixels(i.layer!)).data, worn: i.worn ? (await pixels(i.worn)).data : undefined,
  })))]);
  let px: Pixels = dress(base.data, pieces);
  // A hat was drawn with the hair under it, so the haircut does not go over it.
  if (styled && !items.some((i) => i.category === "accessory" && i.worn)) px = withHead(px, (await pixels(styled)).data, base.data, seen);
  return new ImageData(new Uint8ClampedArray(px), W, H);
}

/** Setting the size also clears the canvas. */
function resize(w: number, h: number) { if (canvas.width !== w) { canvas.width = w; canvas.height = h; } }

const hairOpen = () => !$("hair-sheet").hidden;
let closeUp: { key: string; image: ImageData; seen: Uint8Array | null; views: Map<number, ImageData> } | null = null;
/** The figure while haircuts are chosen: larger and sharper, with the head as it was drawn if that was kept. */
async function drawNear(mine: number) {
  spin = null;
  playing = false;
  const figure = state.figure!.sheet!, style = styleOn(state), items = wornItems(), tucked = tuckNow();
  // The finished photo has a small head of its own, so the try-on is better where there is a large one.
  const look = style?.large ? undefined : currentLook()?.file;
  const key = look ?? [figure, style?.sheet, style?.large, tucked, innerTop(items, isSwapped())?.id, ...items.flatMap((i) => [i.layer, i.worn])].join();
  if (closeUp?.key !== key) {
    const seen = !look && style?.large ? new Uint8Array(W * H) : null; // stays empty under a hat
    const image = look ? await pixels(look) : await compose(items, tucked, isSwapped(), style?.sheet, seen ?? undefined);
    if (mine !== turn) return;
    closeUp = { key, image, seen, views: new Map() };
  }
  const shown = closeUp, side = view;
  if (!shown.views.has(side)) {
    const near = enlarge(shown.image.data, side);
    if (shown.seen) overlayHead(near, (await pixels(style!.large!)).data, (await pixels(figure)).data, shown.seen, side);
    if (mine !== turn) return;
    shown.views.set(side, new ImageData(near as Uint8ClampedArray<ArrayBuffer>, COL * NEAR, ROWS * NEAR));
  }
  resize(COL * NEAR, H * NEAR);
  canvas.getContext("2d")!.putImageData(shown.views.get(side)!, 0, 0);
  $("angle").textContent = ANGLES[side]!;
}

let sheet: { key: string; image: ImageData } | null = null;
let turn = 0;
async function draw() {
  const mine = ++turn;
  const figure = state.figure?.sheet;
  $("dock").hidden = !figure;
  $("figure").hidden = !figure || mode === "board";
  $("board").hidden = !figure || mode === "me";
  $("empty").hidden = !!figure;
  if (!figure) return;
  if (mode === "board") {
    spin = null;
    playing = false;
    return drawBoard(mine);
  }
  if (hairOpen()) return drawNear(mine);
  const now = currentLook();
  if (now?.spin) return showSpin(now.spin, mine);
  spin = null;
  playing = false;
  const look = now?.file;
  const items = wornItems();
  const styled = styleOn(state)?.sheet;
  const tucked = tuckNow(), inner = innerTop(items, isSwapped()), key = look ?? [figure, styled, tucked, inner?.id, ...items.flatMap((i) => [i.layer, i.worn])].join();
  if (sheet?.key !== key) {
    const image = look ? await pixels(look) : await compose(items, tucked, isSwapped(), styled);
    if (mine !== turn) return; // a newer choice is already being drawn
    sheet = { key, image };
  }
  const ctx = canvas.getContext("2d")!;
  resize(COL, H);
  ctx.clearRect(0, 0, COL, H);
  ctx.putImageData(sheet.image, -view * COL, 0, view * COL, 0, COL, H);
  $("angle").textContent = ANGLES[view]!;
}

// ---- outfit board: the garments alone, laid out from head to toe ----

async function drawBoard(mine: number) {
  const items = wornItems(), of = (...c: string[]) => items.filter((i) => c.includes(i.category!));
  const onHead = of("accessory").filter((i) => i.worn), other = of("accessory").filter((i) => !i.worn);
  const rows = [onHead, [...of("outer"), ...of("top", "dress")], [...of("bottom"), ...other], of("socks", "shoes")].filter((row) => row.length);
  const cuts = await Promise.all(rows.map((row) => Promise.all(row.map(cutouts))));
  if (mine !== turn) return;
  const board = $("board");
  $("angle").textContent = ANGLES[view]!;
  if (!rows.length) return board.replaceChildren(el("p", { textContent: tr("Выбери вещи в шкафу, и здесь соберётся образ") }));
  // One scale for everything, so that a cap stays small next to a coat. Rows keep their height while turning.
  const heights = cuts.map((row) => Math.max(...row.flatMap((views) => views.map((v) => v.h))));
  const widths = cuts.map((row) => row.reduce((sum, views) => sum + Math.max(...views.map((v) => v.w)) - 34, 34));
  const fit = () => {
    const s = Math.min((board.clientHeight - 14 * (rows.length - 1)) / heights.reduce((a, b) => a + b, 0), board.clientWidth / Math.max(...widths), 1.1);
    board.style.setProperty("--s", String(Math.max(0.1, s)));
    [...board.children].forEach((row, n) => { (row as HTMLElement).style.height = `${heights[n]! * s}px`; });
  };
  board.replaceChildren(...cuts.map((row, n) => el("div", {}, ...row.map((views, k) => {
    const { src, w, h } = views[view]!, img = el("img", { src, alt: rows[n]![k]!.name, draggable: false });
    img.style.setProperty("--w", String(w));
    img.style.setProperty("--h", String(h));
    return el("figure", {}, img);
  }))));
  refit = fit;
  fit();
}
let refit = () => {};
new ResizeObserver(() => { if (mode === "board") refit(); }).observe($("board"));

function setMode(next: typeof mode) {
  showMeasures(false);
  mode = next;
  localStorage.setItem("mode", mode);
  render();
}
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-mode]")) b.onclick = () => {
  showHair(false);
  setMode(b.dataset.mode as typeof mode);
};

const rotate = (by: number) => {
  if (spin) { playing = false; renderSpinButton(); speed = 0; turnPos = Math.round(turnPos) + by; drawSpin(); return; }
  view = (view + by + VIEWS) % VIEWS; void attempt(draw());
};
$("left").onclick = () => rotate(-1);
$("right").onclick = () => rotate(1);
let dragX = 0, dragT = 0;
const board = $("board");
board.onpointerdown = (e) => { dragX = e.clientX; board.setPointerCapture(e.pointerId); };
board.onpointermove = (e) => {
  if (!board.hasPointerCapture(e.pointerId) || Math.abs(e.clientX - dragX) < 60) return;
  rotate(e.clientX > dragX ? 1 : -1);
  dragX = e.clientX;
};
canvas.onpointerdown = (e) => {
  dragX = e.clientX;
  dragT = e.timeStamp;
  dragging = true;
  speed = 0;
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointerup = canvas.onpointercancel = () => { dragging = false; if (spin) animate(); };
canvas.onpointermove = (e) => {
  if (!canvas.hasPointerCapture(e.pointerId)) return;
  if (spin) {
    const by = (e.clientX - dragX) / 45, dt = (e.timeStamp - dragT) / 1000;
    turnPos += by;
    if (dt > 0) speed = Math.max(-20, Math.min(20, speed * 0.5 + (by / dt) * 0.5));
    dragX = e.clientX;
    dragT = e.timeStamp;
    return drawSpin();
  }
  if (Math.abs(e.clientX - dragX) < 60) return;
  rotate(e.clientX > dragX ? 1 : -1);
  dragX = e.clientX;
};

function renderSpinButton() {
  const now = currentLook();
  spinBtn.hidden = !now?.file || mode === "board";
  const making = !!now?.spin_status && pending(now.spin_status);
  spinBtn.disabled = making;
  spinBtn.textContent = now?.spin ? (playing ? tr("Стоп") : tr("Крутить")) : making ? tr("Готовлю вращение…") : tr("Сделать 360°");
  spinBtn.title = now?.spin || making ? "" : tr("Полный оборот: три генерации");
}
spinBtn.onclick = () => {
  const now = currentLook();
  if (!now) return;
  if (now.spin) { playing = !playing; renderSpinButton(); animate(); }
  else void attempt(call(`looks/${now.id}/spin`, { method: "POST" }));
};

// ---- closet ----

/** The garment itself in all four views, cut out of its layer: nicer on a rail than a photo with a bed sheet behind it. */
type Cut = { src: string; w: number; h: number };
const cutCache = new Map<string, Promise<Cut[]>>();
function cutouts(i: Item): Promise<Cut[]> {
  const file = i.layer!;
  let p = cutCache.get(file);
  if (!p) {
    p = (async () => {
      const image = await pixels(file), { data } = image;
      const boxes: { l: number; t: number; c: OffscreenCanvas }[] = [];
      return Promise.all(Array.from({ length: VIEWS }, async (_, v) => {
        const from = v * COL;
        let l = COL, r = 0, t = H, b = 0;
        for (let y = 0; y < H; y++) for (let x = 0; x < COL; x++) if (data[(y * W + from + x) * 4 + 3]! > 100) {
          l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
        }
        if (l > r) return { src: `/files/${i.photo}`, w: 120, h: 120 };
        let c = new OffscreenCanvas(r - l + 1, b - t + 1);
        c.getContext("2d")!.putImageData(image, -from - l, -t, from + l, t, c.width, c.height);
        boxes[v] = { l, t, c };
        if (v === 3 && i.kind === "accessory" && !i.worn && boxes[0] && c.height < boxes[0].c.height * 0.6) c = scarfBack(boxes[0], boxes[3]!);
        return { src: URL.createObjectURL(await c.convertToBlob()), w: c.width, h: c.height };
      }));
    })();
    p.catch(() => cutCache.delete(file));
    cutCache.set(file, p);
  }
  return p;
}
/**
 * A scarf from behind without a person: the loop around the neck is near, and below it the ends hang further away.
 * The drawn back view has the loop only, as the body hides the ends; they are those of the front, mirrored.
 */
function scarfBack(front: { t: number; c: OffscreenCanvas }, loop: { t: number; c: OffscreenCanvas }): OffscreenCanvas {
  const { width: w, height: h } = front.c, wide = Math.max(w, loop.c.width), top = Math.min(front.t, loop.t);
  // The middle of the neck in the front view: its upper edge, not the ends, which hang unevenly.
  const px = front.c.getContext("2d")!.getImageData(0, 0, w, 12).data;
  let l = w, r = 0;
  for (let p = 0; p < w * 12; p++) if (px[p * 4 + 3]! > 100) { l = Math.min(l, p % w); r = Math.max(r, p % w); }
  const neck = w - 1 - (l + r) / 2, x = Math.round((wide - w) / 2), y = loop.t - top, left = Math.round(x + neck - loop.c.width / 2);
  const out = new OffscreenCanvas(wide, Math.max(front.t + h, loop.t + loop.c.height) - top), ctx = out.getContext("2d")!;
  ctx.setTransform(-1, 0, 0, 1, x + w, front.t - top);
  ctx.drawImage(front.c, 0, 0);
  ctx.resetTransform();
  ctx.clearRect(0, 0, wide, y + loop.c.height / 2); // the front of the neck is behind the loop
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = "#0000002e";
  ctx.fillRect(0, 0, wide, out.height);
  ctx.shadowColor = "#000000a0"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
  ctx.drawImage(loop.c, left, y);
  ctx.shadowColor = "transparent";
  ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(loop.c, left, y);
  return out;
}
function picture(i: Item) {
  const img = el("img", { alt: "", draggable: false });
  if (i.layer) cutouts(i).then((views) => { img.src = views[i.kind === "shoes" ? 1 : 0]!.src; }, () => { img.src = `/files/${i.photo}`; });
  else { img.src = `/files/${i.photo}`; img.className = "photo"; }
  return img;
}

const HANGER = '<svg class="hook" viewBox="0 0 74 34" aria-hidden="true"><path d="M34 9a4 4 0 1 1 5 4c-2 .6-2 2-2 4L8 31h58L37 17"/></svg>';
const CLIPS = '<svg class="hook" viewBox="0 0 74 34" aria-hidden="true"><path d="M34 9a4 4 0 1 1 5 4c-2 .6-2 2-2 4v5M17 22h40M20 22v9M54 22v9"/></svg>';
const WASHER = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="2" width="14" height="16" rx="2.5"/><circle cx="10" cy="11.5" r="3.8"/><path d="M6 5.2h.01M9 5.2h5"/></svg>';
const phase = (s: string) => ({ queued: tr("в очереди"), running: tr("готовится"), failed: tr("ошибка, повторить") })[s] ?? "";
const retry = (table: string, id: string) => attempt(call(`${table}/${id}/retry`, { method: "POST" }));
function remove(table: string, id: string, label: string) {
  if (confirm(tr("Удалить «{0}»? Восстановить будет нельзя.", label))) void attempt(call(`${table}/${id}`, { method: "DELETE" }));
}

function itemCard(i: Item) {
  const label = i.status === "done" ? i.name : phase(i.status), on = i.status === "done" && worn.includes(i.id);
  const main = el("button", { type: "button", title: i.status === "done" ? `${i.name}\n${timesWorn(page, i)}` : label, onclick: () => {
    if (i.status === "failed") void retry("items", i.id);
    else if (i.status !== "done") say(state.figure ? tr("Эта вещь ещё готовится.") : tr("Сначала добавь своё фото: вещи подгоняются по нему."));
    else toggle(i);
  } });
  if (i.hung) {
    const img = el("img", { src: `/files/${i.hung}`, alt: "", draggable: false });
    img.onload = () => { img.style.width = `${img.naturalWidth * 0.31}px`; };
    main.append(img);
  } else {
    main.innerHTML = i.category === "bottom" ? CLIPS : HANGER;
    const img = picture(i);
    // As long as it will be on a wooden hanger, so that neighbours can be compared.
    if (i.layer && HANGS.includes(i.category)) void cutouts(i).then(([front]) => { img.style.width = `${front!.w * 0.446}px`; img.style.height = `${front!.h * 0.446}px`; img.style.maxWidth = "none"; });
    main.append(img);
  }
  main.setAttribute("aria-pressed", String(on));
  main.setAttribute("aria-label", i.name || label);

  const change = (body: unknown) => void attempt(call(`items/${i.id}`, json(body, "PATCH")));
  const someShot = !!(i.fit || i.back), shot = (title: string, side: "fit" | "back"): Entry =>
    ({ title: someShot && !i[side] ? tr("{0}, пока нет", title) : title, run: () => addPhoto(i, side) });
  const menu = menuButton(tr("Что сделать с вещью: {0}", i.name || label), () => [
    ...(i.status === "done" ? [{ title: tr("Описание"), run: () => showAbout(i) }] : []),
    { title: tr("На полку"), kids: Object.entries(KINDS).filter(([k]) => k !== i.kind).map(([kind, k]) => ({ title: tr(k.title), run: () => change({ kind }) })) },
    { title: someShot ? tr("Заменить фото") : tr("Добавить фото"), kids: [shot(tr("На мне"), "fit"), shot(tr("Сзади"), "back")] },
    { title: tr("Удалить вещь"), run: () => remove("items", i.id, i.name || tr("вещь")) },
  ]);
  const node = el("div", { className: `item ${i.hung ? "hung" : ""} ${pending(i.status) || (i.hang_status && pending(i.hang_status)) ? "pending" : i.status} ${i.laundry ? "washing" : ""}` }, main,
    ...(i.laundry ? [el("button", { type: "button", className: "washed", textContent: tr("В стирке"), title: tr("Вернуть из стирки"), ariaLabel: tr("Вернуть из стирки: {0}", i.name),
      onclick: () => change({ laundry: false }) })]
      : [el("div", { className: "more wash" }, el("button", { type: "button", innerHTML: WASHER, title: tr("В стирку"), ariaLabel: tr("В стирку: {0}", i.name || label), onclick: () => change({ laundry: true }) }))]),
    el("div", { className: "more" }, menu), el("small", { textContent: label }));
  node.dataset.on = String(on);
  return node;
}

/** What the stylist knows about a garment. A correction here goes before what was seen in the photo. */
function showAbout(i: Item) {
  const box = $<HTMLDialogElement>("about-dialog"), text = $<HTMLTextAreaElement>("about-text");
  $("about-title").textContent = i.name;
  $("about-hint").textContent = i.about === null ? tr("Описание появится, когда стилист первый раз посмотрит на вещь. Можно написать самому.")
    : tr("По этому тексту стилист подбирает образы, не открывая фото. Если что-то не так, поправь.");
  text.value = i.about ?? "";
  $<HTMLFormElement>("about-form").onsubmit = (e) => {
    e.preventDefault();
    void attempt(call(`items/${i.id}`, json({ about: text.value }, "PATCH")).then(() => box.close()));
  };
  box.showModal();
}
$("about-cancel").onclick = () => $<HTMLDialogElement>("about-dialog").close();

function renderLaundry() {
  const n = state.items.filter((i) => i.laundry).length;
  $("laundry").hidden = !n;
  $("laundry-text").textContent = tr("В стирке: {0}", n);
  $<HTMLInputElement>("use-laundry").checked = state.use_laundry;
}
$<HTMLInputElement>("use-laundry").onchange = (e) => void attempt(call("laundry", json({ use: (e.target as HTMLInputElement).checked })));
$("empty-laundry").onclick = () => void attempt(call("laundry", json({ empty: true })));

const savedShelf = localStorage.getItem("shelf");
let tab: Kind | "all" = isKind(savedShelf) ? savedShelf : "all";

function renderCloset() {
  const mine = state.items.filter((i) => !i.candidate), by = (k: Kind) => mine.filter((i) => i.kind === k);
  const shown = (Object.keys(KINDS) as Kind[]).filter((k) => KINDS[k].always || by(k).length);
  if (tab !== "all" && !shown.includes(tab)) tab = "all";
  const chip = (id: typeof tab, title: string, n: number) => {
    const b = el("button", { type: "button", onclick: () => { tab = id; localStorage.setItem("shelf", id); renderCloset(); } }, title, ...(n ? [el("span", { textContent: String(n) })] : []));
    b.setAttribute("aria-pressed", String(tab === id));
    return b;
  };
  const scroll = $("tabs").scrollLeft;
  $("tabs").replaceChildren(chip("all", tr("Всё"), mine.length), ...shown.map((k) => chip(k, tr(KINDS[k].title), by(k).length)));
  $("tabs").scrollLeft = scroll;

  const kept = new Map([...document.querySelectorAll<HTMLElement>(".shelf")].map((s) => [s.dataset.kind, s.querySelector(".items")!.scrollLeft]));
  const shelf = (id: string, title: string, items: Item[]) => {
    const add = el("label", { className: "file", title: tr("Добавить: {0}", title) }, "+", el("input", { type: "file", accept: "image/*,.heic", multiple: true, ariaLabel: tr("Добавить: {0}", title),
      onchange: (e) => pick(e.target as HTMLInputElement, isKind(id) ? id : null) }));
    const flat = ["shoes", "hat", "accessory", "socks"].includes(id);
    const row = el("div", { className: "items" }, ...(items.length ? items.map(itemCard) : [el("div", { className: "ghost", textContent: tr("Пока пусто") })]));
    const node = el("div", { className: `shelf ${flat ? "flat" : ""} ${tab === "all" ? "" : "open"}` },
      el("h3", {}, title, ...(isKind(id) ? [add] : [])), el("div", { className: "rail" }, row));
    node.dataset.kind = id;
    return node;
  };
  const fresh = mine.filter((i) => !i.kind);
  $("shelves").replaceChildren(
    ...(tab === "all" && fresh.length ? [shelf("new", tr("Новые, раскладываю по полкам"), fresh)] : []),
    ...shown.filter((k) => tab === "all" || k === tab).map((k) => shelf(k, tr(KINDS[k].title), by(k))));
  for (const s of document.querySelectorAll<HTMLElement>(".shelf")) s.querySelector(".items")!.scrollLeft = kept.get(s.dataset.kind) ?? 0;
}

const stepUrls = new Map<string, Promise<string>>();
/** The front of the figure in these clothes as a small picture: the finished photo when there is one, otherwise put together here, without generating. */
function frontOf(file: string | null, items: Item[], l: Look): Promise<string> {
  const style = l.style ? state.styles.find((s) => s.id === l.style)?.sheet : null;
  const key = file ?? [state.figure!.sheet, style, l.tucked, l.swapped, ...items.flatMap((i) => [i.layer, i.worn])].join();
  let p = stepUrls.get(key);
  if (!p) {
    p = (async () => {
      const image = file ? await pixels(file) : await compose(items, l.tucked, !!l.swapped, style);
      const c = new OffscreenCanvas(COL, H);
      c.getContext("2d")!.putImageData(image, 0, 0, 0, 0, COL, H);
      return URL.createObjectURL(await c.convertToBlob());
    })();
    p.catch(() => stepUrls.delete(key));
    stepUrls.set(key, p);
  }
  return p;
}

const lookItems = (l: Look) => state.items.filter((i) => l.item_ids.includes(i.id) && i.status === "done" && i.layer);
const sameIds = (a: string[], b: string[]) => a.toSorted().join() === b.toSorted().join();
/** The finished look for one step of another: the same clothes without what was taken off. */
const stepLook = (l: Look, step: Item[]) => state.looks.find((x) => x.file && x.style === l.style && x.tucked === l.tucked
  && !!x.swapped === (!!l.swapped && canSwap(step)) && sameIds(x.item_ids, step.map((i) => i.id)));

/** One outfit: the whole of it, then what is seen as the upper layers come off one by one. */
function lookCard(l: Look) {
  const items = lookItems(l), steps = undress(items, !!l.swapped);
  const names = l.item_ids.map((id) => state.items.find((i) => i.id === id)?.name ?? tr("удалённая вещь"));
  const upper = new Set<string>();
  const on = l.style === (state.figure?.style_id ?? null) && (alone(lookItems(l)) ? tuckNow() === l.tucked : !!tuckNow() === !!l.tucked) && isSwapped() === (!!l.swapped && canSwap(wornItems()));
  const figures = steps.map((step, n) => {
    const top = outermost(step, !!l.swapped);
    if (top) upper.add(top.id);
    const img = el("img", { alt: "", draggable: false }), text = n === 0 && l.status !== "done" ? phase(l.status) : top?.name ?? names.join(", ");
    if (state.figure?.sheet) void frontOf(n ? stepLook(l, step)?.file ?? null : l.file, step, l).then((src) => { img.src = src; }, (e: Error) => say(e.message, true));
    const b = el("button", { type: "button", title: step.map((i) => i.name).join(", "), onclick: () => wear(l, step) }, el("div", {}, img), el("small", { textContent: text }));
    b.setAttribute("aria-pressed", String(on && sameIds(step.map((i) => i.id), wornItems().map((i) => i.id))));
    return b;
  });
  const rest = l.item_ids.flatMap((id, n) => upper.has(id) ? [] : [names[n]!]);
  return el("div", { className: `look ${l.status === "done" ? "" : l.status}` }, el("div", { className: "steps" }, ...figures), el("p", { textContent: rest.join(", ") }),
    el("button", { type: "button", className: "del", textContent: "×", ariaLabel: tr("Удалить образ: {0}", names.join(", ")), onclick: () => remove("looks", l.id, names.join(", ")) }));
}

function renderLooks() {
  if (!state || $("looks").closest<HTMLElement>("[data-for]")!.hidden) return; // the figures are put together only when they are looked at
  const { looks } = state;
  // A finished look that is a step of a bigger one is shown there, not twice.
  const inside = new Set(looks.flatMap((l) => undress(lookItems(l), !!l.swapped).slice(1).map((step) => stepLook(l, step)?.id)));
  $("no-looks").hidden = !!looks.length;
  $("looks").replaceChildren(...looks.filter((l) => !inside.has(l.id)).map(lookCard));
}

/** The face comes from the finished figure: the photo itself may be too private for a header. */
function avatar(file: string) {
  const face = el("span", { className: "face" }), SIDE = 170, HEAD = 137, JAW = 88; // the square, the head in it from hair to chin, and where the face begins to narrow
  void pixels(file).then((sheet) => {
    // Every figure and haircut has its head at a height of its own.
    const top = topRow(sheet.data, 0), row = extent(sheet.data, 0, top + HEAD / 2);
    const x = (row ? (row[0] + row[1]) / 2 : COL / 2) - SIDE / 2, y = Math.max(0, top + HEAD / 2 - SIDE / 2);
    face.style.background = `${x / (W - SIDE) * 100}% ${y / (H - SIDE) * 100}% / ${W / SIDE * 100}% auto no-repeat url("/files/${file}")`;
    // No neck: below the ears the picture ends along a rounded chin.
    const part = (n: number) => `${n / SIDE * 100}%`, jaw = part(top - y + JAW);
    face.style.mask = `linear-gradient(#000 ${jaw}, transparent 0), radial-gradient(${part(45)} ${part(HEAD - JAW)} at 50% ${jaw}, #000 96%, transparent)`;
  }).catch(() => {});
  return face;
}

function render() {
  const { figure, items } = state;
  renderCloset();
  renderTranslation();
  renderLaundry();
  renderAdvice();
  renderBuying(page);
  renderAdviser(page);
  renderIdeas(page);
  renderMeasures(page);
  renderShops(page, (place) => {
    showIdeas(page, "all");
    choosePlace(page, place);
    $("idea-form").querySelector("textarea")!.focus();
  });
  renderHistory(page);
  renderTrips(page);
  renderStyles(page);
  const now = currentLook();
  renderLooks();

  const face = figure?.sheet && avatar(styleOn(state)?.sheet ?? figure.sheet), change = figure ? tr("Моё фото и стрижка") : tr("Добавить фото");
  $("change-me").replaceChildren(face || change);
  $("change-me").setAttribute("aria-label", change);
  $("hair-hat").hidden = !hats().length;
  if (!figure?.sheet) showHair(false);
  $("empty-add").hidden = !!figure && figure.status !== "failed";
  $("empty-add").textContent = figure ? tr("Повторить") : tr("Добавить моё фото");
  $("empty-text").textContent = !figure ? tr("Встань во весь рост, сфотографируйся и примеряй")
    : figure.status === "failed" ? tr("Фигура не получилась") : tr("Готовлю твою фигуру, это около минуты");

  polish.textContent = now && pending(now.status) ? tr("Делаю фото…") : tr("Сделать фото");
  polish.title = tr("Одна генерация");
  polish.disabled = !wornItems().length || !!(now && pending(now.status));
  const bare = items.filter((i) => i.layer && !i.hung && !i.candidate && HANGS.includes(i.category)), hanging = bare.some((i) => i.hang_status && pending(i.hang_status));
  $("hang").hidden = !bare.length;
  $<HTMLButtonElement>("hang").disabled = hanging;
  $("hang").textContent = hanging ? tr("Развешиваю…") : tr("Повесить на плечики: {0}", bare.length);
  $("hang").title = tr("Генераций: {0}", Math.ceil(bare.length / 4));
  const logged = state.wears.find((w) => w.day === today() && w.item_ids.join() === page.wornKey());
  const real = wornItems().length > 0 && wornItems().every((i) => !i.candidate);
  $("log").hidden = !real;
  $("tuck").hidden = mode === "board" || !canTuck();
  const tuck = TUCKS.find(([t]) => t === tuckChosen())![1];
  $("tuck").replaceChildren(el("span", { textContent: tuck }));
  $("tuck").ariaLabel = `${tr("Как носить верх")}: ${tuck}`;
  $("log").textContent = tr("Сегодня в этом");
  $("log").title = logged ? tr("Убрать из «Истории»") : tr("Записать в «Историю», что сегодня надето это");
  $("log").setAttribute("aria-pressed", String(!!logged));
  $("backup-text").textContent = !items.length && !figure ? tr("Есть копия гардероба? Восстанови её здесь.")
    : tr("Резервная копия: {0}. Храни её не на этом компьютере.", state.backup_at ? dateWithin(new Date(state.backup_at).toLocaleDateString("sv")) : tr("ещё не делалась"));
  renderRack();
  renderSpinButton();
  polish.hidden = mode === "board" || !!now?.file;
  for (const b of document.querySelectorAll<HTMLElement>("[data-mode]")) b.setAttribute("aria-pressed", String(b.dataset.mode === mode));

  const error = state.problem ?? figure?.error ?? now?.error ?? now?.spin_error ?? items.find((i) => i.error)?.error ?? items.find((i) => i.hang_error)?.hang_error;
  const left = items.filter((i) => pending(i.status)).length;
  if (error) say(error, true);
  else say(!left ? hint(now) : figure?.sheet ? tr("Готовлю вещи, осталось {0}. Готовые уже можно надевать.", left) : figure ? "" : tr("Вещи ждут твоего фото: они подгоняются по фигуре."));
  void attempt(draw());
  showMini();
}

/** What is on the figure now and what the button below would give. */
function hint(now: Look | undefined): string {
  if (!state.figure?.sheet || mode === "board" || !wornItems().length || (now && pending(now.status)) || (now?.spin_status && pending(now.spin_status))) return "";
  const finger = matchMedia("(pointer: coarse)").matches;
  if (now?.spin) return finger ? tr("Крути фигуру пальцем") : tr("Крути фигуру мышкой");
  return now?.file ? finger ? tr("Это готовое фото. С 360° его можно крутить пальцем.") : tr("Это готовое фото. С 360° его можно крутить мышкой.") : tr("Это примерка. На фото появятся складки и тени.");
}

/** Goes on without anything else coming off. */
const fits = (item: Item) => putOn(wornItems(), item).length > wornItems().length;

function toggle(item: Item) {
  if (worn.includes(item.id)) worn = worn.filter((id) => id !== item.id);
  else worn = putOn(wornItems(), item).map((i) => i.id);
  // What now has another thing in its place does not come back.
  aside = asideItems().filter(fits).map((i) => i.id);
  changed();
}

const FROM_TOP = ["hat", "accessory", "outer", "sweater", "shirt", "longsleeve", "tshirt", "dress", "pants", "shorts", "skirt", "socks", "shoes"];
/** Everything that is on, beside the figure: a press takes it off, another puts it back. */
function renderRack() {
  const rack = $("rack"), held = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("#rack button")?.dataset.id;
  const place = (i: Item) => FROM_TOP.indexOf(i.kind === "tshirt" && isSwapped() ? "shirt" : i.kind!); // above the longsleeve
  const items = [...wornItems(), ...asideItems()].toSorted((a, b) => place(a) - place(b));
  rack.hidden = !items.length;
  const tiles = items.map((i) => {
    const on = worn.includes(i.id), text = `${on ? tr("Снять") : tr("Надеть обратно")}: ${i.name}`;
    const b = el("button", { type: "button", title: text, ariaLabel: i.name, onclick: () => {
      if (on) { worn = worn.filter((id) => id !== i.id); aside = [...aside, i.id]; }
      else { worn = putOn(wornItems(), i).map((w) => w.id); aside = aside.filter((id) => id !== i.id); }
      changed();
    } }, picture(i));
    b.dataset.id = i.id;
    b.setAttribute("aria-pressed", String(on));
    return b;
  });
  // Between the two that can change places: the upper one is worn over the lower one.
  if (mode !== "board" && canSwap(wornItems())) {
    const lower = items.findLastIndex((i) => worn.includes(i.id) && (i.kind === "tshirt" || i.kind === "longsleeve"));
    const text = isSwapped() ? tr("Надеть лонгслив поверх майки") : tr("Надеть майку поверх лонгслива");
    const b = el("button", { type: "button", className: "swap", title: text, ariaLabel: text, onclick: () => { setSwapped(!isSwapped()); render(); } });
    b.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 16V4M3.5 7.5 7 4l3.5 3.5M13 4v12M9.5 12.5 13 16l3.5-3.5"/></svg>';
    b.dataset.id = "swap";
    tiles.splice(lower, 0, b);
  }
  rack.replaceChildren(...tiles);
  if (held) rack.querySelector<HTMLElement>(`[data-id="${held}"]`)?.focus();
}

/** Puts on one step of an outfit; what it is without stays at hand beside the figure. */
function wear(l: Look, step: Item[]) {
  if (l.status === "failed" && step.length === lookItems(l).length) return void retry("looks", l.id);
  worn = lookItems(l).map((i) => i.id);
  if (canSwap(wornItems())) setSwapped(!!l.swapped); // with everything on: a step may have only one of the pair
  aside = worn.filter((id) => !step.some((i) => i.id === id));
  worn = step.map((i) => i.id);
  setTuck(l.tucked, alone(lookItems(l)));
  changed();
  // The picture shows the haircut it was made with, so put that on too.
  if (l.style !== (state.figure?.style_id ?? null) && (!l.style || state.styles.some((s) => s.id === l.style && s.sheet))) void attempt(call(`styles/${l.style ?? "none"}/wear`, { method: "POST" }));
}

function changed() {
  showMeasures(false); // the figure is what one wants to see now
  localStorage.setItem("worn", JSON.stringify(worn));
  localStorage.setItem("aside", JSON.stringify(aside));
  render();
}

polish.onclick = () => {
  const now = currentLook();
  if (now?.status === "failed") void retry("looks", now.id);
  else void attempt(call("looks", json({ itemIds: wornItems().map((i) => i.id), tucked: tuckNow(), swapped: isSwapped() })));
};

opensMenu($<HTMLButtonElement>("tuck"), tr("Как носить верх"), () => TUCKS.map(([t, title]) => ({ title, on: t === tuckChosen(), run: () => {
  setTuck(t);
  render();
  if (t && !alone(wornItems())) say(tr("Запомнил. Разницу между «Заправлено» и «С напуском» видно, когда сверху ничего нет."));
} })));

$("log").onclick = () => {
  const logged = state.wears.find((w) => w.day === today() && w.item_ids.join() === page.wornKey());
  void attempt(logged ? call(`wears/${logged.id}`, { method: "DELETE" }).then(() => say(tr("Убрано из «Истории»")))
    : call("wears", json({ itemIds: wornItems().map((i) => i.id) })).then(() => say(tr("Записано в «Историю»: неделю не буду советовать этот образ"))));
};

// ---- the small figure on a phone ----

/** The same as in style.css: one column, so the figure goes out of sight above the closet. */
const onPhone = matchMedia("(max-width: 700px) and (orientation: portrait), (max-width: 559px)");
const mini = $<HTMLButtonElement>("mini"), stage = document.querySelector<HTMLElement>(".stage")!;
let away = false;
async function drawMini() {
  mini.hidden = !away || !onPhone.matches || !state?.figure?.sheet;
  if (mini.hidden) return;
  const small = mini.querySelector("canvas")!, ctx = small.getContext("2d")!, key = page.wornKey(), look = currentLook()?.file;
  const image = look ? await pixels(look) : await compose(wornItems(), tuckNow(), isSwapped(), styleOn(state)?.sheet);
  if (key !== page.wornKey()) return; // changed meanwhile, the newer one is on its way
  const whole = await createImageBitmap(image, 0, 0, COL, H);
  ctx.clearRect(0, 0, small.width, small.height);
  ctx.drawImage(whole, 0, 0, small.width, small.height);
}
mini.onclick = () => stage.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
const showMini = () => void attempt(drawMini());
new IntersectionObserver(([e]) => { away = e!.intersectionRatio < 0.3; stage.classList.toggle("away", away); showMini(); }, { threshold: 0.3 }).observe(stage);
onPhone.addEventListener("change", showMini);

// ---- sections and the backup ----

function openPanel(name: string) {
  localStorage.setItem("panel", name);
  for (const b of document.querySelectorAll<HTMLElement>("[data-panel]")) b.setAttribute("aria-selected", String(b.dataset.panel === name));
  for (const p of document.querySelectorAll<HTMLElement>("[data-for]")) p.hidden = p.dataset.for !== name;
  if (name === "looks") renderLooks();
  // On a phone the names of the sections stay at the top: a new one opens from its beginning.
  const closet = document.querySelector(".closet")!;
  if (onPhone.matches && closet.getBoundingClientRect().top < 0) closet.scrollIntoView();
}
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-panel]")) b.onclick = () => openPanel(b.dataset.panel!);
// The section that was open before the page was reloaded.
const panel = localStorage.getItem("panel");
openPanel(document.querySelector(`[data-for="${CSS.escape(panel ?? "")}"]`) ? panel! : "closet");
/** The measurements lie over the figure, where their button is. What is typed stays when they are closed. */
function showMeasures(open: boolean) {
  if (open) showHair(false);
  $("body-sheet").hidden = !open;
  $("open-measures").setAttribute("aria-expanded", String(open));
  for (const id of ["figure", "board", "empty", "rack", "dock"]) $(id).inert = open; // covered, so out of reach of the keyboard too
}
/** Haircuts lie under the head, which comes closer: a choice is seen at once. */
function showHair(open: boolean) {
  const sheet = $("hair-sheet");
  if (sheet.hidden === !open) return;
  sheet.hidden = !open;
  sheet.closest(".stage")!.classList.toggle("hair", open);
  if (!open) return void attempt(draw());
  showMeasures(false);
  pickStyle(null);
  if (mode === "board") setMode("me");
  renderStyles(page);
  void attempt(draw());
  $("close-hair").focus({ preventScroll: true });
}
/** Hats were drawn with the hair pressed under them, so a haircut does not show. */
const hats = () => wornItems().filter((i) => i.category === "accessory" && i.worn);
$("hat-off").onclick = () => {
  const off = hats().map((i) => i.id);
  worn = worn.filter((id) => !off.includes(id));
  aside = [...aside, ...off];
  changed();
};
$("hair-left").onclick = () => $("left").click();
$("hair-right").onclick = () => $("right").click();
$("close-hair").onclick = () => { showHair(false); $("change-me").focus(); };
$("hair-sheet").onkeydown = (e) => { if (e.key === "Escape") $("close-hair").click(); };
$("open-measures").onclick = () => showMeasures(!!$("body-sheet").hidden);
$("close-measures").onclick = () => { showMeasures(false); $("open-measures").focus(); };
$("body-sheet").onkeydown = (e) => { if (e.key === "Escape") $("close-measures").click(); };

// The browser saves the file by itself; ask for the state a little later to show the new date.
$("backup").onclick = () => { window.setTimeout(() => void attempt(call("state")), 3000); };
$<HTMLInputElement>("restore").onchange = async (e) => {
  const input = e.target as HTMLInputElement, file = input.files?.[0];
  input.value = "";
  if (!file || (state.items.length || state.figure) && !confirm(tr("Заменить весь гардероб на тот, что в копии? Нынешний останется в папке рядом с проектом."))) return;
  $("backup-text").textContent = tr("Восстанавливаю…");
  await attempt(call("restore", { method: "POST", body: file }).then(() => say(tr("Гардероб восстановлен."))));
  render();
};

$("hang").onclick = () => void attempt(call("hang", { method: "POST" }));

// ---- theme ----

const themeSelect = $<HTMLSelectElement>("theme");
let sky: Weather | null = null; // the last forecast
themeSelect.append(...Object.entries(CHOICES).map(([value, name]) => el("option", { value, textContent: tr(name) })));
const saved = localStorage.getItem("theme");
themeSelect.value = isChoice(saved) ? saved : "weather";
menuSelect(themeSelect, tr("Тема"));

function applyTheme() {
  const choice = themeSelect.value as Choice, theme = resolve(choice, sky, new Date().getHours()), root = document.documentElement;
  if (root.dataset.theme === theme) return;
  localStorage.setItem("theme-now", theme);
  const set = () => { root.dataset.theme = theme; };
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(set);
  else set();
}
themeSelect.onchange = () => { localStorage.setItem("theme", themeSelect.value); applyTheme(); };

// ---- language ----

const langSelect = $<HTMLSelectElement>("lang"), langDialog = $<HTMLDialogElement>("lang-dialog");
langSelect.append(...Object.entries(LANGS).map(([value, textContent]) => el("option", { value, textContent })));
langSelect.value = language();
menuSelect(langSelect, tr("Язык"));
$("lang-now").textContent = language().toUpperCase();
/** The page is made anew in another language: every text of it, and those of the wardrobe that are already translated. */
const speak = (lang: string) => attempt(call("lang", json({ lang }, "PUT")).then(() => { $<HTMLElement>("lang-error").textContent = ""; }).catch((e: Error) => {
  langSelect.value = language();
  $("lang-error").textContent = e.message;
  throw e;
}));
langSelect.onchange = () => void speak(langSelect.value);
$("lang-choices").replaceChildren(...Object.entries(LANGS).map(([lang, name]) => {
  const b = el("button", { type: "button", className: lang === language() ? "solid" : "", textContent: name, onclick: () => void speak(lang) });
  b.lang = lang;
  b.autofocus = lang === language();
  return b;
}));
// There is no way around the first choice: names and advice are written in it.
langDialog.oncancel = (e) => e.preventDefault();

function renderTranslation() {
  const { untranslated: n, translating } = state;
  $("translate").hidden = !n;
  $("translate-text").textContent = translating.error && !translating.running ? tr("Перевод не закончен: {0}", translating.error)
    : translating.running ? tr("Перевожу гардероб, это около минуты…") : tr("Не переведено названий и описаний: {0}. Перевод делается один раз, картинки остаются.", n);
  const go = $<HTMLButtonElement>("translate-go");
  go.disabled = translating.running;
  go.textContent = translating.running ? tr("Перевожу…") : tr("Перевести");
}
$("translate-go").onclick = () => void attempt(call("translate", { method: "POST" }));

// ---- what to wear today ----

const todayForm = $<HTMLFormElement>("today"), city = $<HTMLInputElement>("city"), occasion = $<HTMLInputElement>("occasion");
city.value = localStorage.getItem("city") ?? "";
let advice: Advice | null = null;
const degrees = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n)}°`;

let asked = 0;
async function loadWeather() {
  const mine = ++asked, name = city.value.trim();
  try {
    const w = await request<Weather>(`weather?${new URLSearchParams({ city: name })}`);
    if (mine !== asked) return;
    // An empty field means the city from data/settings.json.
    city.value ||= w.place;
    localStorage.setItem("city", city.value);
    sky = w;
    applyTheme();
    $("degrees").textContent = degrees(w.max);
    $("sky").textContent = tr("{0}, {1}. Ночью {2}, сейчас ощущается как {3}, осадки {4}%, ветер до {5} м/с.", w.place, w.sky, degrees(w.min), degrees(w.feels), w.rain, w.wind);
    $("today-card").dataset.temp = w.max < 9 ? "cold" : w.max < 19 ? "mild" : "warm";
  } catch (e) {
    if (mine !== asked) return;
    sky = null;
    applyTheme();
    $("degrees").textContent = "";
    $("sky").textContent = (e as Error).message;
    delete $("today-card").dataset.temp;
  }
}
city.onchange = () => { advice = null; $("advice").replaceChildren(); void loadWeather(); };

/** What the outfits on screen were chosen for. */
let advisedFor = "";

function renderAdvice() {
  if (!advice) return;
  const options = advice.outfits.map((o) => outfitButton(page, o.itemIds, o.reason, o.tucked, !!o.swapped)).filter((b) => b !== null);
  $("advice").replaceChildren(el("p", { className: "for", textContent: advisedFor || tr("Обычный день") }),
    ...options, ...(options.length ? [] : [el("p", { textContent: tr("Из этих вещей подходящего образа не вышло.") })]),
    ...(advice.missing ? [el("p", { textContent: advice.missing })] : []),
    ...(advice.changed === null || !options.length ? [] : [el("p", { textContent: advice.changed ? tr("Посмотрел на образы на тебе и поправил: {0}.", advice.changed) : tr("Посмотрел на образы на тебе, менять ничего не стал.") })]));
}

const RECENT = 5, recentList = $("recent"), askedBox = $("asked");
function recentAsks(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem("asks") ?? "[]");
    return Array.isArray(kept) ? kept.filter((x) => typeof x === "string").slice(0, RECENT) : [];
  } catch { return []; }
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
function remember(ask: string) {
  if (ask) localStorage.setItem("asks", JSON.stringify([ask, ...recentAsks().filter((a) => !same(a, ask))].slice(0, RECENT)));
}
/** The last requests under the field; while typing, only those that contain the text. */
function showRecent() {
  const typed = occasion.value.trim().toLowerCase();
  const fitting = recentAsks().filter((a) => a.toLowerCase().includes(typed) && !same(a, typed));
  recentList.replaceChildren(el("small", { textContent: tr("Недавние запросы") }), ...fitting.map((a) => el("button", { type: "button", textContent: a, title: a,
    onclick: () => { occasion.value = a; todayForm.requestSubmit(); } })));
  recentList.hidden = !fitting.length;
}
occasion.onfocus = occasion.onclick = showRecent;
occasion.oninput = () => { if (document.activeElement === occasion) showRecent(); };
askedBox.addEventListener("focusout", (e) => { if (!askedBox.contains(e.relatedTarget as Node | null)) recentList.hidden = true; });
askedBox.addEventListener("keydown", (e) => {
  if (recentList.hidden) return;
  if (e.key === "Escape") { occasion.focus(); recentList.hidden = true; return; }
  const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const stops = [occasion, ...recentList.querySelectorAll("button")];
  stops[Math.max(0, Math.min(stops.length - 1, stops.indexOf(document.activeElement as HTMLButtonElement) + step))]!.focus();
});

todayForm.onsubmit = async (e) => {
  e.preventDefault();
  if (todayForm.inert) return;
  const submit = $<HTMLButtonElement>("advise"), ask = occasion.value.trim(), own = state.items.filter((i) => !i.candidate && i.status === "done" && (state.use_laundry || !i.laundry)).length;
  recentList.hidden = true;
  todayForm.inert = true;
  todayForm.classList.add("busy");
  submit.textContent = tr("Подбираю");
  $("advice").replaceChildren(el("p", { className: "for", textContent: ask || tr("Обычный день") }),
    ...Array.from({ length: 3 }, () => el("div", { className: "waiting" })),
    el("p", { textContent: tr("Смотрю погоду и сочетания, вещей в шкафу: {0}. Потом посмотрю на образы на тебе. Это минута-две.", own) }));
  try {
    advice = await request<Advice>("advice", json({ city: city.value, occasion: ask }));
    advisedFor = ask;
    remember(ask);
    occasion.value = "";
    if (advice.outfits[0]) page.wear(advice.outfits[0].itemIds, advice.outfits[0].tucked, !!advice.outfits[0].swapped); else renderAdvice();
  } catch (err) {
    // The text stays in the field, to try again.
    advice = null;
    $("advice").replaceChildren(el("p", { className: "error", textContent: (err as Error).message }));
  }
  todayForm.inert = false;
  todayForm.classList.remove("busy");
  submit.textContent = tr("Подобрать");
};

// ---- uploads ----

/** One more photo of a garment: on me, for its real length, or from behind. It is drawn again. */
function addPhoto(i: Item, what: "fit" | "back") {
  const input = el("input", { type: "file", accept: "image/*,.heic" });
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    say(tr("Загружаю фото…"));
    await attempt((async () => {
      const form = new FormData();
      form.set("photo", await normalize(file), "photo.jpg");
      await call(`items/${i.id}/${what}`, { method: "POST", body: form });
    })());
  };
  input.click();
}

const dialog = $<HTMLDialogElement>("me-dialog"), form = $<HTMLFormElement>("me-form");
const shots = [...form.querySelectorAll<HTMLInputElement>(".shot input")];
/** Chosen photos, already upright and small: what the tile shows is what gets sent. */
const chosen = new Map<HTMLInputElement, Promise<Blob[]>>();
function clearShot(input: HTMLInputElement) {
  const view = input.parentElement!.querySelector(".view")!;
  for (const img of view.querySelectorAll("img")) URL.revokeObjectURL(img.src);
  view.replaceChildren();
  view.classList.remove("busy");
  chosen.delete(input);
}
for (const input of shots) input.onchange = async () => {
  clearShot(input);
  $("me-error").textContent = "";
  const files = [...input.files!];
  if (!files.length) return;
  const view = input.parentElement!.querySelector(".view")!;
  view.classList.add("busy");
  const ready = files.length > 3 ? Promise.reject(new Error(tr("Фото лица может быть не больше трёх"))) : Promise.all(files.map(normalize));
  chosen.set(input, ready);
  try {
    const blobs = await ready;
    if (chosen.get(input) !== ready) return; // another photo was picked meanwhile
    view.replaceChildren(...blobs.map((b) => el("img", { src: URL.createObjectURL(b), alt: "" })));
    view.classList.remove("busy");
  } catch (err) {
    if (chosen.get(input) !== ready) return;
    clearShot(input);
    input.value = "";
    $("me-error").textContent = (err as Error).message;
  }
};
/** The whole photo set, or the head alone: a haircut does not change the body, so the clothes need not be fitted again. */
let headOnly = false;
function openDialog(head = false) {
  headOnly = head;
  const known = !!state.figure?.sheet, things = state.items.filter((i) => i.layer).length;
  form.classList.toggle("head-only", head);
  for (const input of shots) {
    const face = input.name === "face";
    input.parentElement!.hidden = head && !face;
    input.required = head ? face : input.name === "front";
  }
  $("me-note").hidden = head;
  $("me-title").textContent = head ? tr("Новое лицо или стрижка") : tr("Моё фото");
  $("me-hint").textContent = head ? tr("Сними лицо спереди при ровном свете, а лучше ещё сбоку и затылок: чего не видно, я додумаю.")
    : tr("Стой прямо, руки чуть в стороны, одежда по фигуре, свет ровный.") + (known ? ` ${tr("Без новых фото лица останется нынешнее.")}` : "");
  $("redo").textContent = !known ? "" : head ? tr("Фигура, вещи и готовые образы останутся как есть. Одна генерация.")
    : tr("Все вещи придётся подогнать заново: {0}, до двух генераций на каждую. Готовые образы и примеренные стрижки удалятся.", things);
  $("me-error").textContent = "";
  dialog.showModal();
}
const changeMe = $<HTMLButtonElement>("change-me");
opensMenu(changeMe, tr("Моё фото и стрижка"), () => [
  { title: tr("Примерить стрижку"), run: () => showHair(true) },
  { title: tr("Обновить лицо"), run: () => openDialog(true) },
  { title: tr("Сменить фото и фигуру"), run: () => openDialog() },
]);
const showMenu = changeMe.onclick!;
// Before there is a figure there is nothing to choose from.
changeMe.onclick = (e) => state.figure?.sheet ? showMenu.call(changeMe, e) : openDialog();
$("empty-add").onclick = () => state.figure?.status === "failed" ? void retry("figures", state.figure.id) : openDialog();
$("me-cancel").onclick = () => dialog.close();
dialog.onclose = () => { form.reset(); shots.forEach(clearShot); };
form.onsubmit = async (e) => {
  e.preventDefault();
  const submit = form.querySelector<HTMLButtonElement>("button.solid")!;
  submit.disabled = true;
  try {
    const data = new FormData();
    data.set("note", form.querySelector<HTMLInputElement>("[name=note]")!.value);
    for (const [input, ready] of chosen) for (const photo of await ready) data.append(input.name, photo, `${input.name}.jpg`);
    await call(headOnly ? "figure/face" : "figure", { method: "POST", body: data });
    dialog.close();
    if (headOnly) showHair(true);
  } catch (err) { $("me-error").textContent = (err as Error).message; }
  submit.disabled = false;
};

let poll = 0, last = "";
function apply(next: State) {
  if (next.lang && next.lang !== language() && isLang(next.lang)) {
    localStorage.setItem("lang", next.lang);
    return location.reload();
  }
  if (next.lang) { localStorage.setItem("lang", next.lang); if (langDialog.open) langDialog.close(); }
  else if (!langDialog.open) langDialog.showModal();
  state = next;
  const text = JSON.stringify(next);
  if (text !== last) { last = text; render(); }
  clearTimeout(poll);
  if (next.translating.running || next.hunt?.status === "running" || Object.values(next.matching).some((m) => m.running) || [next.figure, ...next.items, ...next.looks, ...next.styles].some((x) => x?.status && pending(x.status)) || pending(next.figure?.style_status ?? "") || next.looks.some((l) => l.spin_status && pending(l.spin_status)) || next.items.some((i) => i.hang_status && pending(i.hang_status))) {
    poll = window.setTimeout(() => attempt(call("state")), 2000);
  }
}
const pick = initAdd(page);
initTrips(page);
initStyles(page);
initIdeas(page);
initAdviser(page);
initShops(page);
initMeasures(page);
initVoice();
applyTheme();
void loadWeather();
// Keep up with the sky, but never while the city is being typed.
const refreshWeather = () => { if (!document.hidden && document.activeElement !== city) void loadWeather(); };
setInterval(refreshWeather, 15 * 60_000);
document.addEventListener("visibilitychange", refreshWeather);
await attempt(call("state"));
