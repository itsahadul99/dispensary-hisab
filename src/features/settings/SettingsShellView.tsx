import { PhaseBanner, ScreenHeader } from '../../components/StatusBadge';

export function SettingsShellView({ onBack }: { onBack: () => void }) {
  return (
    <div className="space-y-4">
      <ScreenHeader
        title="সেটিংস ও ব্যাকআপ"
        subtitle="দোকানের তথ্য, পিন লক ও ব্যাকআপ"
        onBack={onBack}
      />
      <PhaseBanner
        title="ধাপ ৬ ও ৭-এ ব্যাকআপ, রিস্টোর ও পিন লক যুক্ত হবে"
        description="আপনার দোকানের সব হিসাব ফোনে ও ল্যাপটপে অফলাইনে সংরক্ষিত থাকবে। JSON/CSV ব্যাকআপ এবং ঐচ্ছিক ৪-সংখ্যার পিন লক পরের ধাপে যুক্ত হবে।"
      />
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <p className="text-sm font-bold text-slate-900">দোকানের নাম</p>
            <p className="text-xs text-slate-500">স্থানীয় ডিসপেনসারি</p>
          </div>
          <span className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            অফলাইন প্রথম
          </span>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-bold text-slate-900">ডাটা গোপনীয়তা</p>
            <p className="text-xs text-slate-500">
              সব হিসাব কেবল আপনার নিজের ডিভাইসে থাকে
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
