/** Adding garments: for each one its photo and, if there is one, a photo of it worn, so that it is drawn once and in its real size. */
import { isKind, KINDS, sockNote, SOCKS, type Kind } from "../src/types.ts";
import { $, el, type Page } from "./dom.ts";
import { menuSelect } from "./menu.ts";
import { normalize } from "./photo.ts";
import { tr } from "../src/i18n.ts";

type Row = { photo: Blob; fit: Blob | null; back: Blob | null; kind: HTMLSelectElement; height: HTMLSelectElement; node: HTMLElement };

export function initAdd(page: Page) {
  const dialog = $<HTMLDialogElement>("add-dialog"), form = $<HTMLFormElement>("add-form"), list = $("add-list"), error = $("add-error");
  const submit = $<HTMLButtonElement>("add-submit"), price = $<HTMLInputElement>("add-price");
  let rows: Row[] = [], candidate = false;

  const label = () => {
    const n = rows.length;
    submit.disabled = !n;
    submit.textContent = candidate ? tr("Примерить") : n > 1 ? tr("Добавить: {0}", n) : tr("Добавить");
    const drawn = rows.length;
    $("add-cost").textContent = drawn ? tr("Генераций: около {0}.", drawn * 2) : "";
  };

  async function add(file: File, kind: Kind | null) {
    const photo = await normalize(file);
    const select = el("select", { ariaLabel: tr("Полка"), onchange: () => { heightButton.hidden = select.value !== "socks"; } }, el("option", { value: "", textContent: tr("Полка: определить самому") }),
      ...Object.entries(KINDS).map(([value, k]) => el("option", { value, textContent: tr(k.title) })));
    select.value = kind ?? "";
    // Socks need no photo on the leg: it is enough to say which ones they are like.
    const height = el("select", { ariaLabel: tr("Высота носков") }, el("option", { value: "", textContent: tr("Высота: по фото") }),
      ...SOCKS.map((s) => el("option", { value: String(s.cm), textContent: tr(s.title) })));
    const choices = el("div", { className: "choices" }, select, height);
    menuSelect(select, tr("Полка"));
    const heightButton = menuSelect(height, tr("Высота носков"));
    heightButton.hidden = kind !== "socks";
    const extra = (what: "fit" | "back", text: string, name: string) => {
      const image = el("img", { alt: name, hidden: true }), caption = el("span", { textContent: text });
      const input = el("input", { type: "file", accept: "image/*,.heic", ariaLabel: tr("Фото: {0}", name) });
      input.onchange = async () => {
        const f = input.files?.[0];
        if (!f) return;
        try {
          const blob = row[what] = await normalize(f);
          image.src = URL.createObjectURL(blob);
          image.hidden = false;
          caption.hidden = true;
        } catch (e) { error.textContent = (e as Error).message; }
      };
      return el("label", { className: "file fit" }, caption, image, input);
    };
    const node = el("div", { className: "add-row" }, el("img", { src: URL.createObjectURL(photo), alt: tr("Вещь") }),
      extra("back", tr("+ сзади"), tr("вещь сзади")), extra("fit", tr("+ на мне"), tr("вещь на мне")), choices);
    const row: Row = { photo, fit: null, back: null, kind: select, height, node };
    node.append(el("button", { type: "button", className: "del", textContent: "×", ariaLabel: tr("Убрать"), onclick: () => {
      rows = rows.filter((r) => r !== row);
      node.remove();
      label();
    } }));
    rows.push(row);
    list.append(node);
    label();
  }

  async function open(files: File[], kind: Kind | null, buying: boolean) {
    candidate = buying;
    rows = [];
    list.replaceChildren();
    error.textContent = "";
    price.value = "";
    $("add-title").textContent = buying ? tr("Проверить покупку") : tr("Новые вещи");
    $("add-hint").textContent = buying ? tr("Вещь примерится на тебе и подождёт решения отдельно от шкафа. Подойдёт картинка из магазина.")
      : tr("Добавь фото, где вещь на тебе: по нему видно настоящую длину и ширину. Без него размер будет прикидкой. Фото сзади нужно, если там логотип или рисунок.");
    $("add-price-label").hidden = !buying;
    label();
    dialog.showModal();
    for (const f of files) await add(f, kind).catch((e: Error) => { error.textContent = `${f.name}: ${e.message}`; });
  }

  const pick = (input: HTMLInputElement, kind: Kind | null, buying = false) => {
    const files = [...input.files ?? []];
    input.value = "";
    if (files.length) void open(files, kind, buying);
  };
  $<HTMLInputElement>("add-items").onchange = (e) => pick(e.target as HTMLInputElement, null);
  $<HTMLInputElement>("add-candidate").onchange = (e) => pick(e.target as HTMLInputElement, null, true);
  $("add-cancel").onclick = () => dialog.close();
  dialog.onclose = () => { for (const img of list.querySelectorAll("img")) URL.revokeObjectURL(img.src); list.replaceChildren(); };

  form.onsubmit = async (e) => {
    e.preventDefault();
    submit.disabled = true;
    error.textContent = "";
    // Rows leave the list one by one, so after a failure only the rest is sent again.
    for (const row of [...rows]) {
      const data = new FormData();
      data.set("photo", row.photo, "photo.jpg");
      if (row.fit) data.set("fit", row.fit, "fit.jpg");
      if (row.back) data.set("back", row.back, "back.jpg");
      if (isKind(row.kind.value)) data.set("kind", row.kind.value);
      if (row.kind.value === "socks" && row.height.value) data.set("note", sockNote(Number(row.height.value), Number(page.state().measures.height) || undefined));
      if (candidate) { data.set("candidate", "1"); data.set("price", price.value); }
      try { await page.call("items", { method: "POST", body: data }); } catch (err) { error.textContent = (err as Error).message; break; }
      rows = rows.filter((r) => r !== row);
      row.node.remove();
    }
    label();
    if (!rows.length) dialog.close();
  };
  return pick;
}
