import { expect, test } from "bun:test";
import { describeMeasures, readMeasures } from "./measures.ts";

test("measurements are read the way people type them", () => {
  expect(readMeasures({ chest: " 104,5 см ", head: "58", waist: "", size_bottom: "W33 L32", other: "1" })).toEqual({ chest: "104.5", head: "58", size_bottom: "W33 L32" });
  expect(readMeasures(null)).toEqual({});
});
test("a number that cannot be right is refused with its name", () => {
  for (const bad of ["1040", "abc", "-5"]) expect(() => readMeasures({ chest: bad })).toThrow("Обхват груди");
});
test("a girth typed as a width is sent to its own field", () => {
  expect(() => readMeasures({ shoulders: "122" })).toThrow("«Обхват плеч»");
  expect(readMeasures({ shouldergirth: "122", shoulders: "46" })).toEqual({ shouldergirth: "122", shoulders: "46" });
});
test("only what is known goes to the search", () => {
  expect(describeMeasures({ chest: "104", weight: "80", fit: "свободно" })).toBe('- weight: 80 kg\n- chest girth: 104 cm\n- how they like things to fit, in their words: "свободно"');
});
