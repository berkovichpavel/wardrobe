import type { Section, TripInfo } from "./packing.ts";
import type { Measures } from "./measures.ts";
import type { Lang } from "./i18n.ts";

/** How a garment sits on the figure: decides layer order and what can be worn together. */
export type Category = "top" | "outer" | "bottom" | "dress" | "socks" | "shoes" | "accessory";

/** Shelves of the closet. "Always" shelves are shown even when empty. */
export const KINDS = {
  tshirt: { title: "Майки и футболки", category: "top", always: true },
  longsleeve: { title: "Лонгсливы", category: "top", always: true },
  shirt: { title: "Рубашки", category: "top", always: true },
  sweater: { title: "Худи и свитеры", category: "top", always: true },
  outer: { title: "Верхняя одежда", category: "outer", always: true },
  pants: { title: "Брюки и джинсы", category: "bottom", always: true },
  shorts: { title: "Шорты", category: "bottom", always: true },
  skirt: { title: "Юбки", category: "bottom", always: false },
  dress: { title: "Платья и костюмы", category: "dress", always: false },
  shoes: { title: "Обувь", category: "shoes", always: true },
  hat: { title: "Головные уборы", category: "accessory", always: true },
  accessory: { title: "Аксессуары", category: "accessory", always: true },
  socks: { title: "Носки", category: "socks", always: true },
} as const satisfies Record<string, { title: string; category: Category | null; always: boolean }>;
export type Kind = keyof typeof KINDS;
/** Things that go on a hanger; shoes, bags and socks lie on a shelf. */
export const HANGS: readonly (Category | null)[] = ["top", "outer", "bottom", "dress"];
export const isKind = (v: unknown): v is Kind => typeof v === "string" && Object.hasOwn(KINDS, v);

/** How high socks reach, in cm from the floor on the user: enough instead of a photo of them worn. */
export const SOCKS = [
  { cm: 7, title: "Короткие, в кроссовках не видны" },
  { cm: 13, title: "Чуть выше щиколотки" },
  { cm: 20, title: "Обычные спортивные, около 20 см" },
  { cm: 31, title: "До середины икры" },
  { cm: 42, title: "Под колено" },
] as const;
/** The figure stands with its heels at row 980 of 1024, so 1 cm is 5.2 px for someone 178 cm tall. */
export const sockNote = (cm: number, height = 178) => `On the person the socks reach ${cm} cm above the floor: in image 1 their upper edge is at ${((980 - cm * 5.2 * 178 / height) / 10.24).toFixed(1)}% of the picture height from the top, on both legs and in all four views. Not higher and not lower.`;

export type Status = "queued" | "running" | "done" | "failed";

/** Me: photos plus the generated four-view figure every garment is fitted to. */
export type Figure = { id: string; front: string; back: string | null;
  /** Close-ups of the face: from the front, the sides, behind. */
  faces: string[];
  /** What to mind about the build, in the user's words. */
  note: string; status: Status; sheet: string | null; error: string | null; created_at: number;
  /** The haircut that is on now, or null for the one from the photos; and the search for new ones. */
  style_id: string | null; style_status: Status | null; style_error: string | null; style_wish: string };
/** A haircut with a beard: a portrait to choose by, and once tried on, the whole figure with it. */
export type Style = { id: string; name: string; reason: string; /** 1 for the one the advice prefers. */ best: number; face: string;
  sheet: string | null; status: Status | null; error: string | null; created_at: number;
  /** Photos of the real head taken after the figure was made, for a head that was renewed and not suggested. The name is empty then. */
  photos: string[] | null;
  /** The heads as they were drawn, large. Null for those made before they were kept. */
  large: string | null };
