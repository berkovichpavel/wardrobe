/** Image generation through the Codex CLI signed in with a ChatGPT plan, so nothing is billed per image. */
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { tr } from "./i18n.ts";

const BIN = [process.env.CODEX_BIN, Bun.which("codex"), "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex"]
  .find((p): p is string => !!p && existsSync(p));
const OUT = join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "generated_images");
const TIMEOUT = 6 * 60_000;

// Without API keys in the environment Codex can only use the ChatGPT sign-in.
const env = { ...process.env };
delete env.OPENAI_API_KEY;
delete env.CODEX_API_KEY;
for (const k of ["PASSWORD", "CLAUDE_CODE_OAUTH_TOKEN"]) delete env[k]; // none of its business
if (!env.CODEX_ACCESS_TOKEN?.trim()) delete env.CODEX_ACCESS_TOKEN; // an empty line in .env

/** Why generation cannot work right now, or null. In Russian: it is translated where it is shown. */
export async function problem(): Promise<string | null> {
  if (!BIN) return ("Не нашёл Codex. Установи приложение ChatGPT для macOS.");
  const p = Bun.spawn([BIN, "login", "status"], { env, stdout: "pipe", stderr: "pipe" });
  const text = await new Response(p.stdout).text() + await new Response(p.stderr).text();
  if (/using ChatGPT/i.test(text) || (env.CODEX_ACCESS_TOKEN && await p.exited === 0 && !/API key/i.test(text))) return null;
  return process.platform !== "darwin" ? "ChatGPT ещё не подключён. Выполни там, где запущен гардероб: docker compose exec app codex login --device-auth"
    : ("Codex не вошёл через ChatGPT. Открой приложение ChatGPT и войди в аккаунт.");
}

async function codex<T>(o: { prompt: string; images?: string[]; schema?: object; flags?: string[]; effort?: "low" | "medium"; timeout: number },
  read: (r: { thread?: string; message: string; explain: () => Error }) => Promise<T>): Promise<T> {
  const { prompt, images = [], schema, flags = [], effort = "low", timeout } = o;
  if (!BIN) throw new Error(tr("Не нашёл Codex"));
  const dir = await mkdtemp(join(tmpdir(), "wardrobe-"));
  let thread: string | undefined;
  try {
    const args = ["exec", "--json", "--ephemeral", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check",
      "-s", "read-only", "--effort", effort, "-C", dir, ...flags];
    if (schema) {
      await Bun.write(join(dir, "schema.json"), JSON.stringify(schema));
      args.push("--output-schema", join(dir, "schema.json"));
    }
    for (const i of images) args.push("-i", i);
    const p = Bun.spawn([BIN, ...args, "-"], {
      env, stdin: new Blob([prompt]), stdout: "pipe", stderr: "pipe", timeout,
    });
    const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
    const code = await p.exited;
    let message = "", failure = "";
    for (const line of out.split("\n")) {
      let e: any;
      try { e = JSON.parse(line); } catch { continue; }
      if (e.type === "thread.started") thread = e.thread_id;
      if (e.type === "item.completed" && e.item?.type === "agent_message") message = e.item.text;
      if (e.type === "error" || e.type === "turn.failed") failure = e.message ?? e.error?.message ?? failure;
    }
    if (thread && !/^[\w-]+$/.test(thread)) throw new Error(tr("Неожиданный ответ Codex"));
    const explain = () => p.signalCode ? Object.assign(new Error(tr("ChatGPT не ответил вовремя")), { late: true })
      : new Error((failure || message || err.trim().split("\n").at(-1) || tr("Codex завершился с кодом {0}", code)).slice(0, 400));
    if (failure && !message) throw explain();
    return await read({ thread, message, explain });
  } finally {
    await rm(dir, { recursive: true, force: true });
    // Codex keeps its own copy of every picture; these are personal, so drop the one just made.
    if (thread && /^[\w-]+$/.test(thread)) await rm(join(OUT, thread), { recursive: true, force: true });
  }
}

/** Runs one generation. Returns the PNG bytes and the model's closing message. */
export async function generate(prompt: string, images: string[], schema?: object) {
  const text = `${prompt}\n\nAbsolute paths of the attached images, in order:\n${images.map((p, n) => `${n + 1}. ${resolve(p)}`).join("\n")}`;
  const draw = (last: boolean) => codex({ prompt: text, images, schema, timeout: TIMEOUT }, async ({ thread, message, explain }) => {
    const pngs = thread ? (await readdir(join(OUT, thread)).catch(() => [])).filter((f) => f.endsWith(".png")) : [];
    if (pngs.length) return { png: await Bun.file(join(OUT, thread!, pngs.at(-1)!)).bytes(), message };
    const error = explain();
    if (last || "late" in error || /limit/i.test(error.message)) throw error;
    return null;
  });
  // Now and then the model answers in words or stumbles over the tool; asking again helps.
  return (await draw(false) ?? await draw(true))!;
}

/** A question that needs the internet. Looking through shops takes minutes. */
export const askWeb = <T>(prompt: string, schema: object, timeout = 12 * 60_000): Promise<T> =>
  codex({ prompt, schema, flags: ["--web-search", "live", "--disable", "image_generation"], timeout }, async ({ message, explain }) => {
    try { return JSON.parse(message) as T; } catch { throw explain(); }
  });

/** A question with a JSON answer, about pictures if there are any: none is made. */
export const ask = <T>(prompt: string, schema: object, more: { images?: string[]; effort?: "low" | "medium"; timeout?: number } = {}): Promise<T> =>
  codex({ prompt, schema, flags: ["--disable", "image_generation"], timeout: 90_000, ...more }, async ({ message, explain }) => {
    try { return JSON.parse(message) as T; } catch { throw explain(); }
  });
