import { expect, test } from "bun:test";
import { claudeEnv, readAnswer } from "./claude.ts";

test("Claude gets the token of the plan and no key that is billed apart", () => {
  const env = claudeEnv({ PATH: "/bin", ANTHROPIC_API_KEY: "k", ANTHROPIC_BASE_URL: "x", CLAUDE_CODE_USE_BEDROCK: "1", CODEX_ACCESS_TOKEN: "c", PASSWORD: "p", CLAUDE_CODE_OAUTH_TOKEN: " t " });
  expect(env.PATH).toBe("/bin");
  expect(env.CLAUDE_CODE_OAUTH_TOKEN).toBe("t");
  for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "CLAUDE_CODE_USE_BEDROCK", "CODEX_ACCESS_TOKEN", "PASSWORD"]) expect(env[k]).toBeUndefined();
});
test("the answer is found among other lines, an error is told", () => {
  const line = (o: object) => JSON.stringify({ type: "result", ...o });
  expect(readAnswer<{ a: number }>(`noise\n{"type":"system"}\n${line({ structured_output: { a: 1 } })}\n`)).toEqual({ a: 1 });
  expect(readAnswer<object>(line({ structured_output: { missing: '""', list: [{ why: "a" }, { why: "''" }] } }))).toEqual({ missing: "", list: [{ why: "a" }, { why: "" }] });
  expect(() => readAnswer(line({ is_error: true, result: "limit reached" }))).toThrow("limit reached");
  expect(() => readAnswer("")).toThrow();
});
