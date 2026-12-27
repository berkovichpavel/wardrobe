import guide from "../web/guide.html";
import index from "../web/index.html";
import login from "../web/login.html";
import { enter, inside, ours, readAccess } from "./access.ts";
import { syncAlbum } from "./album.ts";
import { advise, judge, pack } from "./advice.ts";
import { makeBackup, restore } from "./backup.ts";
import { problem } from "./chatgpt.ts";
import { getClaude, hasClaude } from "./claude.ts";
import { adviser, chooseAdviser, isAdviser } from "./consult.ts";
import { all, one, pathOf, run } from "./db.ts";
import { findShops, greet, hunt, type Place, NOTHING, visit, type Liked } from "./ideas.ts";
import { toJpeg } from "./images.ts";
import { drop, facesNow, on, pump, replaceFigure } from "./queue.ts";
import { learn } from "./stylist.ts";
import { readInfo } from "./packing.ts";
import { readMeasures, type Measures } from "./measures.ts";
import { readShops, shopOf } from "./shops.ts";
import { byName, POPULAR } from "./catalog.ts";
import { HANGS, isKind, KINDS, type Figure, type Hunt, type Idea, type Item, type Look, type Shop, type State, type Style, type Trip, type Tuck, type Wear } from "./types.ts";
import { DEFAULTS, settings } from "./settings.ts";
import { forecast } from "./weather.ts";
import { isLang, language, tr } from "./i18n.ts";
import { adopt, choose, chosen, inLanguage, said, sign, signAll, translate, work } from "./translate.ts";

const PORT = Number(process.env.PORT ?? 4600);
const ACCESS = readAccess(process.env, PORT);

class Bad extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

async function saveJpeg(blob: unknown): Promise<string> {
  if (!(blob instanceof Blob) || blob.size === 0) throw new Bad(tr("Нет фото"));
  const bytes = await blob.bytes();
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Bad(tr("Ожидался JPEG"));
  const file = `${crypto.randomUUID()}.jpg`;
  await Bun.write(pathOf(file), bytes);
  return file;
}

/** Columns that hold JSON. */
const parse = <T>(row: T, ...columns: (keyof T)[]): T => ({ ...row, ...Object.fromEntries(columns.map((c) => [c, JSON.parse((row[c] as string | null) ?? "null")])) });
function figure(): Figure | null {
  const row = one<Figure>("SELECT * FROM figures ORDER BY created_at DESC");
  return row && parse(row, "faces");
}
const wears = () => all<Wear>("SELECT * FROM wears ORDER BY day DESC, created_at DESC").map((w) => parse(w, "item_ids"));
const meta = (key: string) => one<{ value: string }>("SELECT value FROM meta WHERE key = ?", key)?.value;
/** Garments that are ready to wear and really owned. When outfits may use the laundry, nothing is marked as being there. */
function owned(): Item[] {
  const items = all<Item>("SELECT * FROM items WHERE status = 'done' AND layer IS NOT NULL AND candidate = 0 ORDER BY created_at");
  return meta("use_laundry") === "1" ? items.map((i) => ({ ...i, laundry: 0 })) : items;
}
/** What can be put on now. */
const clean = () => owned().filter((i) => !i.laundry);
const trips = () => all<Trip>("SELECT * FROM trips ORDER BY created_at DESC").map((t) => parse(t, "plan", "packed", "info"));
const shops = () => all<Shop>("SELECT * FROM shops ORDER BY created_at");
const measures = (): Measures => JSON.parse(one<{ value: string }>("SELECT value FROM meta WHERE key = 'measures'")?.value ?? "{}");
/** Today by this computer's clock, YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString("sv");

function needOutfit(items: Item[]): void {
  items = items.filter((i) => !i.laundry);
  const has = (c: string) => items.some((i) => i.category === c);
  if (!has("dress") && !(has("top") && has("bottom"))) throw new Bad(tr("Для образа нужны хотя бы верх и низ. Добавь вещи и дождись, пока они будут готовы. Вещи в стирке не считаются, пока ты их не вернёшь или не разрешишь учитывать."));
}

/** Choosing outfits for a thing that is only being tried on: its id, and how it goes. One at a time. */
const matching = new Map<string, { running: boolean; error: string | null }>();
let turn: Promise<unknown> = Promise.resolve();
function match(id: string): void {
  if (matching.get(id)?.running) return;
  matching.set(id, { running: true, error: null });
  turn = turn.then(async () => {
    const item = one<Item>("SELECT * FROM items WHERE id = ? AND candidate = 1 AND status = 'done' AND layer IS NOT NULL", id);
    if (item) {
      const lang = language(), verdict = await judge(item, owned());
      sign(lang, verdict.reason, ...verdict.outfits.map((o) => o.reason));
      run("UPDATE items SET verdict = ? WHERE id = ? AND candidate = 1", JSON.stringify(verdict), id);
    }
    matching.delete(id);
  }).catch((e: Error) => { console.error("match", e.message); matching.set(id, { running: false, error: e.message }); });
}
on.ready = (id) => {
  const item = one<Item>("SELECT * FROM items WHERE id = ?", id);
  if (!item) return;
  if (item.candidate) match(id);
  else void learn([item]); // so that the first advice does not wait for it
};

