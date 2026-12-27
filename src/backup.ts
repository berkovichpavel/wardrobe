/** The whole wardrobe as one archive: the database and the pictures. */
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Database } from "bun:sqlite";
import { DATA, replaceData, snapshot } from "./db.ts";
import { tr } from "./i18n.ts";
import { RULES } from "./settings.ts";

async function tar(args: string[]): Promise<string> {
  const p = Bun.spawn(["tar", ...args], { env: { ...process.env, COPYFILE_DISABLE: "1" }, stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  if (await p.exited) throw new Error(err.trim().split("\n").at(-1) || "tar");
  return out;
}

/** What the user wrote for themselves; any of them may be missing. */
const OWN = ["settings.json", "packer.md", ...RULES.map((f) => `rules/${f}`)];

/** Work folders are made next to the data, so that moving one into place is a rename. */
const workDir = () => mkdtemp(join(dirname(DATA), ".wardrobe-"));

export async function makeBackup(): Promise<Uint8Array<ArrayBuffer>> {
  const dir = await workDir();
  try {
    snapshot(join(dir, "wardrobe.sqlite"));
    await tar(["-czf", join(dir, "backup.tgz"), "-C", dir, "wardrobe.sqlite", "-C", DATA, "files", ...OWN.filter((f) => existsSync(join(DATA, f)))]);
    return await Bun.file(join(dir, "backup.tgz")).bytes();
  } finally { await rm(dir, { recursive: true, force: true }); }
}

/** Only plain files with the names we make ourselves: an archive could otherwise write anywhere. */
export function safeListing(listing: string): boolean {
  const lines = listing.split("\n").filter(Boolean);
  return lines.length > 0 && lines.every((l) => /^-.* (wardrobe\.sqlite|settings\.json|packer\.md|rules\/(stylist|adviser|packer)\.md|files\/[\w-]+\.(jpg|png))$/.test(l) || /^d.* files\/?$/.test(l))
    && lines.some((l) => l.endsWith(" wardrobe.sqlite"));
}

/** Replaces the wardrobe with the one from an archive. Returns the folder where the previous one is kept. */
export async function restore(archive: Blob): Promise<string> {
  const dir = await workDir();
  const wrong = new Error(tr("Это не похоже на копию гардероба"));
  try {
    const file = join(dir, "in.tgz"), next = join(dir, "data");
    await Bun.write(file, archive);
    if (!safeListing(await tar(["-tvzf", file]).catch(() => ""))) throw wrong;
    await mkdir(join(next, "files"), { recursive: true, mode: 0o700 });
    await tar(["-xzf", file, "-C", next]);
    // It has to open and hold our tables before anything is moved.
    let db: Database | undefined;
    try {
      db = new Database(join(next, "wardrobe.sqlite"), { readonly: true });
      if ((db.query("PRAGMA integrity_check").get() as { integrity_check: string }).integrity_check !== "ok") throw wrong;
      db.query("SELECT count(*) FROM items, figures, looks").get();
    } catch { throw wrong; } finally { db?.close(); }
    // Older copies were made without these: then the present ones stay.
    for (const f of OWN) if (!existsSync(join(next, f)) && existsSync(join(DATA, f))) {
      await mkdir(dirname(join(next, f)), { recursive: true });
      await copyFile(join(DATA, f), join(next, f));
    }
    return replaceData(next);
  } finally { await rm(dir, { recursive: true, force: true }); }
}
