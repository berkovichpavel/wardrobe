import { afterAll, expect, test } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { makeBackup, restore } from "./backup.ts";
import { rulesFrom } from "./settings.ts";
import { all, DATA, pathOf, run } from "./db.ts";

// Other tests share this folder and may come later.
process.on("exit", () => rmSync(dirname(DATA), { recursive: true, force: true }));
// The order differs from one computer to another, so nothing of this file may be left for them.
afterAll(() => {
  run("DELETE FROM items");
  for (const own of ["settings.json", "packer.md", "rules"]) rmSync(join(DATA, own), { recursive: true, force: true });
});

run("DELETE FROM items");
const add = (id: string) => run("INSERT INTO items (id, photo, name, status, created_at) VALUES (?, ?, 'вещь', 'done', 1)", id, `${id}.jpg`);
const ids = () => all<{ id: string }>("SELECT id FROM items ORDER BY id").map((i) => i.id);

test("tests never open a real wardrobe", () => expect(DATA.startsWith(tmpdir())).toBe(true));
test("a wardrobe comes back from its copy, and the one it replaces is kept", async () => {
  add("a");
  await Bun.write(pathOf("a.jpg"), "picture");
  const copy = new Blob([await makeBackup()]);
  add("b");
  const kept = await restore(copy);
  expect(ids()).toEqual(["a"]);
  expect(await Bun.file(pathOf("a.jpg")).text()).toBe("picture");
  expect(existsSync(join(kept, "wardrobe.sqlite"))).toBe(true);
  add("c"); // still writable
  expect(ids()).toEqual(["a", "c"]);
});
test("settings and habits travel with the copy, and an older copy without them leaves them alone", async () => {
  const old = new Blob([await makeBackup()]);
  await Bun.write(join(DATA, "settings.json"), '{"city":"A"}');
  await Bun.write(join(DATA, "packer.md"), "habits");
  await Bun.write(join(DATA, "rules", "stylist.md"), "my rules");
  const copy = new Blob([await makeBackup()]);
  await restore(old);
  expect(await Bun.file(join(DATA, "packer.md")).text()).toBe("habits");
  expect(await rulesFrom("stylist.md")).toBe("my rules");
  await Bun.write(join(DATA, "rules", "stylist.md"), "other rules");
  await Bun.write(join(DATA, "settings.json"), '{"city":"B"}');
  await restore(copy);
  expect(await Bun.file(join(DATA, "settings.json")).json()).toEqual({ city: "A" });
  expect(await rulesFrom("stylist.md")).toBe("my rules");
  rmSync(join(DATA, "rules"), { recursive: true });
  expect(await rulesFrom("stylist.md")).toContain("## Colour");
});
test("something else is refused and nothing changes", async () => {
  const before = ids();
  await expect(restore(new Blob(["junk"]))).rejects.toThrow("не похоже");
  expect(ids()).toEqual(before);
});
