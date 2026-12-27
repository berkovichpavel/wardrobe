import { Database } from "bun:sqlite";
import { mkdirSync, mkdtempSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Tests get a folder of their own, whatever the environment says: they must never open a real wardrobe.
export const DATA = process.env.NODE_ENV === "test" ? join(mkdtempSync(join(tmpdir(), "wardrobe-test-")), "data")
  : resolve(process.env.DATA_DIR ?? join(import.meta.dir, "..", "data"));
export const FILES = join(DATA, "files");
mkdirSync(FILES, { recursive: true, mode: 0o700 });
export const pathOf = (file: string) => join(FILES, file);

function open(): Database {
  const db = new Database(join(DATA, "wardrobe.sqlite"), { create: true, strict: true });
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS figures (
      id TEXT PRIMARY KEY, front TEXT NOT NULL, back TEXT, status TEXT NOT NULL, sheet TEXT, error TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY, photo TEXT NOT NULL, name TEXT NOT NULL, category TEXT,
      status TEXT NOT NULL, layer TEXT, error TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS looks (
      id TEXT PRIMARY KEY, item_ids TEXT NOT NULL, status TEXT NOT NULL, file TEXT, error TEXT, created_at INTEGER NOT NULL,
      spin_status TEXT, spin TEXT, spin_error TEXT);
    CREATE TABLE IF NOT EXISTS wears (id TEXT PRIMARY KEY, day TEXT NOT NULL, item_ids TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY, city TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, purpose TEXT NOT NULL,
      plan TEXT NOT NULL, packed TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS styles (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, reason TEXT NOT NULL, best INTEGER NOT NULL, face TEXT NOT NULL,
      sheet TEXT, status TEXT, error TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS ideas (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, shop TEXT NOT NULL, url TEXT NOT NULL, photo TEXT, price TEXT NOT NULL,
      old_price TEXT NOT NULL, reason TEXT NOT NULL, item_ids TEXT NOT NULL, item_id TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    -- Generated texts in every language of the site, see translate.ts.
    CREATE TABLE IF NOT EXISTS texts (lang TEXT NOT NULL, source TEXT NOT NULL, text TEXT NOT NULL, PRIMARY KEY (lang, source));
    -- Whatever was being generated when the server stopped starts over.
    UPDATE figures SET status = 'queued' WHERE status = 'running';
    UPDATE items SET status = 'queued' WHERE status = 'running';
    UPDATE looks SET status = 'queued' WHERE status = 'running';
    UPDATE styles SET status = 'queued' WHERE status = 'running';
    UPDATE looks SET spin_status = 'queued' WHERE spin_status = 'running';
    UPDATE meta SET value = json_set(value, '$.status', 'failed', '$.error', 'Поиск прервался. Запусти его ещё раз.') WHERE key = 'hunt' AND value ->> '$.status' = 'running';
  `);

  // Databases made before the closet had shelves.
  if (!db.query("SELECT 1 FROM pragma_table_info('items') WHERE name = 'kind'").get()) {
    db.exec(`ALTER TABLE items ADD COLUMN kind TEXT;
      UPDATE items SET kind = CASE category WHEN 'top' THEN 'sweater' WHEN 'bottom' THEN 'pants' ELSE category END;`);
  }

  // "worn" is '' for things that have no picture on the person, such as bags.
  if (!db.query("SELECT 1 FROM pragma_table_info('items') WHERE name = 'worn'").get()) db.exec("ALTER TABLE items ADD COLUMN worn TEXT");

  if (!db.query("SELECT 1 FROM pragma_table_info('items') WHERE name = 'fit'").get()) db.exec("ALTER TABLE items ADD COLUMN fit TEXT");

  if (!db.query("SELECT 1 FROM pragma_table_info('items') WHERE name = 'back'").get()) db.exec("ALTER TABLE items ADD COLUMN back TEXT");

  if (!db.query("SELECT 1 FROM pragma_table_info('items') WHERE name = 'note'").get()) db.exec("ALTER TABLE items ADD COLUMN note TEXT NOT NULL DEFAULT ''");

  if (!db.query("SELECT 1 FROM pragma_table_info('items') WHERE name = 'hung'").get()) {
    db.exec("ALTER TABLE items ADD COLUMN hung TEXT; ALTER TABLE items ADD COLUMN hang_status TEXT; ALTER TABLE items ADD COLUMN hang_error TEXT");
  }
  db.exec("UPDATE items SET hang_status = 'queued' WHERE hang_status = 'running'");

  if (!db.query("SELECT 1 FROM pragma_table_info('items') WHERE name = 'candidate'").get()) {
    db.exec(`ALTER TABLE items ADD COLUMN candidate INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE items ADD COLUMN price TEXT NOT NULL DEFAULT ''; ALTER TABLE items ADD COLUMN verdict TEXT`);
  }

  if (!db.query("SELECT 1 FROM pragma_table_info('figures') WHERE name = 'faces'").get()) db.exec("ALTER TABLE figures ADD COLUMN faces TEXT NOT NULL DEFAULT '[]'");

  if (!db.query("SELECT 1 FROM pragma_table_info('figures') WHERE name = 'note'").get()) db.exec("ALTER TABLE figures ADD COLUMN note TEXT NOT NULL DEFAULT ''");

  if (!db.query("SELECT 1 FROM pragma_table_info('figures') WHERE name = 'style_id'").get()) {
    db.exec(`ALTER TABLE figures ADD COLUMN style_id TEXT; ALTER TABLE figures ADD COLUMN style_status TEXT;
      ALTER TABLE figures ADD COLUMN style_error TEXT; ALTER TABLE figures ADD COLUMN style_wish TEXT NOT NULL DEFAULT '';
      ALTER TABLE looks ADD COLUMN style TEXT`);
  }
  if (!db.query("SELECT 1 FROM pragma_table_info('looks') WHERE name = 'tucked'").get()) db.exec("ALTER TABLE looks ADD COLUMN tucked INTEGER NOT NULL DEFAULT 0");
  if (!db.query("SELECT 1 FROM pragma_table_info('looks') WHERE name = 'swapped'").get()) db.exec("ALTER TABLE looks ADD COLUMN swapped INTEGER NOT NULL DEFAULT 0");
  db.exec("UPDATE figures SET style_status = 'queued' WHERE style_status = 'running'");

  if (!db.query("SELECT 1 FROM pragma_table_info('ideas') WHERE name = 'checked'").get()) db.exec("ALTER TABLE ideas ADD COLUMN checked INTEGER NOT NULL DEFAULT 0");

  if (!db.query("SELECT 1 FROM pragma_table_info('ideas') WHERE name = 'size'").get()) db.exec("ALTER TABLE ideas ADD COLUMN size TEXT NOT NULL DEFAULT ''");

  if (!db.query("SELECT 1 FROM pragma_table_info('items') WHERE name = 'traits'").get()) db.exec("ALTER TABLE items ADD COLUMN traits TEXT");

  if (!db.query("SELECT 1 FROM pragma_table_info('trips') WHERE name = 'review'").get()) db.exec("ALTER TABLE trips ADD COLUMN info TEXT; ALTER TABLE trips ADD COLUMN review TEXT NOT NULL DEFAULT ''");

  if (!db.query("SELECT 1 FROM pragma_table_info('items') WHERE name = 'about'").get()) db.exec("ALTER TABLE items ADD COLUMN about TEXT; ALTER TABLE items ADD COLUMN laundry INTEGER NOT NULL DEFAULT 0");

  if (!db.query("SELECT 1 FROM pragma_table_info('ideas') WHERE name = 'outfits'").get()) db.exec("ALTER TABLE ideas ADD COLUMN outfits TEXT NOT NULL DEFAULT '[]'");

  if (!db.query("SELECT 1 FROM pragma_table_info('ideas') WHERE name = 'liked'").get()) db.exec("ALTER TABLE ideas ADD COLUMN liked INTEGER NOT NULL DEFAULT 0");

  db.exec("CREATE TABLE IF NOT EXISTS shops (id TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL, open INTEGER NOT NULL, created_at INTEGER NOT NULL)");
  if (!db.query("SELECT 1 FROM pragma_table_info('shops') WHERE name = 'icon'").get()) db.exec("ALTER TABLE shops ADD COLUMN icon TEXT");

  // Close-ups of a new real head: such a "haircut" was not suggested, it is how the user looks now.
  if (!db.query("SELECT 1 FROM pragma_table_info('styles') WHERE name = 'photos'").get()) db.exec("ALTER TABLE styles ADD COLUMN photos TEXT");

  // The heads as they were drawn, large: seen when the figure comes near.
  if (!db.query("SELECT 1 FROM pragma_table_info('styles') WHERE name = 'large'").get()) db.exec("ALTER TABLE styles ADD COLUMN large TEXT");

  // Finds that were shown and removed, so that the search does not bring them back.
  db.exec("CREATE TABLE IF NOT EXISTS removed_ideas (url TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL)");

  // When the way of drawing a garment on the person changes, add the shelves that have to be drawn again.
  const CHANGES = [["pants", "outer"], ["pants"]];
  const { user_version: seen } = db.query<{ user_version: number }, []>("PRAGMA user_version").get()!;
  if (seen < CHANGES.length) {
    const again = CHANGES.slice(seen).flat().map((k) => `'${k}'`).join();
    db.exec(`UPDATE items SET worn = NULL WHERE kind IN (${again});
      UPDATE items SET status = 'queued' WHERE status = 'done' AND layer IS NOT NULL AND worn IS NULL;
      PRAGMA user_version = ${CHANGES.length};`);
  }
  return db;
}

let db = open();

export const all = <T>(sql: string, ...args: any[]) => db.query(sql).all(...args) as T[];
export const one = <T>(sql: string, ...args: any[]) => db.query(sql).get(...args) as T | null;
export const run = (sql: string, ...args: any[]) => db.query(sql).run(...args).changes;

/** A consistent copy of the database in one file. */
export const snapshot = (file: string) => { db.query("VACUUM INTO ?").run(file); };

/** Put another data folder in place of this one. The old one is kept beside it; returns where. */
export function replaceData(dir: string): string {
  const old = `${DATA}-before-restore-${new Date().toISOString().replace(/\D/g, "").slice(0, 17)}`;
  db.close();
  renameSync(DATA, old);
  try {
    renameSync(dir, DATA);
    mkdirSync(FILES, { recursive: true, mode: 0o700 });
    db = open();
  } catch (e) {
    // Whatever went wrong, the wardrobe as it was comes back.
    renameSync(DATA, `${dir}-broken`);
    renameSync(old, DATA);
    db = open();
    throw e;
  }
  return old;
}
