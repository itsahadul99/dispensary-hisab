/**
 * Bangla -> English translation core (pure, no DOM).
 *
 * The app's source language is Bangla, so the dictionary is keyed by the
 * Bangla source text. Keys with interpolation use positional placeholders
 * ({0}, {1}) in the order of the original `${...}` expressions. The coverage
 * test (tests/i18n.test.ts) scans the source and fails if any Bangla string
 * has no entry, so nothing is silently missed.
 *
 * User-entered data (medicine names, supplier names, notes) is only
 * translated on a whole-string exact match with a UI label, never partially.
 */

export type Dictionary = Record<string, string>;

// U+09F2-09FB are currency/symbol signs (e.g. ৳); they are not words to translate.
export const BANGLA_RE = /[\u0980-\u09F1\u09FC-\u09FF]/;

interface Pattern {
  regex: RegExp;
  english: string;
}

const PLACEHOLDER = /\{(\d+)\}/g;

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function createTranslator(dictionary: Dictionary) {
  const exact = new Map<string, string>();
  const patterns: Pattern[] = [];
  // Keys/values are matched without edge whitespace; the whitespace of the
  // text actually being translated is re-added around the result.
  for (const [rawBn, rawEn] of Object.entries(dictionary)) {
    const bn = rawBn.trim();
    const en = rawEn.trim();
    PLACEHOLDER.lastIndex = 0;
    if (PLACEHOLDER.test(bn)) {
      PLACEHOLDER.lastIndex = 0;
      const parts = bn.split(PLACEHOLDER); // text, idx, text, idx, ...
      let source = "^";
      for (let i = 0; i < parts.length; i++) {
        source += i % 2 === 0 ? escapeRegex(parts[i]) : "([\\s\\S]*?)";
      }
      source += "$";
      patterns.push({ regex: new RegExp(source), english: en });
    } else {
      exact.set(bn, en);
    }
  }
  // Longer (more specific) templates first.
  patterns.sort((a, b) => b.regex.source.length - a.regex.source.length);
  const cache = new Map<string, string>();

  function translate(text: string, depth = 0): string {
    if (!text || !BANGLA_RE.test(text)) return text;
    const hit = cache.get(text);
    if (hit !== undefined) return hit;

    const lead = /^\s*/.exec(text)![0];
    const trail = /\s*$/.exec(text)![0];
    const core = text.slice(lead.length, text.length - trail.length);
    let out: string = text;
    if (core) {
      const direct = exact.get(core);
      const numericUnit = /^(\d+) (.+)$/.exec(core);
      const unitEn =
        direct === undefined && numericUnit
          ? exact.get(numericUnit[2])
          : undefined;
      if (direct !== undefined) {
        out = lead + direct + trail;
      } else if (unitEn !== undefined && numericUnit) {
        out = lead + `${numericUnit[1]} ${unitEn}` + trail;
      } else if (depth < 3 && core.includes(" + ")) {
        const parts = core.split(" + ").map((part) => translate(part, depth + 1));
        if (parts.every((part) => !BANGLA_RE.test(part))) {
          out = lead + parts.join(" + ") + trail;
        }
      }
      if (out === text && core && depth < 3) {
        for (const pattern of patterns) {
          const match = pattern.regex.exec(core);
          if (!match) continue;
          PLACEHOLDER.lastIndex = 0;
          const english = pattern.english.replace(PLACEHOLDER, (_m, i) =>
            translate(match[Number(i) + 1] ?? "", depth + 1),
          );
          out = lead + english + trail;
          break;
        }
      }
    }
    // "1 items/batches/strips" -> singular (but not 11/21).
    out = out.replace(
      /(^|\s)1 (items|batches|strips|pieces|sales|purchases|suppliers|medicines|boxes|bottles|vials|ampoules|tubes|inhalers|packets|sachets)\b/g,
      (_m, pre: string, word: string) =>
        `${pre}1 ${word === "boxes" ? "box" : word.slice(0, -1)}`,
    );
    if (depth === 0) cache.set(text, out);
    return out;
  }

  return { translate, size: exact.size + patterns.length };
}
