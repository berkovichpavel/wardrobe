import { expect, test } from "bun:test";
import { list } from "./advice.ts";
import { rules, traits, type Seen } from "./stylist.ts";
import type { Item } from "./types.ts";

const seen: Seen = { number: 0, colours: [{ name: "Caramel", hex: "#AB703B", share: 97 }, { name: "Black", hex: "нет", share: 3 }], undertone: "warm", pattern: "", texture: "rib\nknit", shape: "loose",
  style: "casual", formality: 9, warmth: 0, role: "accent", pairs: "navy, cream", avoid: "", about: "Свитер" };

test("a garment is described in one line, with values kept within the scale", () => {
  expect(traits(seen)).toBe("Caramel #AB703B 97%, Black 3%; warm; pattern: none; texture: rib knit; shape: loose; style: casual; formality 5/5; warmth 1/5; accent; goes with: navy, cream");
});
test("the advice sees the description, or the name alone when there is none yet", () => {
  const item = { name: "Свитер", kind: "sweater", category: "top", traits: null } as Item;
  expect(list([item])).toEndWith('0. top, Hoodies and sweaters: "Свитер"');
  expect(list([{ ...item, traits: "Caramel" }])).toEndWith('"Свитер"\n   Caramel');
});
test("the rules are there", async () => expect(await rules()).toContain("## Colour"));
