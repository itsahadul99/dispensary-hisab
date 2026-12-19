/**
 * Dev/test tool: lists every Bangla UI string in the source with the real
 * TypeScript parser (string literals, template literals with ${...} ->
 * {0},{1} placeholders, JSX text with React's whitespace rules). Not
 * imported by the app.
 */
import ts from "typescript";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { BANGLA_RE } from "./translator";

function listSourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "tests" || name === "en") continue;
      listSourceFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out;
}

/** React's JSX text rule: trim line edges, drop empty lines, join with a space. */
export function jsxTextValue(raw: string): string {
  const lines = raw.split(/\r\n|\n|\r/);
  const parts: string[] = [];
  lines.forEach((line, i) => {
    let text = line.replace(/\t/g, " ");
    if (i !== 0) text = text.replace(/^ +/, "");
    if (i !== lines.length - 1) text = text.replace(/ +$/, "");
    if (text) parts.push(text);
  });
  return parts.join(" ");
}

export function extractBanglaStrings(srcDir: string): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  const add = (key: string, file: string) => {
    if (!key.trim() || !BANGLA_RE.test(key)) return;
    const set = found.get(key) ?? new Set<string>();
    set.add(file);
    found.set(key, set);
  };
  for (const file of listSourceFiles(srcDir)) {
    const rel = relative(srcDir, file).replace(/\\/g, "/");
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const visit = (node: ts.Node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        add(node.text, rel);
      } else if (ts.isTemplateExpression(node)) {
        let key = node.head.text;
        node.templateSpans.forEach((span, i) => {
          key += `{${i}}` + span.literal.text;
        });
        add(key, rel);
      } else if (node.kind === ts.SyntaxKind.JsxText) {
        add(jsxTextValue((node as ts.JsxText).text), rel);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  const result = new Map<string, string[]>();
  for (const [k, v] of [...found.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    result.set(k, [...v]);
  }
  return result;
}
