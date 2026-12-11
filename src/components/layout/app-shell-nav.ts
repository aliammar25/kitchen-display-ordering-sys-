/** Primary guest navigation link definitions and active-route matching helpers. */

export interface NavItem {
  readonly to: "/" | "/menu" | "/table" | "/track" | "/about";
  readonly labelEn: string;
  readonly labelAr: string;
}

export const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { to: "/", labelEn: "Home", labelAr: "الرئيسية" },
  { to: "/menu", labelEn: "Menu", labelAr: "المنيو" },
  { to: "/table", labelEn: "Table", labelAr: "الترابيزة" },
  { to: "/track", labelEn: "Track", labelAr: "المتابعة" },
  { to: "/about", labelEn: "About", labelAr: "قصتنا" },
];
