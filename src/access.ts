/** Who may talk to the server: by default only this computer, on a site of one's own whoever knows the password. */
import { createHmac, timingSafeEqual } from "node:crypto";

export type Access = { /** Where the server listens. */ host: string; /** Addresses the page may be opened at. */ origins: string[]; password: string; secure: boolean };
const DAYS = 90, NAME = "wardrobe";

/** HOST, SITE and PASSWORD from the environment. Refuses to show personal photos to a network without a password. */
export function readAccess(env: Record<string, string | undefined>, port: number): Access {
  const host = env.HOST || "127.0.0.1", password = env.PASSWORD ?? "", origins = [`http://localhost:${port}`, `http://127.0.0.1:${port}`];
  if (env.SITE) {
    const site = new URL(env.SITE);
    if (site.protocol !== "https:") throw new Error("SITE has to start with https://");
    origins.push(site.origin);
  }
  if ((env.SITE || !["127.0.0.1", "localhost", "::1"].includes(host)) && !password) throw new Error("Set PASSWORD: without it anybody on the network could see the wardrobe");
  if (password && password.length < 12) throw new Error("PASSWORD has to be at least 12 characters long");
  return { host, origins, password, secure: !!env.SITE };
}

/** The page is opened at one of our own addresses and asked by our own page. */
export function ours(a: Access, req: Request): boolean {
  const host = req.headers.get("host"), origin = req.headers.get("origin");
  return a.origins.some((o) => new URL(o).host === host) && (!origin || a.origins.includes(origin));
}

const same = (x: string, y: string) => { const a = Buffer.from(x), b = Buffer.from(y); return a.length === b.length && timingSafeEqual(a, b); };
/** Signed with the password itself: a new password ends every session. */
const signed = (a: Access, until: number) => `${until}.${createHmac("sha256", a.password).update(`session ${until}`).digest("hex")}`;
const digest = (text: string) => createHmac("sha256", "compare").update(text).digest("hex");

/** The cookie for the right password, or null. */
export function enter(a: Access, password: unknown, now = Date.now()): string | null {
  if (!a.password || typeof password !== "string" || !same(digest(password), digest(a.password))) return null;
  return `${NAME}=${signed(a, now + DAYS * 86_400_000)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86_400}${a.secure ? "; Secure" : ""}`;
}

export function inside(a: Access, req: Request, now = Date.now()): boolean {
  if (!a.password) return true;
  const given = new RegExp(`(?:^|;\\s*)${NAME}=([^;]+)`).exec(req.headers.get("cookie") ?? "")?.[1] ?? "", until = Number(given.split(".")[0]);
  return until > now && same(given, signed(a, until));
}