/** A garment: photo, its transparent layer alone, and (tops, jackets, dresses, hats) the person really wearing it. */
export type Item = {
  id: string; photo: string; /** The same garment on me: shows its real length. */ fit: string | null; /** The garment from behind. */ back: string | null; /** What the photos do not tell, in words. */ note: string; name: string; kind: Kind | null; category: Category | null;
  /** What a stylist sees in it: colours, pattern, cut. In words, for the advice. */
  traits: string | null;
  /** The same for the user, in their language. Can be corrected by hand, and then it goes before the traits. */
  about: string | null;
  /** 1 while it is in the laundry: outfits do without it. */
  laundry: number;
  /** The garment on a hanger, for the closet. Made on request, four at a time. */
  hung: string | null; hang_status: Status | null; hang_error: string | null;
  /** 1 while it is only being tried on before buying: not in the closet yet. */
  candidate: number; price: string; verdict: Verdict | null;
  status: Status; layer: string | null; worn: string | null; error: string | null; created_at: number;
};
/** How the innermost top is worn: 0 hangs out, 1 tucked in and pulled out over the waistband, 2 tucked in flat. Under another top or a coat 1 and 2 look the same, and it is 1. */
export type Tuck = 0 | 1 | 2;
/** A finished render of a whole outfit, optionally with a full turn: a strip of SPIN_FRAMES frames. */
export type Look = {
  id: string; item_ids: string[]; status: Status; file: string | null; error: string | null; created_at: number;
  spin_status: Status | null; spin: string | null; spin_error: string | null;
  /** The haircut it was made with. */
  style: string | null;
  tucked: Tuck;
  /** 1 when the T-shirt is over the longsleeve, not under it. */
  swapped: number;
};
/** An outfit worn on a day (YYYY-MM-DD). */
export type Wear = { id: string; day: string; item_ids: string[]; created_at: number };
export type Outfit = { itemIds: string[]; tucked?: boolean; /** The T-shirt goes over the longsleeve. */ swapped?: boolean; reason: string };
export type Verdict = { verdict: "take" | "maybe" | "skip"; reason: string; similar: string[]; outfits: Outfit[] };
export type Plan = { days: { day: string; weather: string; /** The layers the adviser asked for; missing in older trips. */ wear?: string; itemIds: string[]; note: string }[]; extras: string[];
  /** The rest is missing in trips packed before there were rules for it. */
  whys?: Record<string, string>; /** Extras in the language of the site, by their first name. */ names?: Record<string, string>; list?: Section[]; buy?: Named[]; summary?: string; /** Sunscreen is easier to buy there. */ spfThere?: boolean };
export type Named = { name: string; why: string };
/** packed: what is already in the bag: ids of garments, "#key" for the checklist, "+name" for extras.
    review: what the user said after the trip; the next packing learns from it. */
export type Trip = { id: string; city: string; start: string; end: string; purpose: string; plan: Plan; packed: string[]; info: TripInfo | null; review: string; created_at: number };
/** Something worth buying that was found in a shop, with own clothes that go with it. */
export type Idea = { id: string; name: string; kind: Kind; shop: string; url: string; photo: string | null; price: string; old_price: string; /** 1 when the shop's own page confirmed the price. */ checked: number; reason: string; /** Which size to take and why, or empty when there is no size table. */ size: string;
  item_ids: string[]; /** Ways to wear it with own clothes, best first; the first is item_ids. Empty in finds made before there were several. */ outfits: Outfit[]; /** The candidate it became when it was tried on. */ item_id: string | null; /** 1 when the user wants it: it is shown under the heart and a new search leaves it. */ liked: number; created_at: number };
/** A shop the user likes. open: 1 when its site lets programs in, so that prices and photos can be checked. */
export type Shop = { id: string; name: string; url: string; open: number; /** Address of the logo named on its page, empty when there is none, null until it was looked for. */ icon: string | null; created_at: number };
export type Hunt = { status: "running" | "done" | "failed"; wish: string; error: string | null; at: number };
/** Who can advise. */
export const ADVISERS = { chatgpt: "ChatGPT", claude: "Claude" } as const;
export type Adviser = keyof typeof ADVISERS;
export type State = {
  problem: string | null; figure: Figure | null; items: Item[]; looks: Look[]; styles: Style[]; ideas: Idea[]; shops: Shop[]; /** Two letters, for the popular shops. */ country: string; measures: Measures; hunt: Hunt | null; wears: Wear[]; trips: Trip[];
  /** Outfits may use what is in the laundry. */
  use_laundry: boolean;
  /** Things for which outfits are being chosen now, or why that failed. */
  matching: Record<string, { running: boolean; error: string | null }>;
  /** Null until it is chosen for the first time. */
  lang: Lang | null;
  /** How many generated texts are not in this language yet, and the translation if one is going on. */
  untranslated: number; translating: { running: boolean; error: string | null };
  /** Who advises, null when there is nobody to choose from. */
  adviser: Adviser | null;
  /** When a copy was last downloaded. */
  backup_at: number | null;
};

