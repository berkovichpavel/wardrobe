import { expect, test } from "bun:test";
import { figurePrompt, layerPrompt, newHeadPrompt, wornPrompt } from "./prompts.ts";

test("a photo of the garment worn is warned about as a mirror selfie, under its own number", () => {
  expect(layerPrompt("green", null, true)).toContain("Image 3 shows this same item worn");
  expect(wornPrompt("green", "long", true)).toContain("Image 4 shows this same item worn");
  for (const p of [layerPrompt("green", null, true), wornPrompt("green", "upper", true), wornPrompt("green", "long", true)]) expect(p).toContain("mirror selfie");
  expect(wornPrompt("green", "upper", false)).not.toContain("mirror selfie");
});
test("shoes and hats explain the extra photo only when there is one", () => {
  for (const part of ["feet", "head"] as const) {
    expect(wornPrompt("green", part, true)).toContain("Image 3 shows it worn");
    expect(wornPrompt("green", part, false)).not.toContain("Image 3");
  }
});
test("real length wins over a tidy hem", () => {
  expect(wornPrompt("green", "long", true)).not.toContain("clearly visible");
  expect(wornPrompt("green", "long", false)).toContain("clearly visible");
});
test("close-ups of the face get the numbers they are sent under", () => {
  expect(figurePrompt(true, 3)).toContain("Images 3 to 5 are close-ups");
  expect(figurePrompt(false, 1)).toContain("Image 2 is a close-up");
  expect(figurePrompt(false, 0)).not.toContain("close-up");
});
test("a remark on the build reaches the prompt", () => {
  expect(figurePrompt(true, 3, "плечи шире")).toContain("плечи шире");
  expect(figurePrompt(true, 3)).not.toContain("earlier result");
});
test("a photo of the back is named under the number it is sent under", () => {
  expect(layerPrompt("green", null, false, true)).toContain("Image 3 shows the back");
  expect(layerPrompt("green", null, true, true)).toContain("Image 4 shows the back");
  expect(wornPrompt("green", "upper", true, true)).toContain("Image 4 shows the back");
  expect(wornPrompt("green", "long", true, true)).toContain("Image 5 shows the back");
  expect(wornPrompt("green", "upper", true)).not.toContain("shows the back");
});
test("a new head comes from the new photos and leaves the figure alone", () => {
  expect(newHeadPrompt(1)).toContain("Image 2 is a new close-up photo");
  expect(newHeadPrompt(3)).toContain("Images 2 to 4 are new close-up photos");
  expect(newHeadPrompt(1)).toContain("Keep everything else in image 1 pixel for pixel");
});
