/** Body measurements: fill in what you know, the search picks sizes by them. */
import { FIELDS } from "../src/measures.ts";
import { $, el, json, type Page } from "./dom.ts";
import { language, tr } from "../src/i18n.ts";

let touched = false; // what is being typed must not be replaced by the saved values

export function initMeasures(page: Page) {
  const form = $<HTMLFormElement>("measure-form"), groups = Map.groupBy(Object.entries(FIELDS), ([, f]) => f.group);
  $("measure-fields").replaceChildren(...[...groups].flatMap(([group, fields]) => [
    el("h3", { textContent: tr(group) }),
    el("div", { className: "measures" }, ...fields.map(([name, f]) => {
      const input = el("input", { name, maxLength: f.range ? 10 : 200, inputMode: f.range ? "decimal" : "text", autocomplete: "off" });
      return el("label", {}, f.range ? `${tr(f.title)}, ${f.unit ? tr("кг") : tr("см")}` : tr(f.title), input, el("small", { textContent: tr(f.hint) }));
    })),
  ]));
  const submit = form.querySelector<HTMLButtonElement>("button.solid")!, note = $("measure-status");
  form.oninput = () => { touched = true; note.textContent = ""; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    submit.disabled = true;
    note.classList.remove("error");
    try {
      const sent = Object.fromEntries(new FormData(form));
      touched = false;
      await page.call("measures", json(sent, "PUT"));
      if (!touched) renderMeasures(page);
      note.textContent = tr("Сохранено");
    } catch (err) {
      touched = true;
      note.textContent = (err as Error).message;
      note.classList.add("error");
    }
    submit.disabled = false;
  };
}

export function renderMeasures(page: Page) {
  if (touched) return;
  const { measures } = page.state();
  for (const input of $("measure-form").querySelectorAll<HTMLInputElement>("input")) input.value = (measures[input.name] ?? "").replace(".", FIELDS[input.name]!.range && language() !== "en" ? "," : ".");
}
