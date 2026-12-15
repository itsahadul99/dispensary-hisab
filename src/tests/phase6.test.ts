import { describe, expect, it } from 'vitest';
import { shortcutForKey } from '../app/shortcuts';
import {
  BackupError,
  buildBackup,
  csvEscape,
  emptyBackupTables,
  parseBackup,
  previewBackup,
  salesCsv,
  serializeBackup,
  stockCsv,
  supplierBalances,
  supplierDueCsv,
  type BackupTables,
} from '../sync/exportImport';

function sampleTables(): BackupTables {
  const tables = emptyBackupTables();
  tables.products = [
    {
      id: 'prod-napa',
      brandName: 'Napa',
      genericName: 'Paracetamol',
      strength: '500 mg',
      company: 'Beximco, Ltd',
    },
  ];
  tables.suppliers = [
    { id: 'sup-1', name: 'Rahim Traders', openingDuePaisa: 50000 },
    { id: 'sup-2', name: 'Karim "Pharma"', openingDuePaisa: 0 },
  ];
  tables.batches = [
    {
      id: 'batch-1',
      productId: 'prod-napa',
      supplierId: 'sup-1',
      batchNumber: 'B123',
      expiryYearMonth: '2027-06',
      status: 'active',
      quantityBaseUnits: 117,
      looseQuantityBaseUnits: 7,
      mrpPerBaseUnitPaisa: 120,
      totalCostRemainingPaisa: 10530,
    },
  ];
  tables.sales = [
    {
      id: 'sale-1',
      businessDate: '2026-12-15',
      createdAt: '2026-12-15T04:00:00.000Z',
      status: 'completed',
      subtotalPaisa: 360,
      discountPaisa: 0,
      totalPaisa: 360,
      cashReceivedPaisa: 1000,
      changePaisa: 640,
      bakiPaisa: 0,
      bakiName: null,
    },
  ];
  tables.saleItems = [
    { id: 'item-1', saleId: 'sale-1', productId: 'prod-napa' },
  ];
  tables.supplierLedger = [
    {
      id: 'led-1',
      supplierId: 'sup-1',
      type: 'purchase_due',
      balanceDeltaPaisa: 800000,
    },
    {
      id: 'led-2',
      supplierId: 'sup-1',
      type: 'payment',
      balanceDeltaPaisa: -500000,
    },
  ];
  tables.meta = [{ key: 'deviceId', value: 'device-1' }];
  return tables;
}

