import { useState } from 'react';
import { ExpiryBadge, ScreenHeader } from '../../components/StatusBadge';
import { addOpeningStock, addProduct, listStockRows, type StockRow } from '../../db/repositories';
import { useLiveData } from '../../db/useLiveData';
import { formatTaka, takaToPaisa } from '../../domain/money';

const inputCls = 'min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base';
const labelCls = 'text-sm font-bold text-slate-700';

export function StockShellView({ onBack }: { onBack: () => void }) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [sealed, setSealed] = useState('0');
  const [loose, setLoose] = useState('0');
  const [baseQty, setBaseQty] = useState('0');
  const [expiry, setExpiry] = useState('');
  const [unknownExpiry, setUnknownExpiry] = useState(false);
  const [batchNo, setBatchNo] = useState('');
  const [totalCost, setTotalCost] = useState('');
  const [message, setMessage] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newStrength, setNewStrength] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newGeneric, setNewGeneric] = useState('');
  const [newPieces, setNewPieces] = useState('10');
  const [newMrp, setNewMrp] = useState('');

  const { data: rows, error } = useLiveData(() => listStockRows(undefined, query), [query]);
  const selected: StockRow | undefined = rows?.find((r) => r.product.id === selectedId) ?? rows?.[0];

  async function submitOpening() {
    if (!selected) return;
    try {
      await addOpeningStock({
        productId: selected.product.id,
        sealedStrips: Number(sealed) || 0,
        looseUnits: Number(loose) || 0,
        baseQuantity: Number(baseQty) || 0,
        expiryYearMonth: unknownExpiry ? '' : expiry,
        batchNumber: batchNo,
        totalCostPaisa: totalCost ? takaToPaisa(totalCost) : null,
      });
      setMessage('শুরুর স্টক সেভ হয়েছে');
      setSealed('0'); setLoose('0'); setBaseQty('0'); setBatchNo(''); setTotalCost('');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'সেভ হয়নি'); }
  }

  async function submitProduct() {
    try {
      const pieces = Math.max(1, Number(newPieces) || 1);
      const mrpStrip = newMrp ? takaToPaisa(newMrp) : null;
      const product = await addProduct({
        brandName: newName, genericName: newGeneric, strength: newStrength, dosageForm: 'Tablet',
        company: newCompany, piecesPerStrip: pieces, stripsPerBox: 10,
        mrpPerStripPaisa: pieces > 1 ? mrpStrip : null,
        mrpPerBaseUnitPaisa: mrpStrip ? Math.round(mrpStrip / pieces) : 0,
        aliases: [],
      });
      setSelectedId(product.id); setShowAdd(false); setMessage('নতুন ওষুধ যোগ হয়েছে');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'যোগ হয়নি'); }
  }

  return (
    <div className="space-y-4">
      <ScreenHeader title="স্টক" subtitle="অফলাইন ডাটাবেস • সিল করা স্ট্রিপ + খোলা পিস" onBack={onBack} />
      <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)}
        placeholder="ওষুধ খুঁজুন: napa, nepa, paracetamol, seclo…"
        className="min-h-14 w-full rounded-2xl border-2 border-teal-600 bg-white px-4 text-lg font-semibold" />
      {error ? <p className="rounded-xl bg-red-50 p-3 font-bold text-red-800">{error}</p> : null}
      {message ? <p className="rounded-xl bg-teal-50 p-3 font-bold text-teal-900">{message}</p> : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="text-lg font-extrabold">শুরুর স্টক এন্ট্রি</h3>
        <p className="text-sm text-slate-600">ওষুধ সিলেক্ট করে সিল করা স্ট্রিপ ও খোলা পিস আলাদা লিখুন। মেয়াদ মাস/বছর দিন।</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={labelCls}>ওষুধ
            <select className={inputCls} value={selected?.product.id ?? ''} onChange={(e) => setSelectedId(e.target.value)}>
              {(rows ?? []).map((r) => <option key={r.product.id} value={r.product.id}>{r.product.brandName} {r.product.strength} {r.product.dosageForm}{r.product.isDemo ? ' (Demo)' : ''}</option>)}
            </select>
          </label>
          {selected && selected.product.piecesPerStrip > 1 ? (<>
            <label className={labelCls}>সিল করা স্ট্রিপ<input type="number" min="0" className={inputCls} value={sealed} onChange={(e) => setSealed(e.target.value)} /></label>
            <label className={labelCls}>খোলা পিস<input type="number" min="0" className={inputCls} value={loose} onChange={(e) => setLoose(e.target.value)} /></label>
          </>) : (
            <label className={labelCls}>পরিমাণ ({selected?.product.baseUnit ?? 'piece'})<input type="number" min="0" className={inputCls} value={baseQty} onChange={(e) => setBaseQty(e.target.value)} /></label>
          )}
          <label className={labelCls}>মেয়াদ (YYYY-MM)<input className={inputCls} placeholder="2027-06" disabled={unknownExpiry} value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
          <label className={labelCls}>ব্যাচ নম্বর (ঐচ্ছিক)<input className={inputCls} value={batchNo} onChange={(e) => setBatchNo(e.target.value)} /></label>
          <label className={labelCls}>মোট কেনা দাম টাকা (ঐচ্ছিক)<input type="number" min="0" className={inputCls} value={totalCost} onChange={(e) => setTotalCost(e.target.value)} /></label>
          <label className="flex min-h-12 items-center gap-2 font-bold"><input type="checkbox" className="h-5 w-5" checked={unknownExpiry} onChange={(e) => setUnknownExpiry(e.target.checked)} /> মেয়াদ জানা নাই</label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={submitOpening} className="min-h-12 rounded-xl bg-teal-700 px-5 font-extrabold text-white">স্টক সেভ করুন</button>
          <button type="button" onClick={() => setShowAdd(!showAdd)} className="min-h-12 rounded-xl border border-slate-300 bg-white px-5 font-extrabold">নতুন ওষুধ যোগ করুন</button>
        </div>
        {showAdd ? (
          <div className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className={labelCls}>নাম<input className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} /></label>
            <label className={labelCls}>শক্তি<input className={inputCls} placeholder="500 mg" value={newStrength} onChange={(e) => setNewStrength(e.target.value)} /></label>
            <label className={labelCls}>কোম্পানি<input className={inputCls} value={newCompany} onChange={(e) => setNewCompany(e.target.value)} /></label>
            <label className={labelCls}>জেনেরিক<input className={inputCls} value={newGeneric} onChange={(e) => setNewGeneric(e.target.value)} /></label>
            <label className={labelCls}>প্রতি স্ট্রিপে পিস<input type="number" className={inputCls} value={newPieces} onChange={(e) => setNewPieces(e.target.value)} /></label>
            <label className={labelCls}>স্ট্রিপ MRP টাকা<input type="number" className={inputCls} value={newMrp} onChange={(e) => setNewMrp(e.target.value)} /></label>
            <button type="button" onClick={submitProduct} className="min-h-12 rounded-xl bg-slate-900 px-5 font-extrabold text-white">যোগ করুন</button>
          </div>
        ) : null}
      </section>

      <div className="space-y-3">
        {(rows ?? []).map((row) => (
          <button key={row.product.id} type="button" onClick={() => setSelectedId(row.product.id)}
            className="flex w-full flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left sm:flex-row sm:items-center">
            <div>
              <h3 className="text-lg font-extrabold">{row.product.brandName} {row.product.strength} {row.product.dosageForm}
                {row.product.isDemo ? <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Demo</span> : null}
                {row.product.isAntibiotic ? <span className="ml-2 rounded bg-red-100 px-2 py-0.5 text-xs text-red-900">অ্যান্টিবায়োটিক</span> : null}
              </h3>
              <p className="text-sm text-slate-600">{row.product.genericName} • {row.product.company} • MRP {formatTaka(row.product.defaultMrpPerStripPaisa ?? row.product.defaultMrpPerBaseUnitPaisa)}{row.product.piecesPerStrip > 1 ? '/strip' : ''}</p>
              {row.isLowStock ? <p className="text-sm font-bold text-red-700">স্টক কম</p> : null}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-xl bg-indigo-50 px-3 py-1.5 font-bold text-indigo-900 tabular-nums">{row.stockLabel}</span>
              {row.nearestExpiry ? <ExpiryBadge severity={row.expirySeverity === 'unknown' ? 'warning_90' : row.expirySeverity} expiryYearMonth={row.nearestExpiry} />
                : <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold">মেয়াদ জানা নাই</span>}
            </div>
          </button>
        ))}
        {rows && rows.length === 0 ? <p className="rounded-2xl bg-white p-6 text-center font-bold">ওষুধ পাওয়া যায়নি</p> : null}
        {!rows ? <p className="rounded-2xl bg-white p-6 text-center font-bold">লোড হচ্ছে…</p> : null}
      </div>
    </div>
  );
}
