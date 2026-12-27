/** Today's forecast from Open-Meteo: free, no key. Only the city name leaves this computer. */
import type { Weather } from "./types.ts";
import { language, tr } from "./i18n.ts";

const SKY: [number, string][] = [[0, "ясно"], [2, "малооблачно"], [3, "пасмурно"], [48, "туман"], [57, "морось"], [67, "дождь"],
  [77, "снег"], [82, "ливень"], [86, "снегопад"], [99, "гроза"]];

async function get(url: string): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!res?.ok) throw new Error(tr("Прогноз погоды сейчас недоступен"));
  return res.json();
}

async function find(city: string) {
  const q = new URLSearchParams({ name: city, count: "1", language: language() });
  const place = (await get(`https://geocoding-api.open-meteo.com/v1/search?${q}`)).results?.[0];
  if (!place) throw new Error(tr("Не нашёл город «{0}»", city));
  return place as { name: string; latitude: string; longitude: string; country?: string; country_code?: string };
}
const skyOf = (code: number) => tr(SKY.find(([c]) => code <= c)?.[1] ?? "");
const n = (v: number) => Math.round(v) || 0; // no "-0"

export async function forecast(city: string): Promise<Weather> {
  const place = await find(city);
  const { current, daily } = await get("https://api.open-meteo.com/v1/forecast?" + new URLSearchParams({
    latitude: place.latitude, longitude: place.longitude, timezone: "auto", forecast_days: "1",
    current: "apparent_temperature,weather_code,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max",
  }));
  return {
    place: place.name, max: n(daily.temperature_2m_max[0]), min: n(daily.temperature_2m_min[0]), feels: n(current.apparent_temperature),
    sky: skyOf(daily.weather_code[0]), rain: daily.precipitation_probability_max[0] ?? 0,
    wind: n(daily.wind_speed_10m_max[0] / 3.6), day: current.is_day === 1,
    now: current.weather_code <= 2 ? "clear" : current.weather_code <= 48 ? "cloudy" : "wet",
  };
}

export const describe = (w: Weather) => `${w.place}, high ${w.max}°C, low ${w.min}°C, feels like ${w.feels}°C now, ${w.sky}, `
  + `precipitation ${w.rain}%, wind up to ${w.wind} m/s`;

export type TripDay = { day: string; weather: string; max: number };
const shift = (day: string, by: number) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);
/** The forecast reaches 16 days ahead; one is kept back for time zones. */
const AHEAD = 14, YEAR = 365;

/** The days of a trip: the forecast as far as it goes, then what the weather was a year before. */
export async function tripForecast(city: string, start: string, end: string, today: string): Promise<{ place: string; country: string; code: string; days: TripDay[] }> {
  const place = await find(city), last = shift(today, AHEAD);
  const load = async (host: string, from: string, to: string, rain: string) => (await get(`https://${host}?` + new URLSearchParams({
    latitude: place.latitude, longitude: place.longitude, timezone: "auto", start_date: from, end_date: to,
    daily: `weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,${rain}`,
  }))).daily;
  const read = (daily: any, name: (day: string) => string, before: string, rain: (i: number) => string): TripDay[] => (daily.time as string[])
    .flatMap((day, i) => daily.temperature_2m_max[i] == null ? [] : [{ day: name(day), max: n(daily.temperature_2m_max[i]),
      weather: `${before}${n(daily.temperature_2m_min[i])}…${n(daily.temperature_2m_max[i])}°, ${skyOf(daily.weather_code[i])}, ${rain(i)}, ${tr("ветер {0} м/с", n(daily.wind_speed_10m_max[i] / 3.6))}` }]);
  const near = async () => {
    if (start > last) return [];
    const d = await load("api.open-meteo.com/v1/forecast", start, end < last ? end : last, "precipitation_probability_max");
    return read(d, (x) => x, "", (i) => tr("осадки {0}%", d.precipitation_probability_max[i] ?? 0));
  };
  const far = async () => {
    if (end <= last) return [];
    const from = start > last ? start : shift(last, 1);
    const d = await load("archive-api.open-meteo.com/v1/archive", shift(from, -YEAR), shift(end, -YEAR), "precipitation_sum");
    return read(d, (x) => shift(x, YEAR), `${tr("год назад")} `, (i) => tr("осадки {0} мм", n(d.precipitation_sum[i])));
  };
  const days = (await Promise.all([near(), far()])).flat();
  if (!days.length) throw new Error(tr("Прогноз погоды сейчас недоступен"));
  return { place: place.name, country: place.country ?? "", code: place.country_code ?? "", days };
}
