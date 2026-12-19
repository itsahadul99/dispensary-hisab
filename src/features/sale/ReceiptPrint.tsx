import { dateLocale } from "../../i18n";
import type { SaleItemRecord, SaleRecord } from "../../db/database";
import { formatTaka } from "../../domain/money";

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
  const when = new Date(sale.createdAt).toLocaleString(dateLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <div id="receipt-print" aria-hidden="true">
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 18, fontWeight: 800 }}>ডিসপেনসারি হিসাব</div>
        <div style={{ fontSize: 12 }}>{when}</div>
        <div style={{ fontSize: 12 }}>রসিদ #{sale.id.slice(-6)}</div>
      </div>
      <hr />
      <table
        style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}
      >
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td style={{ padding: "2px 0" }}>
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
        style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}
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
          <tr style={{ fontWeight: 800, fontSize: 15 }}>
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
      <div style={{ textAlign: "center", fontSize: 12 }}>
        ধন্যবাদ, আবার আসবেন
      </div>
    </div>
  );
}
