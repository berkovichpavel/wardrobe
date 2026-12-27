/** What goes into the bag besides the outfits, and how many of each. Numbers are counted here; what needs judgement comes from the model, see packer.md. */
import { count as many, tr } from "./i18n.ts";

export const STAYS = { hotel: "Отель", friends: "У друзей или родных", flat: "Квартира", hostel: "Хостел или палатка" } as const;
export const BAGS = { backpack: "Рюкзак", cabin: "Ручная кладь", suitcase: "Большой чемодан" } as const;
export const RIDES = { plane: "Самолёт", train: "Поезд", car: "Машина", bus: "Автобус" } as const;
export type TripInfo = { stay: keyof typeof STAYS; bag: keyof typeof BAGS; ride: keyof typeof RIDES; /** Clothes can be washed there. */ wash: boolean;
  /** Empty for a trip within the home country. */ abroad: string };

export type Row = { key: string; name: string; count: number; why: string };
export type Section = { title: string; /** Shown closed: a kit that is packed as one thing. */ folded?: boolean; rows: Row[] };
/** What the model decides about a trip. */
export type Judged = { /** Days with training. */ sport: number; spf: "take" | "buy_there" | "none"; perfume: boolean };
/** A correction learned from what the user said after earlier trips. */
export type Lesson = { key: string; delta: number; why: string };

type Ctx = TripInfo & Judged & { /** The highest temperature of each day. */ highs: number[];
  /** On which days the adviser wants a T-shirt, and how many there are in the closet. The number to take does not depend on the closet. */ shirts?: Shirts };
export type Shirts = { days: boolean[]; owned: number };
/** With washing, clean things are needed for this many days. */
const WASH_DAYS = 5;
/** From this high on a T-shirt lasts one day, below it two. */
export const WARM = 20;

const days = (c: Ctx) => c.highs.length;
const away = (c: Ctx) => days(c) > 1;
const worn = (c: Ctx) => c.wash ? Math.min(days(c), WASH_DAYS) : days(c);
const training = (c: Ctx) => Math.min(c.sport, worn(c));
/** Days on which a T-shirt is worn, by their highest temperature. */
const shirtDays = (c: Ctx) => c.highs.slice(0, worn(c)).filter((_, n) => c.shirts?.days[n] !== false);
const shirtCount = (c: Ctx) => Math.ceil(shirtDays(c).reduce((sum, h) => sum + (h >= WARM ? 1 : 0.5), 0));
export const dayWord = (n: number) => many(n, "день|дня|дней");
const basis = (c: Ctx) => `${tr("на {0}", dayWord(worn(c)))}${worn(c) < days(c) ? tr(" до стирки") : ""}${training(c) ? tr(" и спорт ({0})", training(c)) : ""}`;

type Thing = { name: string; count: (c: Ctx) => number | boolean; why?: (c: Ctx) => string; /** Never dropped, whatever the lessons say. */ fixed?: true; /** Only one makes sense. */ single?: true;
  /** Not for everybody: shown only to those who list its key under "packing" in data/settings.json. */ own?: true };
const always = () => true;
const abroad = (c: Ctx) => !!c.abroad;
const kit = (name: string, why = ""): Thing => ({ name, count: abroad, why: () => why && tr(why), single: true });