describe('Phase 6 backup export/import', () => {
  it('round-trips export -> serialize -> parse without losing rows', () => {
    const backup = buildBackup(sampleTables(), '2026-12-15T07:00:00.000Z');
    const restored = parseBackup(serializeBackup(backup));
    expect(restored.tables).toEqual(backup.tables);
    expect(restored.exportedAt).toBe('2026-12-15T07:00:00.000Z');
    const preview = previewBackup(restored);
    expect(preview.productCount).toBe(1);
    expect(preview.saleCount).toBe(1);
    expect(preview.supplierCount).toBe(2);
    expect(preview.totalRows).toBeGreaterThan(0);
  });

  it('rejects corrupt JSON and foreign files, keeping a simple error', () => {
    expect(() => parseBackup('{not json')).toThrow(BackupError);
    expect(() => parseBackup('{"format":"other-app","version":1,"tables":{}}'))
      .toThrow(BackupError);
    expect(() => parseBackup('[]')).toThrow(BackupError);
  });

  it('rejects a newer backup version instead of half-restoring it', () => {
    const backup = buildBackup(sampleTables(), '2026-12-15T07:00:00.000Z');
    const newer = JSON.stringify({ ...backup, version: 99 });
    expect(() => parseBackup(newer)).toThrow(BackupError);
  });

  it('rejects rows without an id and non-list tables', () => {
    const noId = buildBackup(sampleTables(), '2026-12-15T07:00:00.000Z');
    noId.tables.products = [{ brandName: 'No id' }];
    expect(() => parseBackup(serializeBackup(noId))).toThrow(BackupError);

    const badTable = JSON.parse(
      serializeBackup(buildBackup(sampleTables(), '2026-12-15T07:00:00.000Z')),
    );
    badTable.tables.sales = 'oops';
    expect(() => parseBackup(JSON.stringify(badTable))).toThrow(BackupError);
  });

  it('accepts an older backup missing newer tables as empty', () => {
    const backup = buildBackup(sampleTables(), '2026-12-15T07:00:00.000Z');
    const raw = JSON.parse(serializeBackup(backup));
    delete raw.tables.dayCloses;
    delete raw.tables.heldBills;
    const restored = parseBackup(JSON.stringify(raw));
    expect(restored.tables.dayCloses).toEqual([]);
    expect(restored.tables.products).toHaveLength(1);
  });

  it('supplier balance = opening due + signed ledger deltas', () => {
    const balances = supplierBalances(sampleTables());
    // 500.00 opening + 8,000 due - 5,000 payment = 3,500.00 taka due
    expect(balances.find((b) => b.supplierId === 'sup-1')?.balancePaisa)
      .toBe(350000);
    expect(balances.find((b) => b.supplierId === 'sup-2')?.balancePaisa)
      .toBe(0);
  });

  it('CSV exports escape commas/quotes and carry taka amounts', () => {
    expect(csvEscape('Beximco, Ltd')).toBe('"Beximco, Ltd"');
    expect(csvEscape('Karim "Pharma"')).toBe('"Karim ""Pharma"""');
    const tables = sampleTables();
    expect(stockCsv(tables)).toContain('"Beximco, Ltd"');
    expect(stockCsv(tables)).toContain('117');
    expect(salesCsv(tables)).toContain('3.60');
    expect(salesCsv(tables)).toContain('6.40');
    expect(supplierDueCsv(tables)).toContain('3500.00');
    expect(supplierDueCsv(tables)).toContain('due');
  });
});

describe('Phase 6 laptop shortcuts', () => {
  it('F-keys navigate to their screens', () => {
    expect(shortcutForKey({ key: 'F2' })).toEqual({
      type: 'navigate', screen: 'sale',
    });
    expect(shortcutForKey({ key: 'F3' })).toEqual({
      type: 'navigate', screen: 'stock',
    });
    expect(shortcutForKey({ key: 'F4' })).toEqual({
      type: 'navigate', screen: 'purchase',
    });
    expect(shortcutForKey({ key: 'F5' })).toEqual({
      type: 'navigate', screen: 'cash',
    });
  });

  it('Ctrl+number navigates in sidebar order', () => {
    expect(shortcutForKey({ key: '1', ctrlKey: true })).toEqual({
      type: 'navigate', screen: 'home',
    });
    expect(shortcutForKey({ key: '8', ctrlKey: true })).toEqual({
      type: 'navigate', screen: 'settings',
    });
    expect(shortcutForKey({ key: '9', ctrlKey: true })).toBeNull();
  });

  it('Ctrl+K focuses search and Ctrl+Enter is sale Done, even while typing', () => {
    expect(
      shortcutForKey({ key: 'k', ctrlKey: true, isEditableTarget: true }),
    ).toEqual({ type: 'focus-search' });
    expect(
      shortcutForKey({ key: 'Enter', ctrlKey: true, isEditableTarget: true }),
    ).toEqual({ type: 'sale-done' });
  });

  it('plain typing is never intercepted', () => {
    for (const key of ['n', 'a', '5', 'Enter', ' ']) {
      expect(shortcutForKey({ key, isEditableTarget: true })).toBeNull();
      expect(shortcutForKey({ key })).toBeNull();
    }
    expect(shortcutForKey({ key: '/', isEditableTarget: true })).toBeNull();
    expect(shortcutForKey({ key: '/' })).toEqual({ type: 'focus-search' });
  });

  it('Esc goes home, but only leaves the field while typing', () => {
    expect(shortcutForKey({ key: 'Escape' })).toEqual({
      type: 'navigate', screen: 'home',
    });
    expect(shortcutForKey({ key: 'Escape', isEditableTarget: true }))
      .toEqual({ type: 'blur-field' });
  });
});
