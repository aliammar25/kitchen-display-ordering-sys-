/** Role labels, badge colors, and allowed workspace routing rules for staff accounts. */
import type { MemberRole } from "@/domain/contracts";

export interface StaffRoleMeta {
  readonly role: MemberRole;
  readonly labelEn: string;
  readonly labelAr: string;
  readonly badgeCls: string;
  readonly defaultRoute: "/admin" | "/kds" | "/cashier" | "/floor" | "/menu";
}

export const STAFF_ROLE_META: Record<MemberRole, StaffRoleMeta> = {
  admin: {
    role: "admin",
    labelEn: "Admin",
    labelAr: "مدير النظام",
    badgeCls:
      "border-primary/40 bg-primary/15 text-primary-ink dark:text-primary",
    defaultRoute: "/admin",
  },
  kitchen: {
    role: "kitchen",
    labelEn: "Kitchen",
    labelAr: "المطبخ (KDS)",
    badgeCls:
      "border-primary/35 bg-primary/10 text-primary-ink dark:text-primary",
    defaultRoute: "/kds",
  },
  floor: {
    role: "floor",
    labelEn: "Floor staff",
    labelAr: "طاقم الصالة",
    badgeCls:
      "border-primary/35 bg-primary/10 text-primary-ink dark:text-primary",
    defaultRoute: "/floor",
  },
  cashier: {
    role: "cashier",
    labelEn: "Cashier",
    labelAr: "الكاشير (POS)",
    badgeCls:
      "border-status-ready/35 bg-status-ready-bg text-status-ready dark:text-status-ready",
    defaultRoute: "/cashier",
  },
  customer: {
    role: "customer",
    labelEn: "Guest",
    labelAr: "ضيف",
    badgeCls: "border-border bg-secondary text-muted-foreground",
    defaultRoute: "/menu",
  },
};

export interface StaffWorkspaceLink {
  readonly to: "/admin" | "/cashier" | "/kds" | "/floor";
  readonly labelEn: string;
  readonly labelAr: string;
  /** Compact label for the phone header chip, where the full label cannot fit. */
  readonly shortEn: string;
  readonly roles: ReadonlyArray<MemberRole>;
}

export const STAFF_WORKSPACES: ReadonlyArray<StaffWorkspaceLink> = [
  {
    to: "/admin",
    labelEn: "Admin",
    labelAr: "الإدارة",
    shortEn: "Admin",
    roles: ["admin"],
  },
  {
    to: "/cashier",
    labelEn: "Cashier POS",
    labelAr: "الكاشير",
    shortEn: "POS",
    roles: ["cashier", "admin"],
  },
  {
    to: "/kds",
    labelEn: "Kitchen KDS",
    labelAr: "المطبخ",
    shortEn: "KDS",
    roles: ["kitchen", "admin"],
  },
  {
    to: "/floor",
    labelEn: "Floor",
    labelAr: "الصالة",
    shortEn: "Floor",
    roles: ["floor", "cashier", "admin"],
  },
];

export function getAllowedWorkspacesForRole(
  role: MemberRole,
): ReadonlyArray<StaffWorkspaceLink> {
  return STAFF_WORKSPACES.filter((ws) => ws.roles.includes(role));
}

export function getDefaultWorkspaceRoute(
  role: MemberRole,
): "/admin" | "/kds" | "/cashier" | "/floor" | "/menu" {
  return STAFF_ROLE_META[role].defaultRoute;
}
