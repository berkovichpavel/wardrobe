import { expect, test } from "bun:test";
import { DEFAULTS, habits, readSettings, settings } from "./settings.ts";

test("without a file there are defaults and no habits", async () => {
  expect(await settings()).toEqual(DEFAULTS);
  expect(await habits()).toBe("");
});
test("settings are read field by field, and wrong ones are left out", () => {
  expect(readSettings({ city: " Berlin ", code: "de", currency: "eur", packing: ["lenses", 1], country: 5 }))
    .toEqual({ ...DEFAULTS, city: "Berlin", code: "DE", currency: "EUR", packing: ["lenses"] });
  expect(readSettings({ currency: "zł" }).currency).toBe("PLN");
  expect(readSettings(null)).toEqual(DEFAULTS);
});
