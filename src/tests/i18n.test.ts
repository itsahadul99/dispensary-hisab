import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { EN } from "../i18n/en";
import { extractBanglaStrings } from "../i18n/extract";
import { BANGLA_RE, createTranslator } from "../i18n/translator";

const tr = createTranslator(EN);
const keysInCode = extractBanglaStrings(resolve(__dirname, ".."));
// The language picker shows each language in its own language on purpose.
const INTENTIONALLY_UNTRANSLATED = new Set(["বাংলা", "Language / ভাষা"]);
const dictTrimmed = new Map(
  Object.entries(EN).map(([k, v]) => [k.trim(), v]),
);

describe("English dictionary coverage", () => {
  it("every Bangla string in the source has an English entry", () => {
    const missing = [...keysInCode.keys()]
      .filter((k) => !dictTrimmed.has(k.trim()))
      .filter((k) => !INTENTIONALLY_UNTRANSLATED.has(k.trim()))
      .map((k) => `${JSON.stringify(k)}  (${keysInCode.get(k)![0]})`);
    expect(missing).toEqual([]);
  });

  it("no English value contains Bangla letters or is empty", () => {
    const bad = Object.entries(EN)
      .filter(([, v]) => !v.trim() || BANGLA_RE.test(v))
      .map(([k]) => k);
    expect(bad).toEqual([]);
  });

  it("placeholders in English exist in the Bangla key", () => {
    const bad = Object.entries(EN).filter(([k, v]) => {
      const have = new Set(k.match(/\{\d+\}/g) ?? []);
      return (v.match(/\{\d+\}/g) ?? []).some((p) => !have.has(p));
    });
    expect(bad.map(([k]) => k)).toEqual([]);
  });

  it("has no dead entries for strings that left the source", () => {
    const inCode = new Set([...keysInCode.keys()].map((k) => k.trim()));
    const dead = [...dictTrimmed.keys()].filter((k) => !inCode.has(k));
    expect(dead).toEqual([]);
  });
});

describe("translate()", () => {
  it("translates exact labels and keeps edge whitespace", () => {
    expect(tr.translate("বিক্রি")).toBe("Sale");
    expect(tr.translate("  বিক্রি ")).toBe("  Sale ");
  });
  it("fills templates and leaves the values alone", () => {
    const out = tr.translate("মেয়াদ শেষ, বিক্রি হবে না");
    expect(BANGLA_RE.test(out)).toBe(false);
  });
  it("never touches text without Bangla (user input, numbers, English names)", () => {
    for (const s of ["Napa 500 mg", "৳ 12.00", "Rahim Traders", "12"]) {
      expect(tr.translate(s)).toBe(s);
    }
  });
  it("does not partially translate unknown Bangla text typed by the user", () => {
    const typed = "রহিম স্টোর থেকে কেনা";
    expect(tr.translate(typed)).toBe(typed);
  });
});
