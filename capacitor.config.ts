import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Android packaging (Phase 6). The web build in `dist/` is the app;
 * Capacitor wraps it in an Android WebView where Dexie/IndexedDB keeps
 * working offline. Hash routing (#/sale) needs no server rewrites.
 *
 * One-time on a machine with Android Studio:
 *   pnpm install
 *   pnpm build
 *   pnpm android:add      (generates the android/ project)
 *   pnpm android:open     (build/run the APK from Android Studio)
 * After web changes: pnpm android:sync
 */
const config: CapacitorConfig = {
  appId: 'com.dispensaryhisab.app',
  appName: 'ডিসপেনসারি হিসাব',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
};

export default config;
