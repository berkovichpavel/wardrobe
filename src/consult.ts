/** Who advises: outfits, packing, verdicts and the search in shops go to the one the user chose. Pictures, descriptions of garments and translations always come from ChatGPT. */
import * as chatgpt from "./chatgpt.ts";
import * as claude from "./claude.ts";
import { one, run } from "./db.ts";
import { ADVISERS, type Adviser } from "./types.ts";

export const isAdviser = (v: unknown): v is Adviser => typeof v === "string" && Object.hasOwn(ADVISERS, v);
/** A choice made with a token does not outlive the token. */
export const pick = (kept: unknown, connected: boolean): Adviser => connected && isAdviser(kept) ? kept : "chatgpt";
export const adviser = (): Adviser => pick(one<{ value: string }>("SELECT value FROM meta WHERE key = 'adviser'")?.value, claude.hasClaude());
export const chooseAdviser = (a: Adviser) => { run("INSERT OR REPLACE INTO meta VALUES ('adviser', ?)", a); };

const chosen = () => adviser() === "claude" ? claude : chatgpt;
export const ask: typeof chatgpt.ask = (...question) => chosen().ask(...question);
export const askWeb: typeof chatgpt.askWeb = (...question) => chosen().askWeb(...question);