/** Names here are Russian and are translated where they are shown. */
export const THINGS: { title: string; folded?: true; things: Record<string, Thing> }[] = [
  { title: "Бельё и майки", things: {
    underwear: { name: "Трусы", count: (c) => away(c) && worn(c) + training(c) + 1, why: (c) => `${basis(c)}${tr(", одни про запас")}`, fixed: true },
    socks: { name: "Носки, пары", count: (c) => away(c) && worn(c) + training(c) + 1, why: (c) => `${basis(c)}${tr(", одна пара запасная; носки из образов входят в это число")}`, fixed: true },
    shirts: { name: "Майки на день", count: (c) => away(c) && shirtCount(c) + training(c),
      why: (c) => { const n = shirtDays(c).length; return [n ? `${tr("на {0}", dayWord(n))}${worn(c) < days(c) ? tr(" до стирки") : ""}` : "", training(c) ? tr("на спорт ({0})", training(c)) : "", n < worn(c) ? tr("в остальные дни майка под верх не нужна") : "",
        shirtDays(c).some((h) => h < WARM) ? tr("в прохладу одна на два дня") : "", n ? tr("майки из образов входят в это число") : ""].filter(Boolean).join("; "); }, fixed: true },
    sleep: { name: "Майка для сна", count: (c) => away(c) && (worn(c) > 7 ? 2 : 1), fixed: true },
  } },
  { title: "Документы и деньги", things: {
    passport: { name: "Паспорт", count: abroad, fixed: true, single: true },
    residence: { name: "Карта побыта", count: always, fixed: true, single: true, own: true },
    money: { name: "Банковская карта и немного наличных", count: always, fixed: true, single: true },
  } },
  { title: "Техника", things: {
    phone: { name: "Телефон", count: always, fixed: true, single: true },
    charger: { name: "Зарядка с кабелем", count: always, fixed: true, single: true },
    headphones: { name: "Наушники", count: always, single: true },
    powerbank: { name: "Пауэрбанк", count: always, why: (c) => c.ride === "plane" ? tr("только в ручную кладь") : "", single: true },
  } },
  { title: "Ванная", things: {
    toothbrush: { name: "Зубная щётка", count: away, fixed: true, single: true },
    toothpaste: { name: "Зубная паста", count: away, single: true },
    deodorant: { name: "Дезодорант", count: away, single: true },
    perfume: { name: "Духи", count: (c) => c.perfume, single: true },
    gel: { name: "Гель для душа и шампунь", count: (c) => away(c) && (c.stay === "flat" || c.stay === "hostel"), why: () => tr("там их может не быть"), single: true },
    towel: { name: "Полотенце", count: (c) => away(c) && c.stay === "hostel", single: true },
    razor: { name: "Бритвенный станок", count: (c) => days(c) >= 5, single: true },
    trimmer: { name: "Триммер с зарядкой", count: (c) => days(c) >= 21, why: () => tr("поездка от трёх недель"), single: true },
    spf: { name: "Крем от солнца", count: (c) => c.spf === "take", single: true },
    lenses: { name: "Контактные линзы", count: (c) => c.sport > 0, why: (c) => tr("на спорт, {0}", dayWord(c.sport)), single: true, own: true },
    liquids: { name: "Флаконы до 100 мл в прозрачном пакете", count: (c) => away(c) && c.ride === "plane" && c.bag !== "suitcase", why: () => tr("для контроля в аэропорту"), single: true },
  } },
  { title: "Аптечка", folded: true, things: {
    thermometer: kit("Градусник"), charcoal: kit("Активированный уголь"), painkiller: kit("Обезболивающее и жаропонижающее"),
    plasters: kit("Пластыри"), antiseptic: kit("Антисептик для ран"), allergy: kit("От аллергии"),
    diarrhoea: kit("От поноса"), salts: kit("Соли для питья", "при отравлении и обезвоживании"), stomach: kit("От изжоги и боли в желудке"),
    cold: kit("От простуды", "для горла и носа"),
  } },
];
const ALL = Object.assign({}, ...THINGS.map((s) => s.things)) as Record<string, Thing>;
export const KEYS = Object.keys(ALL);
export const nameOf = (key: string) => ALL[key]?.name ?? key;

/** A model's correction within reason: small, only for known things, and never without the essentials. */
function correct(key: string, base: number, lesson: Lesson | undefined): number {
  const thing = ALL[key]!, delta = Math.max(-3, Math.min(3, Math.round(lesson?.delta ?? 0)));
  return Math.max(thing.fixed && base ? 1 : 0, Math.min(thing.single ? 1 : 40, base + delta));
}

export function checklist(info: TripInfo, highs: number[], judged: Judged, lessons: Lesson[] = [], own: string[] = [], shirts?: Shirts): Section[] {
  const c: Ctx = { ...info, ...judged, sport: Math.max(0, Math.min(highs.length, Math.round(judged.sport) || 0)), highs, shirts };
  return THINGS.map(({ title, folded, things }) => ({ title, ...(folded ? { folded } : {}),
    rows: Object.entries(things).flatMap(([key, t]) => {
      if (t.own && !own.includes(key)) return [];
      const base = Number(t.count(c)), lesson = lessons.find((l) => l.key === key), count = correct(key, base, lesson);
      if (!count) return [];
      // A number that was corrected is explained by the review, not by the rule it departs from.
      const why = count !== base && lesson?.why ? tr("по отзыву: {0}", lesson.why.trim()) : t.why?.(c) ?? "";
      return [{ key, name: t.name, count, why }];
    }) })).filter((s) => s.rows.length);
}

/** T-shirts that the closet does not have for this trip, as a thing to buy. */
export function lacking(list: Section[], owned: number): { name: string; why: string } | null {
  const need = list.flatMap((s) => s.rows).find((r) => r.key === "shirts")?.count ?? 0;
  return need > owned ? { name: tr("Базовые майки, {0} шт.", need - owned), why: tr("На поездку нужно {0}, в гардеробе {1}. Если дома есть ещё, но без фото, покупай меньше.", need, owned) } : null;
}

const pick = <T extends object>(options: T, value: unknown, title: string): keyof T => {
  if (typeof value !== "string" || !Object.hasOwn(options, value)) throw new Error(tr("Выбери: {0}", tr(title)));
  return value as keyof T;
};
/** The answers from the form. */
export const readInfo = (t: Record<string, unknown>): Omit<TripInfo, "abroad"> => ({
  stay: pick(STAYS, t.stay, "где живёшь"), bag: pick(BAGS, t.bag, "багаж"), ride: pick(RIDES, t.ride, "на чём едешь"), wash: t.wash === "yes",
});
