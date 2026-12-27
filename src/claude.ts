/** Questions to Claude through Claude Code and the user's own Claude plan. It only advises: it cannot draw. */
import { chmod, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tr } from "./i18n.ts";
import { asJpeg } from "./images.ts";

const VERSION = "2.1.311";
const SUMS: Record<string, string> = {
  x64: "86dc1fcc69498159eaf15f446613e847010f9036bfbbdffd4c49350be8489ada",
  arm64: "2e2496c9a8065df93acb0fca2d341f59a6b8777649b2e025ab8c9bcd5eef61f3",
};
/** Only with a token of the user's own: a Claude that happens to be signed in on this computer may belong to their work. */
const token = process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim();
let bin = process.env.CLAUDE_BIN || Bun.which("claude");

/** An API key would be billed apart from the plan, so nothing of the kind gets through. */
export function claudeEnv(from: Record<string, string | undefined>): Record<string, string | undefined> {
  const env = Object.fromEntries(Object.entries(from).filter(([k]) => !/^(ANTHROPIC|CLAUDE|OPENAI|CODEX)|^PASSWORD$/.test(k)));
  return { ...env, CLAUDE_CODE_OAUTH_TOKEN: from.CLAUDE_CODE_OAUTH_TOKEN?.trim(), DISABLE_UPDATES: "1", DISABLE_TELEMETRY: "1", DISABLE_ERROR_REPORTING: "1" };
}

export const hasClaude = () => !!token && !!bin;

/** In Docker: Claude Code is not ours to give away in the image, so it comes from Anthropic once there is a token, and is checked. */
export async function getClaude(): Promise<void> {
  const dir = process.env.CLAUDE_DIR, sum = SUMS[process.arch];
  if (!token || bin || !dir || process.platform !== "linux" || !sum) return;
  const file = join(dir, `claude-${VERSION}`), next = `${file}.new`;
  if (!await Bun.file(file).exists()) {
    console.log(`Claude Code ${VERSION}: downloading`);
    await rm(dir, { recursive: true, force: true }); // older versions
    await mkdir(dir, { recursive: true });
    const res = await fetch(`https://downloads.claude.ai/claude-code-releases/${VERSION}/linux-${process.arch}/claude`);
    if (!res.ok || !res.body) throw new Error(`Claude Code: ${res.status}`);
    const hash = new Bun.CryptoHasher("sha256"), out = Bun.file(next).writer();
    for await (const part of res.body) { hash.update(part); out.write(part); await out.flush(); }
    await out.end();
    if (hash.digest("hex") !== sum) { await rm(next, { force: true }); throw new Error("Claude Code: wrong checksum"); }
    await chmod(next, 0o755);
    await rename(next, file);
  }
  bin = file;
  console.log(`Claude Code ${VERSION}: ready`);
}

/** Asked for an empty text, Claude sometimes writes a pair of quotes. */
const tidy = (v: unknown): unknown => v === '""' || v === "''" ? "" : Array.isArray(v) ? v.map(tidy)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) : v;

/** The answer among the lines that Claude Code prints. */
export function readAnswer<T>(out: string): T {
  for (const line of out.split("\n")) {
    let e: any;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.type !== "result") continue;
    if (!e.is_error && e.structured_output) return tidy(e.structured_output) as T;
    throw new Error(String(e.result || e.errors?.[0] || tr("Claude не дал ответа")).slice(0, 400));
  }
  throw new Error(tr("Claude не дал ответа"));
}

type More = { images?: string[]; effort?: "low" | "medium"; timeout?: number };
async function claude<T>(prompt: string, schema: object, { images = [], effort = "low", timeout = 90_000 }: More, tools: string[]): Promise<T> {
  if (!hasClaude()) throw new Error(tr("Claude не подключён"));
  const dir = await mkdtemp(join(tmpdir(), "wardrobe-"));
  try {
    const content = [...await Promise.all(images.map(async (i) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: Buffer.from(await asJpeg(i)).toString("base64") } }))), { type: "text", text: prompt }];
    const p = Bun.spawn([bin!, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--json-schema", JSON.stringify(schema),
      "--tools", tools.join(","), ...(tools.length ? ["--allowedTools", ...tools, "--disallowedTools", "WebFetch(domain:localhost)", "WebFetch(domain:127.0.0.1)"] : []),
      "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence", "--model", "sonnet", "--effort", effort,
      "--system-prompt", "You answer one question of a wardrobe app. Do what the message says and give the answer in the required form."], {
      cwd: dir, env: claudeEnv(process.env), stdin: new Blob([JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n"]), stdout: "pipe", stderr: "pipe", timeout,
    });
    const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
    await p.exited;
    if (p.signalCode) throw new Error(tr("Claude не ответил вовремя"));
    if (!out.trim()) throw new Error(err.trim().split("\n").at(-1)?.slice(0, 400) || tr("Claude не дал ответа"));
    return readAnswer<T>(out);
  } finally { await rm(dir, { recursive: true, force: true }); }
}

/** The same two questions as in chatgpt.ts. */
export const ask = <T>(prompt: string, schema: object, more: More = {}): Promise<T> => claude(prompt, schema, more, []);
export const askWeb = <T>(prompt: string, schema: object, timeout = 12 * 60_000): Promise<T> => claude(prompt, schema, { timeout, effort: "medium" }, ["WebSearch", "WebFetch"]);
