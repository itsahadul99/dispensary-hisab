import {
  BarChart3,
  Boxes,
  Calculator,
  Home,
  PackagePlus,
  Settings,
  ShoppingBag,
  Users,
} from "lucide-react";
import type { AppScreen } from "../domain/types";

export interface NavItem {
  id: AppScreen;
  label: string;
  shortcut?: string;
  icon: typeof Home;
}

/** Always-visible bottom-nav / sidebar screens. */
export const PRIMARY_NAV: NavItem[] = [
  { id: "home", label: "হোম", icon: Home },
  { id: "sale", label: "বিক্রি", shortcut: "F2", icon: ShoppingBag },
  { id: "stock", label: "স্টক", shortcut: "F3", icon: Boxes },
  { id: "purchase", label: "কেনা", shortcut: "F4", icon: PackagePlus },
  { id: "cash", label: "হিসাব", shortcut: "F5", icon: Calculator },
];

/**
 * Screens that used to require going back Home on small phones.
 * Desktop shows them in the sidebar; mobile reaches them through the
 * bottom-nav "আরো" (More) menu.
 */
export const SECONDARY_NAV: NavItem[] = [
  { id: "suppliers", label: "সরবরাহকারী", shortcut: "F6", icon: Users },
  { id: "reports", label: "রিপোর্ট", shortcut: "F7", icon: BarChart3 },
  { id: "settings", label: "সেটিংস", shortcut: "F8", icon: Settings },
];

/** True when the mobile "আরো" button should look active. */
export function isMoreScreen(screen: AppScreen): boolean {
  return SECONDARY_NAV.some((item) => item.id === screen);
}
