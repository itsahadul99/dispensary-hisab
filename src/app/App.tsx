import { useEffect, useState } from 'react';
import { ensureSeedData } from '../db/seed';
import type { AppScreen } from '../domain/types';
import { CashShellView } from '../features/cash/CashShellView';
import { HomeView } from '../features/home/HomeView';
import { PurchaseShellView } from '../features/purchase/PurchaseShellView';
import { ReportsShellView } from '../features/reports/ReportsShellView';
import { SaleShellView } from '../features/sale/SaleShellView';
import { SettingsShellView } from '../features/settings/SettingsShellView';
import { StockShellView } from '../features/stock/StockShellView';
import { SuppliersShellView } from '../features/suppliers/SuppliersShellView';
import { AppShell } from './AppShell';

export function App() {
  const [activeScreen, setActiveScreen] = useState<AppScreen>('home');
  useEffect(() => { void ensureSeedData(); }, []);

  const goHome = () => setActiveScreen('home');

  return (
    <AppShell activeScreen={activeScreen} onNavigate={setActiveScreen}>
      {activeScreen === 'home' && <HomeView onNavigate={setActiveScreen} />}
      {activeScreen === 'sale' && <SaleShellView onBack={goHome} />}
      {activeScreen === 'stock' && <StockShellView onBack={goHome} />}
      {activeScreen === 'purchase' && <PurchaseShellView onBack={goHome} />}
      {activeScreen === 'cash' && <CashShellView onBack={goHome} />}
      {activeScreen === 'suppliers' && <SuppliersShellView onBack={goHome} />}
      {activeScreen === 'reports' && <ReportsShellView onBack={goHome} />}
      {activeScreen === 'settings' && <SettingsShellView onBack={goHome} />}
    </AppShell>
  );
}
