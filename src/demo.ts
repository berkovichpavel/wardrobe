/** The demo: a wardrobe of a made-up person on its own port, apart from the user's. example/ stays as it is, the demo works on a copy in demo/. */
import { existsSync } from "node:fs";
import { cp, rename, rm } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dir, ".."), data = join(root, "demo");
if (!existsSync(join(data, "wardrobe.sqlite"))) {
  // Copied beside it and then renamed: a copy that was cut short is not taken for a wardrobe.
  const next = join(root, ".wardrobe-demo");
  await rm(next, { recursive: true, force: true });
  await cp(join(root, "example"), next, { recursive: true });
  await rename(next, data);
}
process.env.DATA_DIR = data;
process.env.PORT ||= "4601";
await import("./server.ts");
