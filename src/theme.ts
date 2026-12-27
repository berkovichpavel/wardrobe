import type { Weather } from "./types.ts";

export const THEMES = { light: "Светлая", grey: "Серая", dark: "Тёмная" } as const;
export type Theme = keyof typeof THEMES;
/** "time" follows daylight, "weather" follows the sky as well. */
export const CHOICES = { ...THEMES, time: "По времени суток", weather: "По погоде" } as const;
export type Choice = keyof typeof CHOICES;
export const isChoice = (v: unknown): v is Choice => typeof v === "string" && Object.hasOwn(CHOICES, v);

/** Night is always dark. By day: sun is light, clouds are dark, rain and snow are grey. Without a forecast the clock decides. */
export function resolve(choice: Choice, weather: Pick<Weather, "day" | "now"> | null, hour: number): Theme {
  if (choice !== "time" && choice !== "weather") return choice;
  const day = weather ? weather.day : hour >= 7 && hour < 20;
  if (!day) return "dark";
  if (choice === "time" || !weather) return "light";
  return ({ clear: "light", cloudy: "dark", wet: "grey" } as const)[weather.now];
}
