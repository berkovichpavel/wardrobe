import { expect, test } from "bun:test";
import { taste } from "./ideas.ts";

test("the search hears what was liked, and may still go beyond it", () => {
  const said = taste([{ name: "Худи Nike", kind: "sweater", traits: "shape: oversized" }, { name: "Кеды", kind: "shoes", traits: null }]);
  expect(said).toContain('- "Худи Nike": shape: oversized\n- "Кеды"\n');
  expect(said).toContain("a hint, not a limit");
});
test("without likes the taste is read from the wardrobe alone", () => {
  expect(taste([])).not.toContain("liked");
  expect(taste([])).toContain("a hint, not a limit");
});
