import { expect, test } from "bun:test";
import { enter, inside, ours, readAccess } from "./access.ts";

const PASSWORD = "correct horse battery", site = readAccess({ HOST: "0.0.0.0", SITE: "https://closet.example.com", PASSWORD }, 4600);
const ask = (headers: Record<string, string>) => new Request("http://x/api/state", { headers });

test("by default only this computer, without a password", () => {
  const a = readAccess({}, 4600);
  expect(a.host).toBe("127.0.0.1");
  expect(inside(a, ask({}))).toBe(true);
  expect(enter(a, "")).toBeNull();
  expect(ours(a, ask({ host: "localhost:4600" }))).toBe(true);
  expect(ours(a, ask({ host: "closet.example.com" }))).toBe(false);
});
test("a network needs a long password, a site needs https", () => {
  for (const env of [{ HOST: "0.0.0.0" }, { SITE: "https://a.pl" }, { HOST: "0.0.0.0", PASSWORD: "short" }, { SITE: "http://a.pl", PASSWORD }]) expect(() => readAccess(env, 4600)).toThrow();
});
test("only our own page may ask", () => {
  expect(ours(site, ask({ host: "closet.example.com", origin: "https://closet.example.com" }))).toBe(true);
  expect(ours(site, ask({ host: "closet.example.com", origin: "https://evil.example" }))).toBe(false);
});
test("the right password opens until the session ends or the password changes", () => {
  expect(enter(site, "wrong password!!")).toBeNull();
  expect(enter(site, undefined)).toBeNull();
  const now = Date.now(), set = enter(site, PASSWORD, now)!, cookie = `other=1; ${set.split(";")[0]}`;
  expect(set).toContain("HttpOnly");
  expect(set).toContain("Secure");
  expect(inside(site, ask({ cookie }), now)).toBe(true);
  expect(inside(site, ask({ cookie }), now + 91 * 86_400_000)).toBe(false);
  expect(inside(site, ask({}), now)).toBe(false);
  expect(inside(site, ask({ cookie: cookie.replace(/=(\d+)\./, (_, n) => `=${Number(n) + 1}.`) }), now)).toBe(false);
  expect(inside({ ...site, password: "another long password" }, ask({ cookie }), now)).toBe(false);
});
