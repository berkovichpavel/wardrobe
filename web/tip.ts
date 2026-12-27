import { el } from "./dom.ts";

/** Hints in the look of the site for everything with a title. The browser's own come late and cannot be styled. */
const box = el("div", { className: "tip", popover: "manual", ariaHidden: "true" });
const GAP = 8, ICON = 60; // px: a lower thing has its hint above it, a higher one at its bottom edge

let over: HTMLElement | null = null, text = "", timer = 0, hiddenAt = 0;
let clicked = { x: -1, y: -1 };

/** While the mouse is there the title is taken away, or the browser would show its own as well. */
const watch = new MutationObserver(() => { if (over) take(over); });
function take(e: HTMLElement) {
  text = e.title;
  e.removeAttribute("title");
  watch.takeRecords();
  if (!text) hide(); else if (box.matches(":popover-open")) show();
}

function show() {
  if (!over?.isConnected || !text) return hide();
  const [first, ...rest] = text.split("\n");
  box.replaceChildren(rest.length ? el("strong", { textContent: first! }) : first!, ...rest.map((line) => el("span", { textContent: line })));
  box.showPopover();
  const r = over.getBoundingClientRect(), { width, height } = box.getBoundingClientRect();
  const above = r.top - height - GAP, top = r.height > ICON ? r.bottom + 2 : above < GAP ? r.bottom + GAP : above;
  box.style.left = `${Math.max(GAP, Math.min(r.left + (r.width - width) / 2, innerWidth - width - GAP))}px`;
  box.style.top = `${Math.max(GAP, Math.min(top, innerHeight - height - GAP))}px`;
}

function hide() {
  clearTimeout(timer);
  if (!box.matches(":popover-open")) return;
  box.hidePopover();
  hiddenAt = performance.now();
}

function leave() {
  hide();
  watch.disconnect();
  if (over) { if (text) over.title = text; delete over.dataset.tip; }
  over = null;
  text = "";
}

export function initTips() {
  document.body.append(box);
  document.addEventListener("pointerover", (e) => {
    const next = e.pointerType === "mouse" && e.target instanceof Element ? e.target.closest<HTMLElement>("[title], [data-tip]") : null;
    if (next === over) return;
    leave();
    if (!next) return;
    over = next;
    next.dataset.tip = "";
    take(next);
    watch.observe(next, { attributes: true, attributeFilter: ["title"] });
    // A click draws the cards anew under a mouse that did not move: no hint for that.
    if (e.clientX === clicked.x && e.clientY === clicked.y) return;
    // An icon needs its name at once, and from one to the next there is no wait. A garment and its laundry buttons only when the mouse stays there: they are clear without it.
    timer = window.setTimeout(show, next.matches(".wash button, .washed") ? 2000 : next.offsetHeight > ICON ? 3000 : performance.now() - hiddenAt < 250 ? 0 : 120);
  });
  document.documentElement.addEventListener("pointerleave", leave);
  document.addEventListener("pointerdown", (e) => { clicked = { x: e.clientX, y: e.clientY }; hide(); }, true);
  document.addEventListener("keydown", hide, true);
  document.addEventListener("scroll", hide, true);
}
