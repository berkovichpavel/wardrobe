import { expect, test } from "bun:test";
import { canSwap, innerTop, isMiddle, outermost, putOn, undress, type Category, type Kind } from "./types.ts";

const top = (id: string, kind: Kind) => ({ id, kind, category: "top" as const });
const tee = top("tee", "tshirt"), long = top("long", "longsleeve"), wool = top("wool", "sweater"), shirt = top("shirt", "shirt");
const ids = (list: { id: string }[]) => list.map((i) => i.id);

test("a T-shirt goes under a longsleeve, and over it when they are swapped", () => {
  expect([innerTop([long, tee], false), innerTop([long, tee], true)]).toEqual([tee, long]);
  expect([innerTop([wool, tee], true), innerTop([wool], false)]).toEqual([tee, undefined]);
  expect([canSwap([long, tee]), canSwap([long, wool]), canSwap([tee])]).toEqual([true, false, false]);
});
test("a T-shirt, a longsleeve and a sweater go on together, and the same kind takes the place of the other", () => {
  expect(ids(putOn([tee], long))).toEqual(["tee", "long"]);
  expect(ids(putOn([tee, wool], long))).toEqual(["tee", "wool", "long"]);
  expect(ids(putOn([tee, long], wool))).toEqual(["tee", "long", "wool"]);
  expect(ids(putOn([tee, long, wool], top("tee2", "tshirt")))).toEqual(["long", "wool", "tee2"]);
  expect(ids(putOn([tee, long, wool], top("hoodie", "sweater")))).toEqual(["tee", "long", "hoodie"]);
  expect(ids(putOn([tee, long, wool], shirt))).toEqual(["wool", "shirt"]);
  const all = [wool, tee, long];
  expect([all.filter((i) => isMiddle(i, all, false)), all.filter((i) => isMiddle(i, all, true)), isMiddle(tee, [tee, wool], false)]).toEqual([[long], [tee], false]);
});
test("an outfit comes off layer by layer, but never down to the skin", () => {
  const coat = { id: "coat", kind: "outer" as Kind, category: "outer" as const }, jeans = { id: "jeans", kind: "pants" as Kind, category: "bottom" as const };
  const steps = (list: { id: string; kind: Kind; category: Category }[], swapped = false) => undress(list, swapped).map((s) => ids(s).join());
  expect(steps([jeans, tee, wool, coat])).toEqual(["jeans,tee,wool,coat", "jeans,tee,wool", "jeans,tee"]);
  expect([steps([tee, long]), steps([tee, long], true)]).toEqual([["tee,long", "tee"], ["tee,long", "long"]]);
  expect([steps([long, tee, wool]), steps([long, tee, wool], true)]).toEqual([["long,tee,wool", "long,tee", "tee"], ["long,tee,wool", "long,tee", "long"]]);
  expect([steps([coat, jeans]), steps([wool, jeans]), steps([])]).toEqual([["coat,jeans"], ["wool,jeans"], [""]]);
  expect([outermost([jeans, wool, tee], false), outermost([jeans], false)]).toEqual([wool, undefined]);
});
