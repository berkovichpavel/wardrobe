/** The user's body measurements and usual sizes: shown as a form, and told to whoever looks for clothes. */
import { tr } from "./i18n.ts";
export type Measures = Record<string, string>;
type Field = { group: string; title: string; hint: string; en: string; /** Bounds in cm or kg; a field without them is free text. */ range?: [number, number]; unit?: "kg" };

export const FIELDS: Record<string, Field> = {
  height: { group: "Главное", title: "Рост", hint: "без обуви", en: "height", range: [120, 230] },
  weight: { group: "Главное", title: "Вес", hint: "примерно", en: "weight", range: [30, 250], unit: "kg" },
  chest: { group: "Главное", title: "Обхват груди", hint: "по самым выступающим точкам, под мышками", en: "chest girth", range: [60, 180] },
  waist: { group: "Главное", title: "Обхват талии", hint: "самое узкое место, чуть выше пупка", en: "waist girth", range: [50, 180] },
  hips: { group: "Главное", title: "Обхват бёдер", hint: "по самой широкой части ягодиц", en: "hip girth", range: [60, 180] },
  inseam: { group: "Главное", title: "Длина ноги внутри", hint: "от паха до пола, без обуви", en: "inside leg from crotch to floor", range: [50, 110] },
  neck: { group: "Верх", title: "Обхват шеи", hint: "там, где воротник, с запасом в палец", en: "neck girth", range: [25, 60] },
  shouldergirth: { group: "Верх", title: "Обхват плеч", hint: "лентой по кругу, вокруг плеч и рук", en: "girth around both shoulders and arms", range: [80, 180] },
  shoulders: { group: "Верх", title: "Ширина плеч", hint: "только по спине, от края до края, обычно 40–55", en: "shoulder width across the back", range: [30, 70] },
  sleeve: { group: "Верх", title: "Длина руки", hint: "от края плеча до косточки запястья", en: "arm from shoulder point to wrist", range: [40, 90] },
  biceps: { group: "Верх", title: "Обхват бицепса", hint: "рука опущена и расслаблена", en: "upper arm girth", range: [18, 65] },
  wrist: { group: "Верх", title: "Обхват запястья", hint: "для часов и браслетов", en: "wrist girth", range: [11, 28] },
  torso: { group: "Верх", title: "Длина спины", hint: "от косточки на шее до талии", en: "back from neck bone to waist", range: [30, 70] },
  belt: { group: "Низ", title: "Обхват под ремень", hint: "там, где сидят джинсы", en: "girth where trousers sit", range: [50, 180] },
  outseam: { group: "Низ", title: "Длина ноги снаружи", hint: "от талии до пола по боку", en: "outside leg from waist to floor", range: [70, 140] },
  thigh: { group: "Низ", title: "Обхват ноги вверху", hint: "самое широкое место бедра", en: "thigh girth", range: [35, 100] },
  calf: { group: "Низ", title: "Обхват икры", hint: "самое широкое место", en: "calf girth", range: [22, 65] },
  head: { group: "Голова и стопа", title: "Обхват головы", hint: "над бровями и ушами", en: "head girth", range: [48, 70] },
  foot: { group: "Голова и стопа", title: "Длина стопы", hint: "от пятки до большого пальца, бо́льшая нога", en: "foot length", range: [18, 36] },
  footwidth: { group: "Голова и стопа", title: "Ширина стопы", hint: "самое широкое место", en: "foot width", range: [6, 15] },
  size_top: { group: "Что обычно носишь", title: "Размер верха", hint: "например, L", en: "usual size of tops" },
  size_bottom: { group: "Что обычно носишь", title: "Размер низа", hint: "например, W33 L32", en: "usual size of trousers" },
  size_shoes: { group: "Что обычно носишь", title: "Размер обуви", hint: "например, EU 43, New Balance 44", en: "usual shoe size" },
  fit: { group: "Что обычно носишь", title: "Как любишь, чтобы сидело", hint: "например, верх свободный, штаны широкие", en: "how they like things to fit, in their words" },
};

/** What was typed as clean values; empty fields are left out. Throws a message for the user when a number cannot be right. */
export function readMeasures(input: unknown): Measures {
  const given = (typeof input === "object" && input ? input : {}) as Record<string, unknown>, out: Measures = {};
  for (const [key, { title, range, unit }] of Object.entries(FIELDS)) {
    const text = String(given[key] ?? "").trim();
    if (!text) continue;
    if (!range) { out[key] = text.slice(0, 200); continue; }
    const n = Number(text.replace(",", ".").replace(/\s*(см|cm|кг|kg)\.?$/i, "")), [from, to] = range, name = tr(unit ? "кг" : "см");
    if (key === "shoulders" && n >= 80 && n <= 180) throw new Error(tr("Ширина плеч: {0} похоже на обхват по кругу, впиши его в поле «Обхват плеч»", text));
    if (!(n >= from && n <= to)) throw new Error(tr("{0}: проверь число, обычно это от {1} до {2} {3}", tr(title), from, to, name));
    out[key] = String(Math.round(n * 10) / 10);
  }
  return out;
}

/** The measurements for a prompt. */
export const describeMeasures = (m: Measures) => Object.entries(FIELDS).filter(([k]) => m[k])
  .map(([k, f]) => `- ${f.en}: ${f.range ? `${m[k]} ${f.unit ?? "cm"}` : JSON.stringify(m[k])}`).join("\n");
