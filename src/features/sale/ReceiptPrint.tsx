import { dateLocale } from "../../i18n";
import type { SaleItemRecord, SaleRecord } from "../../db/database";
import { formatTaka } from "../../domain/money";
import { getMetaValue } from "../../db/eventService";
import { useLiveData } from "../../db/useLiveData";
import { PAPERS, SIZE_FACTOR, getReceiptPrefs } from "../../platform/receiptPrefs";

/** "261219-007": date + that day's running number. Old sales fall back to the id tail. */
export function formatReceiptNo(
  businessDate: string,
  receiptNo: number | undefined,
  id: string,
): string {
  if (!receiptNo) return id.slice(-6);
  const ymd = businessDate.replace(/-/g, "").slice(2);
  return `${ymd}-${String(receiptNo).padStart(3, "0")}`;
}

/**
 * Printable receipt for the last completed sale (Phase 6, optional print —
 * never mandatory, spec Section 6). Hidden on screen; the print stylesheet
 * in index.css shows only this block, sized for 80mm thermal or A5 paper.
 * Ctrl+P on the sale screen prints it.
 */
export function ReceiptPrint({
  sale,
  items,
}: {
  sale: SaleRecord;
  items: SaleItemRecord[];
}) {
  // The receipt carries the shop's own name (Settings → দোকান ও ডিভাইস).
  const { data: shop } = useLiveData(async () =>
    ((await getMetaValue("shopName")) ?? "").trim(),
  );
  const prefs = getReceiptPrefs();
  const paper = PAPERS[prefs.paper];
  const base = Math.round(paper.basePx * SIZE_FACTOR[prefs.size]);
  const small = Math.round(base * 0.9);
  const total = Math.round(base * 1.3);
  const title = Math.round(base * 1.5);
  const when = new Date(sale.createdAt).toLocaleString(dateLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <div
      id="receipt-print"
      aria-hidden="true"
      style={{ width: paper.width, fontSize: base }}
    >
      <style>{`@media print { @page { size: ${paper.page}; margin: 4mm; } #receipt-print { width: ${paper.width} !important; } }`}</style>
      <div style={{ textAlign: "center" }}>
        <div {...(shop ? { "data-no-i18n": "" } : {})} style={{ fontSize: title, fontWeight: 800 }}>
          {shop || "ডিসপেনসারি হিসাব"}
        </div>
        <div style={{ fontSize: small }}>{when}</div>
        <div style={{ fontSize: small }}>
          রসিদ #{formatReceiptNo(sale.businessDate, sale.receiptNo, sale.id)}
        </div>
      </div>
      <hr />
      <table
        style={{ width: "100%", fontSize: base, borderCollapse: "collapse" }}
      >
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td style={{ padding: "3px 0" }}>
                {item.productNameSnapshot}
                <span style={{ color: "#444" }}>
                  {" "}
                  × {item.quantityBaseUnits} পিস
                </span>
              </td>
              <td style={{ padding: "2px 0", textAlign: "right" }}>
                {formatTaka(item.lineTotalPaisa)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <hr />
      <table
        style={{ width: "100%", fontSize: base, borderCollapse: "collapse" }}
      >
        <tbody>
          <tr>
            <td>মোট দাম</td>
            <td style={{ textAlign: "right" }}>
              {formatTaka(sale.subtotalPaisa)}
            </td>
          </tr>
          {sale.discountPaisa > 0 ? (
            <tr>
              <td>ছাড়</td>
              <td style={{ textAlign: "right" }}>
                −{formatTaka(sale.discountPaisa)}
              </td>
            </tr>
          ) : null}
          {sale.roundingAdjustmentPaisa !== 0 ? (
            <tr>
              <td>রাউন্ডিং</td>
              <td style={{ textAlign: "right" }}>
                {sale.roundingAdjustmentPaisa > 0 ? "+" : ""}
                {formatTaka(sale.roundingAdjustmentPaisa)}
              </td>
            </tr>
          ) : null}
          <tr style={{ fontWeight: 800, fontSize: total }}>
            <td>চূড়ান্ত বিল</td>
            <td style={{ textAlign: "right" }}>
              {formatTaka(sale.totalPaisa)}
            </td>
          </tr>
          <tr>
            <td>ক্রেতা দিলেন</td>
            <td style={{ textAlign: "right" }}>
              {formatTaka(sale.cashReceivedPaisa)}
            </td>
          </tr>
          {sale.changePaisa > 0 ? (
            <tr>
              <td>ফেরত</td>
              <td style={{ textAlign: "right" }}>
                {formatTaka(sale.changePaisa)}
              </td>
            </tr>
          ) : null}
          {sale.bakiPaisa > 0 ? (
            <tr>
              <td>বাকি{sale.bakiName ? ` (${sale.bakiName})` : ""}</td>
              <td style={{ textAlign: "right" }}>
                {formatTaka(sale.bakiPaisa)}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <hr />
      <div style={{ textAlign: "center", fontSize: small }}>
        ধন্যবাদ, আবার আসবেন
      </div>
    </div>
  );
}
