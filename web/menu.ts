import { el } from "./dom.ts";

export type Entry = { title: string; run(): void; /** Given when one of several is chosen: whether it is this one. */ on?: boolean; /** Starts a new group under a line. */ apart?: boolean; /** A small picture before the title. */ mark?: HTMLElement } | { title: string; kids: Entry[] };

const GAP = 8;
/** One menu for the page: it lives outside the cards, so that it stays open when they are drawn anew. */
let root: HTMLElement | null = null, opener: HTMLElement | null = null;

const isOpen = (m: HTMLElement) => m.matches(":popover-open");
const rows = (m: HTMLElement) => [...m.querySelectorAll<HTMLElement>(":scope > button")];

/** Beside its anchor, moved as far as needed to stay in the window and left of `edge`. */
function place(m: HTMLElement, left: number, top: number, flipped: number, edge = innerWidth) {
  // Not getBoundingClientRect: the menu is still growing.
  const width = m.offsetWidth, height = m.offsetHeight, flip = left + width + GAP > edge;
  const x = flip ? flipped - width : left;
  m.style.transformOrigin = flip ? "top right" : "top left";
  m.style.left = `${Math.max(GAP, Math.min(x, edge - width - GAP))}px`;
  m.style.top = `${Math.max(GAP, Math.min(top, innerHeight - height - GAP))}px`;
}

function build(entries: Entry[], label: string): HTMLElement {
  const menu = el("div", { className: "menu", popover: "auto", role: "menu", ariaLabel: label, tabIndex: -1 });
  let timer = 0, current: HTMLElement | null = null;
  const show = (sub: HTMLElement | null, row?: HTMLElement) => {
    clearTimeout(timer);
    if (current && current !== sub) current.hidePopover();
    current = sub;
    if (!sub || !row || isOpen(sub)) return;
    sub.showPopover();
    const r = row.getBoundingClientRect();
    place(sub, r.right + 4, r.top - 6, r.left - 4);
  };
  for (const entry of entries) {
    const row = el("button", { type: "button", role: "menuitem", textContent: entry.title });
    if ("mark" in entry && entry.mark) row.replaceChildren(entry.mark, el("span", { textContent: entry.title }));
    if ("on" in entry) { row.role = "menuitemradio"; row.ariaChecked = String(!!entry.on); }
    if ("apart" in entry && entry.apart) row.className = "apart";
    const sub = "kids" in entry ? build(entry.kids, entry.title) : null;
    if (sub) {
      row.ariaHasPopup = "menu";
      row.ariaExpanded = "false";
      sub.addEventListener("toggle", () => { row.ariaExpanded = String(isOpen(sub)); });
    }
    // The delay lets the mouse cut the corner on its way to the inner list.
    row.onpointerenter = (e) => {
      if (e.pointerType !== "mouse") return;
      clearTimeout(timer);
      timer = window.setTimeout(() => { if (isOpen(menu)) show(sub, row); }, 160);
    };
    row.onclick = () => {
      if (sub) { show(sub, row); rows(sub)[0]?.focus(); }
      else { root?.hidePopover(); if ("run" in entry) entry.run(); }
    };
    menu.append(row, ...(sub ? [sub] : []));
    if (sub) sub.onpointerenter = () => clearTimeout(timer);
  }
  menu.onkeydown = (e) => {
    const all = rows(menu), at = all.indexOf(document.activeElement as HTMLElement);
    if (at < 0 && document.activeElement !== menu) return;
    if (e.key === "ArrowDown") all[(at + 1) % all.length]!.focus();
    else if (e.key === "ArrowUp") all.at(Math.max(at, 0) - 1)!.focus();
    else if (e.key === "ArrowRight" && all[at]?.ariaHasPopup) all[at].click();
    else if (e.key === "ArrowLeft" && menu !== root) { (menu.previousElementSibling as HTMLElement).focus(); menu.hidePopover(); }
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return menu;
}

/** The round "···" button that opens a menu. */
export const menuButton = (label: string, entries: () => Entry[]) => opensMenu(el("button", { type: "button", textContent: "···", ariaLabel: label }), label, entries);

/** Makes a button open a menu. The entries are asked for at the click. */
export function opensMenu(button: HTMLButtonElement, label: string, entries: () => Entry[]) {
  let wasOpen = false;
  button.ariaHasPopup = "menu";
  button.ariaExpanded = "false";
  // The browser closes the menu before the click arrives; a second click must not open it again.
  button.onpointerdown = () => { wasOpen = opener === button && !!root && isOpen(root); };
  button.onclick = (e) => {
    const close = wasOpen;
    wasOpen = false;
    root?.remove();
    root = null;
    button.ariaExpanded = "false";
    if (close) return;
    const menu = root = build(entries(), label);
    opener = button;
    (button.closest("dialog") ?? document.body).append(menu); // everything outside an open dialog is out of reach
    menu.addEventListener("toggle", () => { button.ariaExpanded = String(isOpen(menu)); });
    menu.showPopover();
    const r = button.getBoundingClientRect();
    // A menu of the fitting panel must not cover the wardrobe next to it.
    const panel = button.closest(".stage")?.getBoundingClientRect();
    const below = r.bottom + 6, above = r.top - 6 - menu.offsetHeight;
    place(menu, r.left, below + menu.offsetHeight + GAP > innerHeight && above >= GAP ? above : below, r.right, Math.min(innerWidth, panel?.right ?? innerWidth));
    // After a mouse click no row is lit, or the first one looks chosen. The arrows work from the menu itself.
    (e.detail ? menu : rows(menu)[0])?.focus({ preventScroll: true });
  };
  return button;
}

/** Shows a list of choices as the menu of the page. The select itself stays, out of sight: it keeps the value for the form and for its own onchange. */
export function menuSelect(select: HTMLSelectElement, label: string): HTMLButtonElement {
  const button = el("button", { type: "button", className: "choice" });
  const show = () => {
    const text = select.selectedOptions[0]?.text ?? "";
    button.replaceChildren(el("span", { textContent: text }));
    button.ariaLabel = `${label}: ${text}`;
    button.classList.toggle("unset", !select.value);
  };
  opensMenu(button, label, () => [...select.options].filter((o) => !o.disabled).map((o) => ({ title: o.text, on: o.selected, run: () => {
    if (o.selected) return;
    select.value = o.value;
    button.classList.remove("missing");
    show();
    select.dispatchEvent(new Event("change", { bubbles: true }));
  } })));
  // The browser cannot point at a field that is not seen, so the button takes its place.
  select.addEventListener("invalid", (e) => {
    e.preventDefault();
    button.classList.add("missing");
    if (select.form?.querySelector(":invalid") === select) button.focus();
  });
  select.hidden = true;
  select.before(button); // the first control in a label is the one it belongs to
  show();
  return button;
}

// The menu does not move with the page.
const dismiss = (e: Event) => { if (root && isOpen(root) && !(e.target instanceof Node && root.contains(e.target))) root.hidePopover(); };
document.addEventListener("scroll", dismiss);
document.addEventListener("wheel", dismiss, { passive: true });
window.addEventListener("resize", dismiss);
