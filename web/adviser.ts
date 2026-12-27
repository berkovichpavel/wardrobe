/** Who advises: one choice, shown at every form that asks for advice. Without a second adviser there is nothing to choose. */
import { ADVISERS, type Adviser } from "../src/types.ts";
import { tr } from "../src/i18n.ts";
import { el, json, type Page } from "./dom.ts";
import { opensMenu } from "./menu.ts";

const rows = () => document.querySelectorAll<HTMLElement>("[data-adviser]");

export function initAdviser(page: Page) {
  for (const row of rows()) row.append(el("span", { textContent: tr("Советует") }), opensMenu(el("button", { type: "button", className: "choice" }), tr("Советует"), () =>
    (Object.keys(ADVISERS) as Adviser[]).map((a) => ({ title: ADVISERS[a], on: a === page.state().adviser, run: () => void page.attempt(page.call("adviser", json({ adviser: a }, "PUT"))) }))));
}

export function renderAdviser(page: Page) {
  const { adviser } = page.state();
  for (const row of rows()) {
    row.hidden = !adviser;
    if (!adviser) continue;
    const button = row.querySelector("button")!;
    button.replaceChildren(el("span", { textContent: ADVISERS[adviser] }));
    button.ariaLabel = `${tr("Советует")}: ${ADVISERS[adviser]}`;
  }
}
