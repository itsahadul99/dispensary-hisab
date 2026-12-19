import { EN } from "./en";
import { getLang } from "./lang";
import { createTranslator } from "./translator";

export { getLang, saveLang, dateLocale, type Lang } from "./lang";

const translator = createTranslator(EN);

/** Translate a Bangla UI string to the active language (no-op in Bangla). */
export function tr(text: string): string {
  return getLang() === "en" ? translator.translate(text) : text;
}

const ATTRS = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA"]);

function skipped(node: Node): boolean {
  for (
    let el: Element | null = node instanceof Element ? node : node.parentElement;
    el;
    el = el.parentElement
  ) {
    if (SKIP.has(el.tagName) || el.hasAttribute("data-no-i18n")) return true;
  }
  return false;
}

const WORD_END = /[A-Za-z0-9.%)\u09F3]$/;
const WORD_START = /^[A-Za-z(]/;

/**
 * React renders `{count}টি বিক্রি` as two adjacent text nodes. Bangla joins
 * them without a space; English needs one ("5" + "sales" -> "5 sales").
 */
function withNeighbourSpacing(node: Node, english: string): string {
  let out = english;
  const prev = node.previousSibling;
  if (
    prev?.nodeType === Node.TEXT_NODE &&
    WORD_END.test(prev.nodeValue ?? "") &&
    WORD_START.test(out)
  ) {
    out = " " + out;
  }
  const next = node.nextSibling;
  if (
    next?.nodeType === Node.TEXT_NODE &&
    /[A-Za-z.)]$/.test(out) &&
    /^[A-Za-z0-9\u09F3]/.test(next.nodeValue ?? "")
  ) {
    out = out + " ";
  }
  return out;
}

function translateTextNode(node: Node) {
  const value = node.nodeValue;
  if (!value || skipped(node)) return;
  let next = translator.translate(value);
  if (next !== value) next = withNeighbourSpacing(node, next);
  if (next !== value) node.nodeValue = next;
}

function translateElementAttrs(el: Element) {
  if (skipped(el)) return;
  for (const attr of ATTRS) {
    const value = el.getAttribute(attr);
    if (!value) continue;
    const next = translator.translate(value);
    if (next !== value) el.setAttribute(attr, next);
  }
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    translateTextNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  translateElementAttrs(root as Element);
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
  );
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) translateTextNode(n);
    else translateElementAttrs(n as Element);
  }
}

/**
 * English mode only. Installed before React renders; MutationObserver
 * callbacks run before paint, so Bangla never flashes. Switching language
 * reloads the page, so Bangla source is always the clean starting point.
 */
export function installLanguage(): void {
  const lang = getLang();
  document.documentElement.lang = lang;
  if (lang !== "en") return;

  document.title = translator.translate(document.title);

  // Native dialogs are not part of the DOM.
  const nativeConfirm = window.confirm.bind(window);
  const nativeAlert = window.alert.bind(window);
  window.confirm = (message?: string) =>
    nativeConfirm(tr(String(message ?? "")));
  window.alert = (message?: string) => nativeAlert(tr(String(message ?? "")));

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === "characterData") translateTextNode(m.target);
      else if (m.type === "attributes")
        translateElementAttrs(m.target as Element);
      else m.addedNodes.forEach(walk);
    }
    const title = translator.translate(document.title);
    if (title !== document.title) document.title = title;
  });
  const start = () => {
    walk(document.body);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRS],
    });
    const titleEl = document.querySelector("title");
    if (titleEl)
      observer.observe(titleEl, {
        childList: true,
        characterData: true,
        subtree: true,
      });
  };
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
}