let trouble: string | null = null;
/** Read anew whenever the page asks for the state. */
let country = DEFAULTS.code;
/** Everything with generated texts in it, as it was made. */
const made = () => ({
  items: all<Item>("SELECT * FROM items ORDER BY created_at DESC").map((i) => parse(i, "verdict")),
  styles: all<Style>("SELECT * FROM styles ORDER BY created_at").map((s) => parse(s, "photos")),
  ideas: all<Idea>("SELECT * FROM ideas ORDER BY created_at").map((i) => parse(i, "item_ids", "outfits")),
  trips: trips(),
});
function state(): State {
  const { made: own, missing } = inLanguage(made());
  return {
  ...own, untranslated: missing, translating: work, lang: chosen(),
  problem: trouble && tr(trouble),
  figure: figure(),
  looks: all<Look>("SELECT * FROM looks ORDER BY created_at DESC").map((l) => parse(l, "item_ids")),
  shops: shops(), country,
  measures: measures(),
  hunt: JSON.parse(one<{ value: string }>("SELECT value FROM meta WHERE key = 'hunt'")?.value ?? "null"),
  wears: wears(),
  use_laundry: meta("use_laundry") === "1",
  matching: Object.fromEntries(matching),
  adviser: hasClaude() ? adviser() : null,
  backup_at: Number(one<{ value: string }>("SELECT value FROM meta WHERE key = 'backup_at'")?.value ?? 0) || null,
  };
}

const setHunt = (h: Hunt) => run("INSERT OR REPLACE INTO meta VALUES ('hunt', ?)", JSON.stringify(h));
/** How many finds are tried on at once without asking: two pictures each. */
const SHOWN = 2;

/** The find becomes a candidate: it is drawn on the user like any other garment. */
async function tryOn(idea: Idea, photo: string): Promise<void> {
  const id = crypto.randomUUID();
  run(`INSERT INTO items (id, photo, name, kind, status, candidate, price, note, created_at) VALUES (?, ?, ?, ?, 'queued', 1, ?, ?, ?)`,
    id, photo, idea.name, idea.kind, idea.price, "The photo is from a shop. If a model wears the item, take only the item; if there are several, take the one named here: " + idea.name, Date.now());
  run("UPDATE ideas SET item_id = ? WHERE id = ?", id, idea.id);
  pump();
}

/** Take a find away with everything drawn for it, and remember it so that it is not suggested again. False while it is being drawn. */
async function removeIdea(idea: Idea): Promise<boolean> {
  const item = one<Item>("SELECT * FROM items WHERE id = ? AND candidate = 1", idea.item_id);
  if (item?.status === "running") return false;
  run("INSERT OR REPLACE INTO removed_ideas VALUES (?, ?, ?)", idea.url, idea.name, Date.now());
  run("DELETE FROM ideas WHERE id = ?", idea.id);
  if (item) run("DELETE FROM items WHERE id = ?", item.id);
  await drop(idea.photo, ...(item ? [item.photo, item.layer, item.worn, item.hung] : []));
  return true;
}
/** How many removed finds the search is told about by name. The addresses of all of them are checked here. */
const TOLD = 150;

