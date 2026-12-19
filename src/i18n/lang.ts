import {
  activeShop,
  loadRegistry,
  setActiveShopLang,
} from "../platform/shopRegistry";

export type Lang = "bn" | "en";

const KEY = "hisab.lang";

/**
 * Language is per shop: each shop remembers its own choice in the
 * registry; shops that never chose follow the global preference.
 */
export function getLang(): Lang {
  try {
    const shopLang = activeShop(loadRegistry()).lang;
    if (shopLang) return shopLang;
    return localStorage.getItem(KEY) === "en" ? "en" : "bn";
  } catch {
    return "bn";
  }
}

export function saveLang(lang: Lang): void {
  try {
    setActiveShopLang(lang);
  } catch {
    // Registry unavailable: global preference below still applies.
  }
  localStorage.setItem(KEY, lang);
}

/** Locale for dates/times so they follow the chosen language. */
export function dateLocale(): string {
  return getLang() === "en" ? "en-GB" : "bn-BD";
}
