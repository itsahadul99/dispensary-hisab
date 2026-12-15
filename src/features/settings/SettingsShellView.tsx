import { useState } from 'react';
import { PhaseBanner, ScreenHeader } from '../../components/StatusBadge';
import { deleteDemoData } from '../../db/seed';
import { getHomeCounts } from '../../db/repositories';
import { useLiveData } from '../../db/useLiveData';

export function SettingsShellView({ onBack }: { onBack: () => void }) {
  const [message, setMessage] = useState('');
  const { data: counts } = useLiveData(() => getHomeCounts());
  async function removeDemo() {
    if (!window.confirm('Demo ওষুধ ও Demo স্টক মুছে যাবে। আপনার নিজের যোগ করা ডাটা থাকবে।')) return;
    await deleteDemoData();
    setMessage('Demo ডাটা মুছে গেছে');
  }
  return (
    <div className="space-y-4">
      <ScreenHeader title="সেটিংস ও ব্যাকআপ" subtitle="অফলাইন ডাটা, Demo ডাটা" onBack={onBack} />
      <PhaseBanner title="ধাপ ২: অফলাইন ডাটাবেস চালু" description="ওষুধ, স্টক ও শুরুর স্টক এই ডিভাইসে IndexedDB-তে সেভ থাকে। পেজ রিফ্রেশ বা অ্যাপ আবার খুললেও ডাটা থাকবে। ব্যাকআপ/রিস্টোর ধাপ ৬-এ আসবে।" />
      {message ? <p className="rounded-xl bg-teal-50 p-3 font-bold text-teal-900">{message}</p> : null}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="font-bold">ওষুধ: {counts?.productCount ?? 0} টি • স্টক কম: {counts?.lowStockCount ?? 0} টি • মেয়াদ সতর্কতা: {counts?.nearExpiryCount ?? 0} টি</p>
        <button type="button" onClick={removeDemo} className="min-h-12 rounded-xl bg-red-700 px-5 font-extrabold text-white">Demo ডাটা মুছুন</button>
      </div>
    </div>
  );
}