async function lookForIdeas(wish: string, among: Shop[], place: Place): Promise<void> {
  const old = all<Idea>("SELECT * FROM ideas"), lang = language();
  try {
    const known = [...old, ...all<{ name: string }>("SELECT name FROM removed_ideas ORDER BY created_at DESC LIMIT ?", TOLD)].map((i) => i.name);
    // The description is there once the thing has been tried on.
    const liked = all<Liked>("SELECT ideas.name, ideas.kind, items.traits FROM ideas LEFT JOIN items ON items.id = ideas.item_id WHERE liked = 1 ORDER BY ideas.created_at DESC");
    const found = await hunt(owned(), wish, known, liked, among, measures(), place);
    // Asked after the search: something may have been removed during it.
    const finds = found.filter((f) => !one("SELECT 1 FROM ideas WHERE url = ?1 UNION SELECT 1 FROM removed_ideas WHERE url = ?1", f.url));
    if (!finds.length) throw new Error(tr(NOTHING));
    for (const f of finds) sign(lang, f.name, f.reason, f.size, ...f.outfits.map((o) => o.reason));
    const seen = await Promise.all(finds.map(visit));
    // What was neither tried on nor liked makes room for the new finds. Asked of the database: a like may have come during the search.
    for (const i of old) {
      const idea = one<Idea>("SELECT * FROM ideas WHERE id = ? AND item_id IS NULL AND liked = 0", i.id);
      if (idea) await removeIdea(idea);
    }
    let shown = 0;
    for (const [n, f] of finds.entries()) {
      const { photo: bytes, price } = seen[n]!, photo = bytes ? `${crypto.randomUUID()}.jpg` : null, id = crypto.randomUUID();
      if (photo) await Bun.write(pathOf(photo), bytes!);
      run(`INSERT INTO ideas (id, name, kind, shop, url, photo, price, old_price, checked, reason, size, item_ids, outfits, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, f.name, f.kind, f.shop, f.url, photo, price?.price ?? f.price, price?.old ?? f.old_price, price ? 1 : 0, f.reason, f.size, JSON.stringify(f.item_ids), JSON.stringify(f.outfits), Date.now() + n);
      if (photo && shown < SHOWN && figure()) { shown++; await tryOn(one<Idea>("SELECT * FROM ideas WHERE id = ?", id)!, await copy(photo)); }
    }
    setHunt({ status: "done", wish, error: null, at: Date.now() });
  } catch (e) {
    console.error("ideas", (e as Error).message);
    setHunt({ status: "failed", wish, error: (e as Error).message, at: Date.now() });
  }
}

/** The same picture under a name of its own: each owner deletes its file. */
async function copy(file: string): Promise<string> {
  const to = `${crypto.randomUUID()}.jpg`;
  await Bun.write(pathOf(to), Bun.file(pathOf(file)));
  return to;
}

async function api(req: Request, path: string): Promise<Response> {
  const [, , resource, id, action] = path.split("/");
  const route = `${req.method} ${resource}`;
  const ok = () => {
    if (req.method !== "GET") void syncAlbum(); // something may have been moved, renamed or deleted
    return Response.json(state());
  };

  if (route === "GET state") {
    if (trouble) trouble = await problem(); // signed in meanwhile
    country = (await settings().catch(() => null))?.code ?? country;
    return ok();
  }
  if (route === "POST convert") {
    const jpeg = await toJpeg(await req.bytes()).catch(() => { throw new Bad(tr("Не получилось прочитать фото")); });
    return new Response(jpeg as Uint8Array<ArrayBuffer>, { headers: { "Content-Type": "image/jpeg" } });
  }
  if (route === "GET weather") {
    const city = new URL(req.url).searchParams.get("city")?.trim().slice(0, 80)
      || (await settings().catch((e: Error) => { throw new Bad(e.message); })).city;
    if (!city) throw new Bad(tr("Укажи город"));
    return Response.json(await forecast(city).catch((e: Error) => { throw new Bad(e.message, 502); }));
  }
  if (route === "POST advice") {
    const { city, occasion } = await req.json() as { city?: string; occasion?: string };
    if (!city?.trim()) throw new Bad(tr("Укажи город"));
    const items = clean();
    needOutfit(items);
    return Response.json(await advise(items, city.trim().slice(0, 80), (occasion ?? "").trim().slice(0, 400), wears(), today()));
  }
  if (route === "POST wears") {
    const { itemIds } = await req.json() as { itemIds: string[] };
    const ids = [...new Set(itemIds)].toSorted();
    if (!ids.length || ids.some((i) => !one("SELECT 1 FROM items WHERE id = ? AND candidate = 0", i))) throw new Bad(tr("Отметить можно только вещи из шкафа"));
    const key = JSON.stringify(ids);
    if (!one("SELECT 1 FROM wears WHERE day = ? AND item_ids = ?", today(), key)) {
      run("INSERT INTO wears VALUES (?, ?, ?, ?)", crypto.randomUUID(), today(), key, Date.now());
    }
    return ok();
  }
  if (route === "POST trips") {
    const t = await req.json() as Partial<Record<"city" | "start" | "end" | "purpose" | "stay" | "bag" | "ride" | "wash", string>>;
    const city = t.city?.trim().slice(0, 80), purpose = (t.purpose ?? "").trim().slice(0, 400), { start = "", end = "" } = t;
    if (!city) throw new Bad(tr("Укажи город"));
    if (![start, end].every((d) => /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)))) throw new Bad(tr("Укажи даты поездки"));
    const ahead = (Date.parse(end) - Date.parse(today())) / 86_400_000;
    if (start < today() || end < start) throw new Bad(tr("Проверь даты: поездка должна начинаться не раньше сегодня и не позже своего конца"));
    if (ahead > 180) throw new Bad(tr("Собрать можно не раньше чем за полгода"));
    if (Date.parse(end) - Date.parse(start) > 30 * 86_400_000) throw new Bad(tr("Поездку длиннее месяца собери по частям"));
    let given;
    try { given = readInfo(t); } catch (e) { throw new Bad((e as Error).message); }
    const items = clean();
    needOutfit(items);
    const lang = language();
    const { place, info, plan } = await pack(items, { city, start, end, purpose, ...given }, trips(), today());
    run("INSERT INTO trips (id, city, start, end, purpose, plan, packed, info, created_at) VALUES (?, ?, ?, ?, ?, ?, '[]', ?, ?)",
      crypto.randomUUID(), place, start, end, purpose, JSON.stringify(plan), JSON.stringify(info), Date.now());
    signAll(lang, { trips: trips().slice(0, 1) });
    return ok();
  }
  if (route === "PATCH trips" && id) {
    const { packed, review } = await req.json() as { packed?: unknown; review?: unknown };
    if (typeof review === "string") {
      run("UPDATE trips SET review = ? WHERE id = ?", review.trim().slice(0, 2000), id);
      return ok();
    }
    if (!Array.isArray(packed) || packed.some((p) => typeof p !== "string")) throw new Bad(tr("Неверный список"));
    run("UPDATE trips SET packed = ? WHERE id = ?", JSON.stringify(packed.slice(0, 200)), id);
    return ok();
  }
  if (route === "GET backup") {
    const archive = await makeBackup();
    run("INSERT OR REPLACE INTO meta VALUES ('backup_at', ?)", String(Date.now()));
    return new Response(archive, { headers: { "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="garderob-${today()}.tgz"` } });
  }
  if (route === "POST restore") {
    const busy = ["figures", "items", "looks"].some((t) => one(`SELECT 1 FROM ${t} WHERE status = 'running'`))
      || one("SELECT 1 FROM looks WHERE spin_status = 'running'") || one("SELECT 1 FROM styles WHERE status = 'running'") || one("SELECT 1 FROM figures WHERE style_status = 'running'") || one("SELECT 1 FROM items WHERE hang_status = 'running'");
    if (busy) throw new Bad(tr("Сейчас что-то рисуется. Дождись конца и повтори."), 409);
    const kept = await restore(await req.blob()).catch((e: Error) => { throw new Bad(e.message); });
    console.log(tr("Гардероб восстановлен из копии. Прежний лежит в {0}", kept));
    adopt(made());
    pump();
    return ok();
  }
  if (route === "PUT lang") {
    const { lang } = await req.json() as { lang?: unknown };
    if (!isLang(lang)) throw new Bad(tr("Нет такого языка"));
    if (work.running) throw new Bad(tr("Дождись конца перевода"), 409);
    choose(lang);
    return ok();
  }
  if (route === "PUT adviser") {
    const { adviser: next } = await req.json() as { adviser?: unknown };
    if (!isAdviser(next) || !hasClaude()) throw new Bad(tr("Claude не подключён"));
    chooseAdviser(next);
    return ok();
  }
  if (route === "POST translate") {
    void translate(made).then(() => syncAlbum());
    return ok();
  }
  if (route === "PUT measures") {
    let clean: Measures;
    try { clean = readMeasures(await req.json()); } catch (e) { throw new Bad((e as Error).message); }
    run("INSERT OR REPLACE INTO meta VALUES ('measures', ?)", JSON.stringify(clean));
    return ok();
  }
  if (route === "POST shops" && !id) {
    const { links, name } = await req.json() as { links?: unknown; name?: unknown };
    const { pages, names, bad } = readShops(String(links ?? "").slice(0, 8000));
    if (bad.length) throw new Bad(tr("Это не похоже на ссылку: {0}", bad.slice(0, 3).join(", ").slice(0, 120)));
    if (!pages.length && !names.length) throw new Bad(tr("Напиши название магазина или вставь ссылку"));
    if (pages.length + names.length > 20) throw new Bad(tr("За один раз можно подключить до 20 магазинов"));
    const given = pages.length === 1 && !names.length ? String(name ?? "").trim().slice(0, 40) : "";
    const popular = (POPULAR[(await settings()).code] ?? []).flatMap((s) => s.shops);
    const wanted: { url: string; name?: string }[] = pages.map((url) => ({ url, name: given || shopOf(url, popular)?.name }));
    // The user's own and the popular shops are known by name; ChatGPT is asked only about the rest.
    const unknown = names.filter((n) => { const s = byName(n, [...shops(), ...popular]); if (s) wanted.push(s); return !s; });
    // ChatGPT may be out of reach: the shops known without it are added all the same.
    let failed: Error | null = null;
    const looked = unknown.length ? await findShops(unknown).catch((e: Error) => { failed = e; return []; }) : [];
    wanted.push(...looked);
    const lost = unknown.filter((n) => !looked.some((s) => s.asked === n));
    const fresh = wanted.filter((w) => !shopOf(w.url, shops()));
    const found = await Promise.all(fresh.map(async (w) => ({ ...w, shop: await greet(w.url) })));
    let n = 0;
    for (const { url, name, shop } of found) {
      if (!shop) { lost.push(name ?? new URL(url).hostname); continue; }
      if (shopOf(url, shops())) continue; // the same shop twice in one paste, or added meanwhile
      run("INSERT INTO shops (id, name, url, open, icon, created_at) VALUES (?, ?, ?, ?, ?, ?)", crypto.randomUUID(), name || shop.name, url, shop.open, shop.icon, Date.now() + n++);
    }
    if (failed) throw failed;
    if (lost.length) throw new Bad(n ? tr("Подключил, но не нашёл: {0}. Попробуй вставить ссылку.", lost.join(", ")) : tr("Не нашёл: {0}. Попробуй вставить ссылку.", lost.join(", ")));
    if (!n) throw new Bad(wanted.length > 1 ? tr("Эти магазины уже подключены") : tr("Этот магазин уже подключён"));
    return ok();
  }
  if (route === "DELETE shops" && id) {
    run("DELETE FROM shops WHERE id = ?", id);
    return ok();
  }
  if (route === "POST ideas" && !id) {
    const { wish, place } = await req.json() as { wish?: unknown; /** A Place or the id of one shop. */ place?: unknown };
    if (state().hunt?.status === "running") throw new Bad(tr("Уже ищу. Это занимает несколько минут."), 409);
    const own = shops(), one = own.filter((s) => s.id === place);
    if (place && !["any", "mine", "new"].includes(String(place)) && !one.length) throw new Bad(tr("Уже удалено"), 404);
    needOutfit(owned());
    const text = String(wish ?? "").trim().slice(0, 800);
    setHunt({ status: "running", wish: text, error: null, at: Date.now() });
    void lookForIdeas(text, one.length ? one : own, !own.length ? "any" : one.length ? "mine" : (place || "any") as Place);
    return ok();
  }
  if (route === "POST ideas" && action === "try") {
    const idea = one<Idea>("SELECT * FROM ideas WHERE id = ? AND item_id IS NULL", id);
    if (!idea) throw new Bad(tr("Эта вещь уже примеряется"));
    const own = req.headers.get("content-type")?.startsWith("multipart/") ? await saveJpeg((await req.formData()).get("photo")) : null;
    if (!own && !idea.photo) throw new Bad(tr("Магазин не отдал фото. Добавь снимок экрана с этой вещью."));
    if (own) { await drop(idea.photo); run("UPDATE ideas SET photo = ? WHERE id = ?", own, id); }
    await tryOn(idea, await copy(own ?? idea.photo!));
    return ok();
  }
  if (route === "PATCH ideas" && id) {
    const { liked } = await req.json() as { liked?: unknown };
    if (!run("UPDATE ideas SET liked = ? WHERE id = ?", liked === true ? 1 : 0, id)) throw new Bad(tr("Уже удалено"), 404);
    return ok();
  }
  if (route === "DELETE ideas" && !id) {
    // Only what the user saw in the question, and not what was liked or began to be drawn since.
    const { ids } = await req.json() as { ids?: unknown };
    if (!Array.isArray(ids)) throw new Bad(tr("Уже удалено"));
    for (const each of ids) {
      const idea = one<Idea>("SELECT * FROM ideas WHERE id = ? AND liked = 0", String(each));
      if (idea) await removeIdea(idea);
    }
    return ok();
  }
  if (route === "DELETE ideas" && id) {
    const idea = one<Idea>("SELECT * FROM ideas WHERE id = ?", id);
    if (!idea) throw new Bad(tr("Уже удалено"), 404);
    if (!await removeIdea(idea)) throw new Bad(tr("Эта вещь сейчас рисуется. Подожди минуту."), 409);
    return ok();
  }
  if (route === "POST items" && action === "verdict") {
    const item = one<Item>("SELECT * FROM items WHERE id = ? AND candidate = 1 AND status = 'done' AND layer IS NOT NULL", id);
    if (!item) throw new Bad(tr("Дождись, пока вещь будет готова"));
    match(id!);
    return ok();
  }
  if (route === "POST items" && action === "keep") {
    run("UPDATE items SET candidate = 0, verdict = NULL WHERE id = ?", id);
    for (const i of all<Idea>("SELECT * FROM ideas WHERE item_id = ?", id)) { run("DELETE FROM ideas WHERE id = ?", i.id); await drop(i.photo); }
    return ok();
  }
  if (route === "POST figure" && id === "face") {
    // Only the head is new: it goes over the figure like a haircut, so the clothes stay as they are.
    if (figure()?.status !== "done") throw new Bad(tr("Сначала дождись, пока будет готова фигура"));
    const photos: string[] = [];
    if (action === "known") for (const face of facesNow()) photos.push(await copy(face)); // the same photos, for a sharper head
    else for (const face of (await req.formData()).getAll("face").slice(0, 3)) photos.push(await saveJpeg(face));
    if (!photos.length) throw new Bad(tr("Нет фото"));
    run("INSERT INTO styles (id, name, reason, best, face, photos, status, created_at) VALUES (?, '', '', 0, ?, ?, 'queued', ?)", crypto.randomUUID(), photos[0]!, JSON.stringify(photos), Date.now());
    pump();
    return ok();
  }
  if (route === "POST figure") {
    const f = await req.formData();
    const front = await saveJpeg(f.get("front"));
    const back = f.get("back") ? await saveJpeg(f.get("back")) : null, faces: string[] = [];
    for (const face of f.getAll("face").slice(0, 3)) faces.push(await saveJpeg(face)); // five pictures at most go into one generation
    if (!faces.length) for (const face of facesNow()) faces.push(await copy(face)); // another body, the same face
    await replaceFigure(front, back, faces, String(f.get("note") ?? "").trim().slice(0, 1200));
    return ok();
  }
  if (action === "retry" && req.method === "POST" && ["figures", "items", "looks"].includes(resource!)) {
    run(`UPDATE ${resource} SET status = 'queued', error = NULL WHERE id = ? AND status = 'failed'`, id);
    trouble = await problem();
    pump();
    return ok();
  }
  if (route === "POST looks" && action === "spin") {
    run("UPDATE looks SET spin_status = 'queued', spin_error = NULL WHERE id = ? AND status = 'done' AND (spin_status IS NULL OR spin_status = 'failed')", id);
    pump();
    return ok();
  }
  if (route === "POST items" && (action === "fit" || action === "back")) {
    const item = one<Item>("SELECT * FROM items WHERE id = ?", id);
    if (!item) throw new Bad(tr("Вещь не найдена"), 404);
    if (item.status === "running") throw new Bad(tr("Эта вещь сейчас рисуется. Подожди минуту и добавь фото снова."), 409);
    const photo = await saveJpeg((await req.formData()).get("photo"));
    run(`UPDATE items SET ${action} = ?, layer = NULL, worn = NULL, error = NULL, status = 'queued' WHERE id = ?`, photo, id);
    await drop(item[action], item.layer, item.worn);
    pump();
    return ok();
  }
  if (route === "POST hang") {
    run(`UPDATE items SET hang_status = 'queued', hang_error = NULL WHERE hung IS NULL AND layer IS NOT NULL AND candidate = 0
      AND (hang_status IS NULL OR hang_status = 'failed') AND category IN (SELECT value FROM json_each(?))`, JSON.stringify(HANGS));
    pump();
    return ok();
  }
  if (route === "POST items") {
    const f = await req.formData();
    const photo = await saveJpeg(f.get("photo"));
    const kind = isKind(f.get("kind")) ? f.get("kind") as string : null;
    const fit = f.get("fit") ? await saveJpeg(f.get("fit")) : null;
    const back = f.get("back") ? await saveJpeg(f.get("back")) : null;
    run("INSERT INTO items (id, photo, fit, back, note, name, kind, status, candidate, price, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      crypto.randomUUID(), photo, fit, back, String(f.get("note") ?? "").trim().slice(0, 600), "", kind, "queued", f.get("candidate") === "1" ? 1 : 0,
      String(f.get("price") ?? "").trim().slice(0, 40), Date.now());
    pump();
    return ok();
  }
  if (route === "POST styles" && !id) {
    const { wish } = await req.json() as { wish?: unknown };
    if (!run("UPDATE figures SET style_status = 'queued', style_error = NULL, style_wish = ? WHERE status = 'done' AND (style_status IS NULL OR style_status IN ('done', 'failed'))", String(wish ?? "").trim().slice(0, 300))) {
      throw new Bad(tr("Сначала дождись, пока будет готова фигура"));
    }
    pump();
    return ok();
  }
  if (route === "POST styles" && action === "try") {
    run("UPDATE styles SET status = 'queued', error = NULL WHERE id = ? AND sheet IS NULL AND (status IS NULL OR status = 'failed')", id);
    pump();
    return ok();
  }
  if (route === "POST styles" && action === "sharpen") {
    // Drawn again and kept large this time; the old one stays until then.
    run("UPDATE styles SET status = 'queued', error = NULL WHERE id = ? AND sheet IS NOT NULL AND large IS NULL AND status IN ('done', 'failed')", id);
    pump();
    return ok();
  }
  if (route === "POST styles" && action === "wear") {
    if (id !== "none" && !one("SELECT 1 FROM styles WHERE id = ? AND sheet IS NOT NULL", id)) throw new Bad(tr("Эта стрижка ещё не примерена"));
    run("UPDATE figures SET style_id = ?", id === "none" ? null : id);
    return ok();
  }
  if (route === "DELETE styles" && id) {
    const s = one<Style>("SELECT * FROM styles WHERE id = ?", id);
    if (!s) throw new Bad(tr("Уже удалено"), 404);
    run("UPDATE figures SET style_id = NULL WHERE style_id = ?", id);
    run("DELETE FROM styles WHERE id = ?", id);
    await drop(s.face, s.sheet, s.large, ...parse(s, "photos").photos ?? []);
    return ok();
  }
  if (route === "POST looks") {
    const { itemIds, tucked: held, swapped: over } = await req.json() as { itemIds: string[]; tucked?: boolean | Tuck; swapped?: boolean };
    const ids = [...new Set(itemIds)].toSorted(), tucked = held === 2 ? 2 : held ? 1 : 0, swapped = over ? 1 : 0;
    if (!ids.length || ids.some((i) => !one("SELECT 1 FROM items WHERE id = ? AND status = 'done' AND layer IS NOT NULL", i))) throw new Bad(tr("Выбери готовые вещи"));
    const key = JSON.stringify(ids);
    const style = figure()?.style_id ?? null;
    if (!one("SELECT 1 FROM looks WHERE item_ids = ? AND style IS ? AND tucked = ? AND swapped = ?", key, style, tucked, swapped)) {
      run("INSERT INTO looks (id, item_ids, style, tucked, swapped, status, created_at) VALUES (?, ?, ?, ?, ?, 'queued', ?)", crypto.randomUUID(), key, style, tucked, swapped, Date.now());
      pump();
    }
    return ok();
  }
  if (route === "POST laundry") {
    const { use, empty } = await req.json() as { use?: unknown; empty?: unknown };
    if (typeof use === "boolean") run("INSERT OR REPLACE INTO meta VALUES ('use_laundry', ?)", use ? "1" : "0");
    if (empty === true) run("UPDATE items SET laundry = 0");
    return ok();
  }
  if (route === "PATCH items" && id) {
    const { kind, laundry, about } = await req.json() as { kind?: unknown; laundry?: unknown; about?: unknown };
    if (typeof laundry === "boolean") {
      run("UPDATE items SET laundry = ? WHERE id = ? AND candidate = 0", laundry ? 1 : 0, id);
      return ok();
    }
    if (typeof about === "string") {
      const text = about.trim().slice(0, 400), before = one<Item>("SELECT * FROM items WHERE id = ?", id)?.about;
      // Saved without a change, a translation does not take the place of the text it was made from.
      if (before && said(before) === text) return ok();
      sign(language(), text);
      run("UPDATE items SET about = ? WHERE id = ?", text, id);
      return ok();
    }
    if (!isKind(kind)) throw new Bad(tr("Нет такой полки"));
    run("UPDATE items SET kind = ?, category = ? WHERE id = ?", kind, KINDS[kind].category, id);
    // A thing that was only stored has no pictures yet, and trousers moved to the tops have none on the person.
    if (KINDS[kind].category) run("UPDATE items SET status = 'queued' WHERE id = ? AND status = 'done' AND (layer IS NULL OR worn = '')", id);
    pump();
    return ok();
  }
  if (req.method === "DELETE" && id && (resource === "items" || resource === "looks")) {
    const row = one<Partial<Item & Look>>(`SELECT * FROM ${resource} WHERE id = ?`, id);
    if (!row) throw new Bad(tr("Уже удалено"), 404);
    run(`DELETE FROM ${resource} WHERE id = ?`, id);
    await drop(row.photo, row.fit, row.back, row.hung, row.layer, row.worn, row.file, row.spin);
    return ok();
  }
  if (req.method === "DELETE" && id && (resource === "wears" || resource === "trips")) {
    run(`DELETE FROM ${resource} WHERE id = ?`, id);
    return ok();
  }
  throw new Bad(tr("Не найдено"), 404);
}

