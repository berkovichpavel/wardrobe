/** Dictation for text fields, with the speech recognition built into Chrome. Where there is none, no button is shown. */
import { el, say } from "./dom.ts";
import { language, tr } from "../src/i18n.ts";

type Result = { isFinal: boolean; 0: { transcript: string } };
type Recognition = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void;
  onresult: ((e: { results: ArrayLike<Result> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const Speech = (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition;
const MIC = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7.25" y="2.5" width="5.5" height="9" rx="2.75"/><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5"/></svg>';

let stop: (() => void) | null = null, live: Recognition | null = null;

/** End dictation and take nothing more from it: what was said so far stays in the field. */
function hush() {
  if (live) live.onresult = null;
  stop?.();
}

/** Add a microphone to every field marked with data-voice on the page as it is now. */
export function initVoice() {
  for (const field of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-voice]")) addVoice(field);
  // Any button, a sent form or a closed dialog ends dictation, before their own handlers read the field.
  document.addEventListener("click", (e) => { if ((e.target as Element).closest("button:not(.mic)")) hush(); }, true);
  document.addEventListener("submit", hush, true);
  document.addEventListener("close", hush, true);
}

/** A microphone for one field inside a label. What is said is added to what is there. */
export function addVoice(field: HTMLInputElement | HTMLTextAreaElement) {
  if (!Speech) return;
  const mic = el("button", { type: "button", className: "mic", title: tr("Надиктовать"), ariaLabel: tr("Надиктовать") });
  mic.innerHTML = MIC;
  mic.onclick = (e) => {
    e.preventDefault(); // the field is in the same label
    const mine = mic.dataset.on === "true";
    stop?.();
    if (mine) return;
    const r = new Speech(), before = field.dataset.voice === "replace" ? "" : field.value.trim();
    let untold = false; // a replaced value the page has not been told of yet
    r.lang = { ru: "ru-RU", en: "en-US", pl: "pl-PL" }[language()];
    r.continuous = field.dataset.voice !== "replace"; // a city is one phrase
    r.interimResults = true;
    const end = () => { mic.dataset.on = "false"; mic.title = tr("Надиктовать"); if (stop === halt) stop = null; };
    const settle = () => { if (untold) { untold = false; field.dispatchEvent(new Event("change", { bubbles: true })); } };
    const halt = () => { r.stop(); end(); if (!r.onresult) settle(); };
    r.onresult = ({ results }) => {
      const said = Array.from(results, (x) => x[0].transcript.trim()).join(" ");
      field.value = [before, said].filter(Boolean).join(" ").slice(0, field.maxLength > 0 ? field.maxLength : undefined);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      untold = field.dataset.voice === "replace";
      if (results[results.length - 1]?.isFinal) settle();
    };
    r.onend = end;
    r.onerror = ({ error }) => {
      end();
      if (error === "not-allowed" || error === "service-not-allowed") say(tr("Chrome не дал доступ к микрофону. Разреши его в значке слева от адреса."), true);
      else if (error !== "aborted" && error !== "no-speech") say(tr("Не получилось распознать голос. Попробуй ещё раз."), true);
    };
    stop = halt;
    mic.dataset.on = "true";
    mic.title = tr("Закончить");
    live = r;
    r.start();
  };
  field.after(mic);
  field.closest("label")!.classList.add("voiced");
}
