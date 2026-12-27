import { tr, translatePage } from "../src/i18n.ts";
import { $, json, request, say } from "./dom.ts";

translatePage();
const form = $<HTMLFormElement>("login"), button = form.querySelector("button")!;
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  button.disabled = true;
  say();
  try {
    await request("login", json({ password: new FormData(form).get("password") }));
    location.replace("/");
  } catch (e) { say(tr((e as Error).message), true); } finally { button.disabled = false; }
});
