/** Popular shops by country, so that they can be added with one press or by name alone. Used by the server and by the page. */
export type Known = { name: string; url: string; /** Where its logo is, when it is not in the usual place and the site shows our program nothing. */ icon?: string };
export type ShopSet = { title: string; shops: Known[] };

const ICONS: Record<string, string> = {
  "Adidas": "https://www.adidas.pl/static/glass/landing-app/adidas-landing-app/favicon.ico",
  "Pull&Bear": "https://static.pullandbear.net/2/static2/itxwebstandard/images/icons/touch-icon-ipad.png",
  "Massimo Dutti": "https://static.massimodutti.net/3/static2/itxwebstandard/images/apple-touch-icon-152x152.png",
  "Asics": "https://www.asics.com/us/mobify/bundle/11646/static/img/global/favicon_192x192.png",
};
const set = (title: string, shops: Record<string, string>): ShopSet => ({ title, shops: Object.entries(shops).map(([name, address]) => ({ name, url: `https://${address}`, icon: ICONS[name] })) });

/** Two letters of the country, as in settings.json. The addresses are front pages the way frontPage() gives them. */
export const POPULAR: Record<string, ShopSet[]> = {
  PL: [
    set("На каждый день", { "Zara": "www.zara.com/pl/", "Reserved": "www.reserved.com/pl/pl/", "H&M": "www2.hm.com/pl_pl/", "Bershka": "www.bershka.com/pl/", "Pull&Bear": "www.pullandbear.com/pl/", "Uniqlo": "www.uniqlo.com/pl/pl/", "Medicine": "wearmedicine.com/", "Cropp": "www.cropp.com/pl/pl/", "House": "www.housebrand.com/pl/pl/", "Mango": "shop.mango.com/pl/pl/", "Massimo Dutti": "www.massimodutti.com/pl/", "COS": "www.cos.com/pl-pl/" }),
    set("Спорт и кроссовки", { "Nike": "www.nike.com/pl/", "Adidas": "www.adidas.pl/", "New Balance": "newbalance.pl/", "Puma": "eu.puma.com/pl/pl/", "Asics": "www.asics.com/pl/pl-pl/", "Vans": "www.vans.pl/", "Converse": "www.converse.pl/", "Sizeer": "sklep.sizeer.com/", "JD Sports": "www.jdsports.pl/", "Foot Locker": "www.footlocker.pl/" }),
    set("Для улицы и гор", { "The North Face": "www.thenorthface.pl/", "Columbia": "www.columbiasportswear.pl/", "Patagonia": "www.patagonia.com/pl/", "Salomon": "www.salomon.com/pl-pl/", "Jack Wolfskin": "www.jack-wolfskin.pl/", "Helly Hansen": "www.hellyhansen.com/pl_pl/", "4F": "4f.com.pl/", "8a.pl": "8a.pl/", "Decathlon": "www.decathlon.pl/" }),
    set("Много марок сразу", { "Modivo": "modivo.pl/", "eobuwie": "eobuwie.com.pl/", "Answear": "answear.com/", "ABOUT YOU": "www.aboutyou.pl/", "Select Shop": "selectshop.pl/", "Run Colors": "runcolors.com/", "Warsaw Sneaker Store": "warsawsneakerstore.com/" }),
  ],
};

const key = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** A shop by the name the user wrote, whatever the case, spaces and signs. */
export const byName = <T extends { name: string }>(name: string, shops: T[]): T | undefined => shops.find((s) => key(s.name) === key(name));
