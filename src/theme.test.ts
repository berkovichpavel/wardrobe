import { expect, test } from "bun:test";
import { resolve } from "./theme.ts";

const sky = (now: "clear" | "cloudy" | "wet", day = true) => ({ now, day });

test("a fixed theme ignores weather and time", () => expect(resolve("light", sky("wet", false), 23)).toBe("light"));
test("by time: light by day, dark at night", () => {
  expect([resolve("time", sky("wet"), 3), resolve("time", sky("clear", false), 12)]).toEqual(["light", "dark"]);
});
test("by weather: sun, clouds, rain, night", () => {
  expect([sky("clear"), sky("cloudy"), sky("wet"), sky("clear", false)].map((w) => resolve("weather", w, 12))).toEqual(["light", "dark", "grey", "dark"]);
});
test("without a forecast the clock decides", () => {
  expect([resolve("weather", null, 10), resolve("weather", null, 22), resolve("time", null, 6)]).toEqual(["light", "dark", "dark"]);
});
