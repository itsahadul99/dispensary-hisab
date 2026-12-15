import { PhaseBanner, ScreenHeader } from '../../components/StatusBadge';

export function SuppliersShellView({ onBack }: { onBack: () => void }) {
  return (
    <div className="space-y-4">
      <ScreenHeader
        title="সরবরাহকারী ও বাকি"
        subtitle="কোম্পানি / SR অনুযায়ী পাওনা ও জমার ইতিহাস"
        onBack={onBack}
      />
      <PhaseBanner
        title="ধাপ ৪-এ সরবরাহকারী হিসাব যুক্ত হবে"
        description="এখানে প্রতিটি সরবরাহকারীর মোট বিল, নগদ প্রদান, বর্তমান বাকি ও মেমো ইতিহাস দেখা এবং বকেয়া পরিশোধ করা যাবে।"
      />
    </div>
  );
}
