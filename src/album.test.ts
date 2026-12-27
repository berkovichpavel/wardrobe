import { expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { syncAlbum } from "./album.ts";
import { DATA, pathOf, run } from "./db.ts";

test("finished pictures are filed by shelf and name, and follow the closet", async () => {
  run("DELETE FROM items");
  const add = async (id: string, name: string) => {
    await Bun.write(pathOf(`${id}.png`), id);
    run("INSERT INTO items (id, photo, name, kind, category, status, layer, worn, created_at) VALUES (?, 'p.jpg', ?, 'pants', 'bottom', 'done', ?, '', 1)", id, name, `${id}.png`);
  };
  await add("a", "Чёрные штаны");
  await add("b", "Чёрные штаны");
  await add("c", "../../злое: имя");
  await syncAlbum();
  const shelf = join(DATA, "album", "Вещи", "Брюки и джинсы");
  expect((await readdir(shelf)).toSorted()).toEqual(["злое имя", "Чёрные штаны", "Чёрные штаны (2)"].toSorted());
  expect(await readdir(join(shelf, "Чёрные штаны"))).toEqual(["вещь с четырёх сторон.png"]);
  run("DELETE FROM items");
  await Promise.all([syncAlbum(), syncAlbum()]);
  expect(await readdir(join(DATA, "album"))).toEqual([]);
});
