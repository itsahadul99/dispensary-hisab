export type Lang = "bn" | "en";

const KEY = "hisab.lang";

export function getLang(): Lang {
  try {
    return localStorage.getItem(KEY) === "en" ? "en" : "bn";
  } catch {
    return "bn";
  }
}

export function saveLang(lang: Lang): void {
  localStorage.setItem(KEY, lang);
}

/** Locale for dates/times so they follow the chosen language. */
export function dateLocale(): string {
  return getLang() === "en" ? "en-GB" : "bn-BD";
}
