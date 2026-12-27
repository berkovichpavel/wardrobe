import { expect, test } from "bun:test";
import { layerWords, readLayers, type Layers } from "./adviser.ts";

const cold: Layers = { base: "none", warm: true, outer: "warm", bottom: "long" };
test("the advice names the layers in words", () => {
  expect(layerWords(cold)).toBe("sweater or hoodie + warm jacket");
  expect(layerWords({ base: "tshirt", warm: false, outer: "none", bottom: "short" })).toBe("T-shirt + shorts");
});
test("a jacket is not worn on bare skin, and every day has an answer", () => {
  const on = (day: string, more: Partial<Layers> = {}) => ({ ...cold, ...more, day });
  expect(readLayers([on("b", { warm: false }), on("a"), on("a")], ["a", "b"])).toEqual([cold, { ...cold, warm: false, base: "tshirt" }]);
  expect(readLayers([on("a")], ["a", "b"])).toBeNull();
});
