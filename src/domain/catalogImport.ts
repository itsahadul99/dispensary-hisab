import { takaToPaisa } from "./money";
import type { BaseUnit, Product } from "./types";

/**
 * Catalog CSV import (spec 12.3). Pure: parse, validate, dedupe, preview.
 * Columns (header row required, order free):
 * brand_name,generic_name,strength,dosage_form,company,base_unit,
 * pieces_per_strip,strips_per_box,mrp_per_strip_taka,aliases,
 * is_antibiotic,is_prescription_only[,is_controlled]
 * Catalog MRP is only a suggestion; the batch's printed MRP is final.
 */

export const CATALOG_COLUMNS = [
  "brand_name",
  "generic_name",
  "strength",
  "dosage_form",
  "company",
  "base_unit",
  "pieces_per_strip",
  "strips_per_box",
  "mrp_per_strip_taka",
  "aliases",
  "is_antibiotic",
  "is_prescription_only",
  "is_controlled",
] as const;

export const CATALOG_TEMPLATE_CSV =
  CATALOG_COLUMNS.join(",") +
  "\nNapa,Paracetamol,500 mg,Tablet,Beximco,piece,10,10,12,nepa|paracitamol,0,0,0\n" +
  "Seclo,Omeprazole,20 mg,Capsule,Square,piece,10,5,42,siklo,0,0,0\n";

const BASE_UNITS: readonly BaseUnit[] = [
  "piece",
  "bottle",
  "vial",
  "ampoule",
  "tube",
  "inhaler",
  "packet",
  "sachet",
];

/** RFC 4180-ish parser: quoted fields, escaped quotes, CRLF/LF, BOM. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

export interface CatalogRow {
  rowNumber: number;
  brandName: string;
  genericName: string;
  strength: string;
  dosageForm: string;
  company: string;
  baseUnit: BaseUnit;
  piecesPerStrip: number;
  stripsPerBox: number;
  mrpPerStripPaisa: number | null;
  mrpPerBaseUnitPaisa: number;
  aliases: string[];
  isAntibiotic: boolean;
  isPrescriptionOnly: boolean;
  isControlled: boolean;
}

export interface CatalogIssue {
  rowNumber: number;
  messageBangla: string;
}

export interface CatalogPreview {
  valid: CatalogRow[];
  errors: CatalogIssue[];
  /** Skipped: same brand+strength+form+company already in the shop or earlier in the file. */
  duplicates: CatalogIssue[];
}

export function productKey(p: {
  brandName: string;
  strength: string;
  dosageForm: string;
  company: string;
}): string {
  return [p.brandName, p.strength, p.dosageForm, p.company]
    .map((v) => v.trim().toLowerCase().replace(/\s+/g, " "))
    .join("|");
}

function flag(value: string | undefined): boolean {
  return /^(1|true|yes|y|হ্যাঁ|হ্যা)$/i.test((value ?? "").trim());
}

export function previewCatalogCsv(
  text: string,
  existing: readonly Pick<
    Product,
    "brandName" | "strength" | "dosageForm" | "company"
  >[],
): CatalogPreview {
  const preview: CatalogPreview = { valid: [], errors: [], duplicates: [] };
  const grid = parseCsv(text);
  if (grid.length === 0) {
    preview.errors.push({ rowNumber: 0, messageBangla: "ফাইলটি খালি" });
    return preview;
  }
  const header = grid[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const required = ["brand_name", "pieces_per_strip"];
  const missing = required.filter((n) => col(n) < 0);
  if (missing.length > 0) {
    preview.errors.push({
      rowNumber: 1,
      messageBangla: `হেডার লাইনে ${missing.join(", ")} কলাম নাই`,
    });
    return preview;
  }
  const seen = new Set(existing.map(productKey));
  const get = (cells: string[], name: string) =>
    (col(name) >= 0 ? (cells[col(name)] ?? "") : "").trim();

  grid.slice(1).forEach((cells, index) => {
    const rowNumber = index + 2;
    const brandName = get(cells, "brand_name");
    if (!brandName) {
      preview.errors.push({ rowNumber, messageBangla: "ওষুধের নাম নাই" });
      return;
    }
    const pieces = Number(get(cells, "pieces_per_strip") || "1");
    const strips = Number(get(cells, "strips_per_box") || "1");
    if (!Number.isInteger(pieces) || pieces < 1 || pieces > 1000) {
      preview.errors.push({ rowNumber, messageBangla: `${brandName}: পিস/স্ট্রিপ সংখ্যা ঠিক নয়` });
      return;
    }
    if (!Number.isInteger(strips) || strips < 1 || strips > 1000) {
      preview.errors.push({ rowNumber, messageBangla: `${brandName}: স্ট্রিপ/বক্স সংখ্যা ঠিক নয়` });
      return;
    }
    const unitText = (get(cells, "base_unit") || (pieces > 1 ? "piece" : "bottle")).toLowerCase();
    if (!BASE_UNITS.includes(unitText as BaseUnit)) {
      preview.errors.push({ rowNumber, messageBangla: `${brandName}: ইউনিট "${unitText}" চেনা যায়নি` });
      return;
    }
    let mrpStrip: number | null = null;
    const mrpText = get(cells, "mrp_per_strip_taka");
    if (mrpText) {
      try {
        mrpStrip = takaToPaisa(mrpText);
      } catch {
        preview.errors.push({ rowNumber, messageBangla: `${brandName}: দাম "${mrpText}" ঠিক নয়` });
        return;
      }
      if (mrpStrip < 0) {
        preview.errors.push({ rowNumber, messageBangla: `${brandName}: দাম ঋণাত্মক হতে পারে না` });
        return;
      }
    }
    const row: CatalogRow = {
      rowNumber,
      brandName,
      genericName: get(cells, "generic_name"),
      strength: get(cells, "strength"),
      dosageForm: get(cells, "dosage_form") || "Tablet",
      company: get(cells, "company"),
      baseUnit: unitText as BaseUnit,
      piecesPerStrip: pieces,
      stripsPerBox: strips,
      mrpPerStripPaisa: pieces > 1 ? mrpStrip : null,
      mrpPerBaseUnitPaisa:
        mrpStrip == null ? 0 : pieces > 1 ? Math.round(mrpStrip / pieces) : mrpStrip,
      aliases: get(cells, "aliases")
        .split(/[|;]/)
        .map((a) => a.trim())
        .filter(Boolean),
      isAntibiotic: flag(get(cells, "is_antibiotic")),
      isPrescriptionOnly: flag(get(cells, "is_prescription_only")),
      isControlled: flag(get(cells, "is_controlled")),
    };
    const key = productKey(row);
    if (seen.has(key)) {
      preview.duplicates.push({
        rowNumber,
        messageBangla: `${brandName} ${row.strength} — আগেই আছে, বাদ`,
      });
      return;
    }
    seen.add(key);
    preview.valid.push(row);
  });
  return preview;
}
