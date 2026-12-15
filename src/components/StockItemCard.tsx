import type { ReactNode } from "react";
import type { StockRow } from "../db/repositories";
import { formatTaka } from "../domain/money";
import {
  severityOfHealthClass,
  type BatchHealthEntry,
} from "../domain/stockHealth";
import { ExpiryBadge } from "./StatusBadge";

/**
 * Shared medicine/batch display + edit affordance.
 * Every list that shows a medicine (stock, report details, home alerts,
 * shopping list) renders one of these cards and opens the same
 * MedicineEditPanel, so price/quantity can be fixed from wherever the
 * shopkeeper spots the problem.
 */

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-raised p-4 font-bold">{children}</p>;
}

export interface StockBadge {
  label: string;
  tone: "warn" | "danger" | "neutral";
}

const badgeCls: Record<StockBadge["tone"], string> = {
  warn: "bg-warnbg text-warnink",
  danger: "bg-dangerbg text-dangerink",
  neutral: "bg-raised text-ink",
};

export function StockItemCard({
  title,
  subtitle,
  stockLabel,
  stockDanger = false,
  expiryYearMonth,
  expirySeverity,
  badges = [],
  onEdit,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  stockLabel: string;
  stockDanger?: boolean;
  expiryYearMonth?: string | null;
  expirySeverity?: "safe" | "warning_90" | "critical_30" | "expired";
  badges?: StockBadge[];
  onEdit?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <button
          type="button"
          onClick={onEdit}
          disabled={!onEdit}
          className="min-h-12 min-w-0 flex-1 text-left disabled:cursor-default"
        >
          <span className="block text-lg font-bold">
            {title}
            {badges.map((badge) => (
              <span
                key={badge.label}
                className={`ml-2 rounded px-2 py-0.5 text-base ${badgeCls[badge.tone]}`}
              >
                {badge.label}
              </span>
            ))}
          </span>
          {subtitle ? (
            <span className="block text-base text-ink2 tabular-nums">
              {subtitle}
            </span>
          ) : null}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-xl bg-raised px-3 py-1.5 font-bold tabular-nums ${stockDanger ? "text-dangerink" : "text-ink"}`}
          >
            {stockLabel}
          </span>
          {expiryYearMonth ? (
            <ExpiryBadge
              severity={expirySeverity ?? "warning_90"}
              expiryYearMonth={expiryYearMonth}
            />
          ) : expiryYearMonth === null ? (
            <span className="rounded-full bg-raised px-2.5 py-0.5 text-base font-bold">
              মেয়াদ জানা নাই
            </span>
          ) : null}
        </div>
      </div>
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className="mt-3 mr-2 min-h-12 rounded-xl border border-accent bg-card px-4 font-bold text-accentdark"
        >
          দাম/পরিমাণ ঠিক করুন
        </button>
      ) : null}
      {children}
    </div>
  );
}

/** One medicine (all its batches together) — stock list, low-stock lists. */
export function ProductStockCard({
  row,
  extraMeta,
  onEdit,
  children,
}: {
  row: StockRow;
  extraMeta?: ReactNode;
  onEdit?: () => void;
  children?: ReactNode;
}) {
  const { product } = row;
  const badges: StockBadge[] = [];
  if (product.isDemo) badges.push({ label: "ডেমো", tone: "warn" });
  if (product.isAntibiotic)
    badges.push({ label: "অ্যান্টিবায়োটিক", tone: "danger" });
  if (row.isLowStock) badges.push({ label: "স্টক কম", tone: "danger" });
  return (
    <StockItemCard
      title={`${product.brandName} ${product.strength} ${product.dosageForm}`}
      subtitle={
        <>
          {product.genericName} • {product.company} • MRP{" "}
          {formatTaka(
            product.defaultMrpPerStripPaisa ??
              product.defaultMrpPerBaseUnitPaisa,
          )}
          {product.piecesPerStrip > 1 ? "/strip" : ""}
          {extraMeta ? <> • {extraMeta}</> : null}
        </>
      }
      stockLabel={row.stockLabel}
      stockDanger={row.isLowStock}
      expiryYearMonth={row.nearestExpiry}
      expirySeverity={
        row.expirySeverity === "unknown" ? "warning_90" : row.expirySeverity
      }
      badges={badges}
      onEdit={onEdit}
    >
      {children}
    </StockItemCard>
  );
}

/** One batch — near-expiry / expired / quarantine detail lists. */
export function BatchStockCard({
  entry,
  onEdit,
  children,
}: {
  entry: BatchHealthEntry;
  onEdit?: () => void;
  children?: ReactNode;
}) {
  const badges: StockBadge[] = entry.isQuarantined
    ? [{ label: "কোয়ারেন্টিন (বিক্রি বন্ধ)", tone: "danger" }]
    : [];
  return (
    <StockItemCard
      title={`${entry.product.brandName} ${entry.product.strength} ${entry.product.dosageForm}`}
      subtitle={
        <>
          ব্যাচ {entry.batch.batchNumber ?? "জানা নাই"} • সরবরাহকারী{" "}
          {entry.supplierName ?? "জানা নাই"} • কেনা মূল্য{" "}
          {formatTaka(entry.costValuePaisa)}
          {entry.daysRemaining !== null
            ? entry.daysRemaining >= 0
              ? ` • ${entry.daysRemaining} দিন বাকি`
              : ` • ${Math.abs(entry.daysRemaining)} দিন আগে মেয়াদ শেষ`
            : " • মেয়াদ জানা নাই"}
        </>
      }
      stockLabel={entry.stockLabel}
      expiryYearMonth={entry.batch.expiryYearMonth || null}
      expirySeverity={severityOfHealthClass(entry.healthClass)}
      badges={badges}
      onEdit={onEdit}
    >
      {children}
    </StockItemCard>
  );
}
