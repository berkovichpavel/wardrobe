import { expect, test } from "bun:test";
import { pick } from "./consult.ts";

test("Claude advises only when it is chosen and connected", () => {
  expect(pick("claude", true)).toBe("claude");
  expect(pick("claude", false)).toBe("chatgpt");
  for (const kept of [undefined, "chatgpt", "toString", 1]) expect(pick(kept, true)).toBe("chatgpt");
});
