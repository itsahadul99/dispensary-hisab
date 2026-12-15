import { PhaseBanner, ScreenHeader } from '../../components/StatusBadge';

export function ReportsShellView({ onBack }: { onBack: () => void }) {
  const reportList = [
    'দৈনিক ও মাসিক বিক্রি ও লাভ',
    'বেশি ও কম বিক্রি হওয়া ওষুধ',
    'মেয়াদ কাছে (৩০/৬০/৯০ দিন) ও মেয়াদোত্তীর্ণ স্টক',
    'অ্যান্টিবায়োটিক রেজিস্টার',
    'নিয়ন্ত্রিত ওষুধ রেজিস্টার',
    'ক্যাশ লেজার ও ডিসকাউন্ট হিসাব',
  ];

  return (
    <div className="space-y-4">
      <ScreenHeader
        title="রিপোর্ট"
        subtitle="দোকানের প্রয়োজনীয় হিসাব ও রেজিস্টার"
        onBack={onBack}
      />
      <PhaseBanner
        title="ধাপ ৫-এ পূর্ণ রিপোর্ট সক্রিয় হবে"
        description="সকল বিক্রি, স্টক, মেয়াদ ও ক্যাশ লেজার ডাটা যুক্ত হলে নিচের রিপোর্টগুলো স্বয়ংক্রিয়ভাবে তৈরি হবে।"
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {reportList.map((title) => (
          <div
            key={title}
            className="rounded-xl border border-slate-200 bg-white p-4 text-sm font-semibold text-slate-800 shadow-2xs"
          >
            {title}
          </div>
        ))}
      </div>
    </div>
  );
}
