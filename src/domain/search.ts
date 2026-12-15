import type { Product } from './types';

export function normalizeSearchText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]+/g, ' ').trim();
}

function scoreProduct(product: Product, query: string, inStock: boolean): number {
  const q = normalizeSearchText(query);
  if (!q) return inStock ? 10 : 0;
  const brand = normalizeSearchText(product.brandName);
  const generic = normalizeSearchText(product.genericName);
  const company = normalizeSearchText(product.company);
  const strength = normalizeSearchText(product.strength);
  const aliases = product.aliases.map(normalizeSearchText);
  const haystack = [brand, generic, company, strength, product.dosageForm, ...aliases].join(' ');
  let score = -1;
  if (brand === q) score = 100;
  else if (brand.startsWith(q)) score = 90;
  else if (aliases.some((a) => a === q || a.startsWith(q))) score = 85;
  else if (generic.startsWith(q)) score = 75;
  else if (haystack.split(' ').some((w) => w.startsWith(q))) score = 65;
  else if (q.split(' ').every((part) => haystack.includes(part))) score = 50;
  else if (haystack.includes(q)) score = 40;
  if (score < 0) return -1;
  return score + (inStock ? 5 : 0);
}

export function searchProducts(
  products: readonly Product[],
  query: string,
  stockByProductId: ReadonlyMap<string, number> = new Map(),
  limit = 50,
): Product[] {
  return products
    .filter((p) => p.isActive)
    .map((p) => ({ p, score: scoreProduct(p, query, (stockByProductId.get(p.id) ?? 0) > 0) }))
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score || a.p.brandName.localeCompare(b.p.brandName))
    .slice(0, limit)
    .map((x) => x.p);
}
