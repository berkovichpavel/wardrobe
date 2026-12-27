/** Finished pictures under names a person can read: data/album/. Hard links to the same files, so they take no extra room. */
import { link, mkdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { all, DATA, pathOf } from "./db.ts";
import { KINDS, type Figure, type Item, type Look, type Style } from "./types.ts";
import { tr } from "./i18n.ts";
import { said } from "./translate.ts";

const clean = (name: string) => name.replace(/[/\\:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").replace(/^[.\s]+/, "").trim().slice(0, 80) || tr("без названия");

async function build(): Promise<void> {
  const next = join(DATA, "album-next"), taken = new Set<string>();
  await rm(next, { recursive: true, force: true });
  await mkdir(next, { recursive: true, mode: 0o700 });
  const folder = (...path: string[]) => {
    let name = join(...path.map(clean));
    for (let n = 2; taken.has(name); n++) name = `${join(...path.map(clean))} (${n})`;
    taken.add(name);
    return name;
  };
  const put = async (dir: string, files: Record<string, string | null>) => {
    const present = Object.entries(files).filter((f): f is [string, string] => !!f[1]);
    if (!present.length) return;
    await mkdir(join(next, dir), { recursive: true });
    for (const [name, file] of present) await link(pathOf(file), join(next, dir, `${name}.png`)).catch(() => {}); // a file may just have been replaced
  };

  for (const f of all<Figure>("SELECT * FROM figures")) await put(clean(tr("Тело")), { [tr("фигура с четырёх сторон")]: f.sheet });
  const items = all<Item>("SELECT * FROM items ORDER BY created_at");
  for (const i of items) if (i.layer) {
    await put(folder(tr(i.candidate ? "Примерка перед покупкой" : "Вещи"), tr(KINDS[i.kind!].title), said(i.name)), {
      [tr("вещь с четырёх сторон")]: i.layer, [tr("на мне с четырёх сторон")]: i.worn, [tr("на вешалке")]: i.hung,
    });
  }
  for (const l of all<Look>("SELECT * FROM looks ORDER BY created_at")) if (l.file) {
    const names = (JSON.parse(l.item_ids as unknown as string) as string[]).map((id) => { const i = items.find((x) => x.id === id); return i ? said(i.name) : tr("удалённая вещь"); });
    await put(folder(tr("Образы"), names.join(", ")), { [tr("образ с четырёх сторон")]: l.file, [tr("полный оборот")]: l.spin });
  }
  for (const s of all<Style>("SELECT * FROM styles ORDER BY created_at")) {
    await put(folder(tr("Стрижки"), s.photos ? `${tr("Новое лицо")} ${new Date(s.created_at).toLocaleDateString("sv")}` : said(s.name)), { [tr("портрет")]: s.face, [tr("на мне с четырёх сторон")]: s.sheet });
  }
  const album = join(DATA, "album");
  await rm(album, { recursive: true, force: true });
  await rename(next, album);
}

let running: Promise<void> | null = null, again = false;
/** Bring the album up to date. Calls that come while it is being built are answered by one more run. */
export function syncAlbum(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    do { again = false; await build().catch((e) => console.error("album", (e as Error).message)); } while (again);
  })().finally(() => { running = null; });
  return running;
}