adopt(made());
trouble = await problem();
const server = Bun.serve({
  hostname: ACCESS.host,
  port: PORT,
  maxRequestBodySize: 2 * 1024 ** 3, // a backup with all pictures
  idleTimeout: 255, // advice waits for ChatGPT, twice when there are new garments
  development: process.env.NODE_ENV !== "production" && { hmr: false },
  routes: { "/": index, "/guide": guide, "/login": login },
  async fetch(req) {
    const url = new URL(req.url);
    // Personal photos: only our own page may talk to the server, and on a site only after the password.
    if (!ours(ACCESS, req)) return new Response("Forbidden", { status: 403 });
    try {
      if (req.method === "POST" && url.pathname === "/api/login") {
        if (!(Number(req.headers.get("content-length")) <= 2000 && req.headers.has("content-length"))) throw new Bad("Неверный пароль", 413);
        const { password } = await req.json() as { password?: unknown }, cookie = enter(ACCESS, password); // the page translates: before signing in it has its own language
        if (cookie) return Response.json({}, { headers: { "Set-Cookie": cookie } });
        await Bun.sleep(1000); // guessing has to be slow
        throw new Bad("Неверный пароль", 401);
      }
      if (!inside(ACCESS, req)) throw new Bad(tr("Нужно войти"), 401);
      const file = /^\/files\/([\w-]+\.(?:jpg|png))$/.exec(url.pathname)?.[1];
      if (file) {
        const f = Bun.file(pathOf(file));
        return (await f.exists()) ? new Response(f, { headers: { "Cache-Control": "private, max-age=31536000" } })
          : new Response("Not found", { status: 404 });
      }
      if (url.pathname.startsWith("/api/")) return await api(req, url.pathname);
      return new Response("Not found", { status: 404 });
    } catch (e) {
      const err = e as Error;
      if (!(err instanceof Bad)) console.error(err);
      return Response.json({ error: err.message }, { status: err instanceof Bad ? err.status : 500 });
    }
  },
});
pump();
void syncAlbum();
void getClaude().catch((e: Error) => console.error(e.message));
// Shops added before there were logos.
for (const s of shops()) if (s.icon === null) void greet(s.url).then((g) => { if (g) run("UPDATE shops SET icon = ? WHERE id = ?", g.icon, s.id); }).catch(() => {});
console.log(`${tr("Гардероб")}: http://localhost:${server.port}`);
if (trouble) console.log(tr(trouble));