type Placed = Pick<Item, "category" | "kind">;
/** T-shirts, longsleeves and shirts can be worn under a hoodie, sweater or vest. */
export const isBase = (i: Pick<Item, "kind">) => i.kind === "tshirt" || i.kind === "longsleeve" || i.kind === "shirt";
/** Known from its name or description. */
export const hasHood = (i: Pick<Item, "name" | "note" | "traits">) => /(?<!\b(?:no|without a?) ?)\bhood|капюшон|худи|kaptur/i.test(`${i.name} ${i.note} ${i.traits ?? ""}`);
/** Two garments that cannot be worn together: same place on the body, or a dress with a top or bottom. Accessories stack, but only one hat goes on a head. */
export function clash(a: Placed, b: Placed): boolean {
  if (a.kind === "hat" && b.kind === "hat") return true;
  if (a.category === "accessory" || b.category === "accessory") return false;
  if (a.category === "top" && b.category === "top") return isBase(a) === isBase(b);
  const half = (i: Placed) => i.category === "top" || i.category === "bottom";
  return a.category === b.category || (a.category === "dress" && half(b)) || (b.category === "dress" && half(a));
}

/** A T-shirt and a longsleeve can be worn together, either of them on top. */
export const isPair = (a: Placed, b: Placed) => (a.kind === "tshirt" && b.kind === "longsleeve") || (a.kind === "longsleeve" && b.kind === "tshirt");
/** Both a T-shirt and a longsleeve are on, so their order can be chosen. */
export const canSwap = (items: Placed[]) => items.some((a) => items.some((b) => isPair(a, b)));
/** The top next to the body: a T-shirt, longsleeve or shirt. Of a T-shirt and a longsleeve it is the T-shirt, unless they are swapped. */
export function innerTop<T extends Placed>(items: T[], swapped: boolean): T | undefined {
  const bases = items.filter(isBase);
  return (canSwap(bases) ? bases.find((i) => i.kind === (swapped ? "longsleeve" : "tshirt")) : undefined) ?? bases[0];
}
/** A T-shirt or longsleeve over the other one: a sweater still goes over both. */
export const isMiddle = <T extends Placed>(item: T, items: T[], swapped: boolean) => canSwap(items) && isBase(item) && item !== innerTop(items, swapped);
/** What is on after one more thing is put on: whatever is in its place comes off. A T-shirt, a longsleeve and a sweater go over each other. */
export const putOn = <T extends Placed>(worn: T[], item: T): T[] => [...worn.filter((i) => isPair(i, item) || !clash(i, item)), item];

/** The garment that is seen on the upper body: the jacket, else the sweater, else what is under it. */
export function outermost<T extends Placed>(items: T[], swapped: boolean): T | undefined {
  const tops = items.filter((i) => i.category === "top"), inner = innerTop(tops, swapped);
  return items.find((i) => i.category === "outer") ?? tops.find((i) => !isBase(i)) ?? tops.find((i) => i !== inner) ?? tops[0] ?? items.find((i) => i.category === "dress");
}
/** An outfit as it is worn, then without its jacket, then without its sweater. The last top or dress, trousers and shoes always stay on. */
export function undress<T extends Placed>(items: T[], swapped: boolean): T[][] {
  const steps = [items], covers = (i: T) => i.category === "outer" || i.category === "top" || i.category === "dress";
  for (let now = items; now.filter(covers).length > 1;) {
    const off = outermost(now, swapped);
    steps.push(now = now.filter((i) => i !== off));
  }
  return steps;
}

/** Rounded, in °C, % and m/s. */
export type Weather = { place: string; max: number; min: number; feels: number; sky: string; rain: number; wind: number;
  /** Right now: is it daylight, and what the sky does. */
  day: boolean; now: "clear" | "cloudy" | "wet" };
export type Advice = { outfits: Outfit[]; missing: string; /** How many outfits were changed after looking at them on the figure; null when nobody looked. */ changed: number | null };
