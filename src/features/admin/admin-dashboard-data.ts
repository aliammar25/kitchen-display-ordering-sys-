/** Admin console data contract shared by the live and local bridges. */
import type { KitchenOrder } from "@/app/store/store-context";
import type {
  AuditLogEntry,
  DishMutationPayload,
  FloorTableDoc,
  StaffMemberSummary,
  StaffReservationDoc,
  TableSeatChanges,
  UpdateReservationStatusResult,
} from "@/data/api";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import type {
  KdsOrderStatus,
  MemberRole,
  ReservationStatus,
} from "@/domain/contracts";
import type { TablePerkSettingsInput } from "@/domain/table-perk";
import type { ForceCloseResult } from "@/features/staff/force-close-result";

export type AdminMutationResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly errorEn: string; readonly errorAr: string };

export interface AdminDashboardData {
  readonly isRemoteBackend: boolean;
  readonly isHydrating: boolean;
  readonly allDishes: ReadonlyArray<MenuDish>;
  readonly staffMembers: ReadonlyArray<StaffMemberSummary>;
  readonly orders: ReadonlyArray<KitchenOrder>;
  /** Ticket codes of unpaid counter holds with left-guest or sold-out dishes (settle in /cashier). */
  readonly cashierReviewOrderIds: ReadonlySet<string>;
  readonly summary: {
    readonly todayPaidCount: number;
    readonly todayRevenuePiasters: number;
    readonly pendingHoldCount: number;
    readonly activeKitchenCount: number;
  };
  readonly reservations: ReadonlyArray<StaffReservationDoc>;
  readonly occupiedTables: ReadonlyArray<FloorTableDoc>;
  readonly seatChanges?: TableSeatChanges;
  readonly auditLogs: ReadonlyArray<AuditLogEntry>;
  readonly createDish: (payload: DishMutationPayload) => Promise<AdminMutationResult>;
  readonly updateDish: (
    dishId: string,
    payload: DishMutationPayload,
    clearUploadedImage?: boolean,
  ) => Promise<AdminMutationResult>;
  readonly archiveDish: (dishId: string) => Promise<boolean>;
  readonly restoreDish: (dishId: string) => Promise<boolean>;
  readonly updateTablePerk: (
    settings: TablePerkSettingsInput,
  ) => Promise<AdminMutationResult>;
  readonly uploadDishImage: (blob: Blob) => Promise<string | null>;
  readonly setMemberRole: (
    targetMemberId: string,
    role: MemberRole,
    expectedRole?: MemberRole,
  ) => Promise<AdminMutationResult>;
  readonly inviteStaffMember: (input: {
    readonly email: string;
    readonly role: "kitchen" | "floor" | "cashier" | "admin";
    readonly name?: string;
    readonly expectedRole?: MemberRole;
  }) => Promise<AdminMutationResult>;
  readonly updateReservationStatus: (code: string, status: ReservationStatus, tableNumber?: string) => Promise<UpdateReservationStatusResult>;
  readonly deleteReservation: (code: string) => Promise<AdminMutationResult>;
  readonly forceCloseTableSession: (
    tableNumber: string,
    expectedSessionId?: string,
  ) => Promise<ForceCloseResult>;
  readonly confirmOrderPayment: (ticketCode: string, expectedDuePiasters: number) => Promise<AdminMutationResult>;
  readonly setOrderStatus: (
    ticketCode: string,
    nextStatus: KdsOrderStatus,
    reason?: string,
  ) => Promise<AdminMutationResult>;
  readonly deleteOrder: (ticketCode: string) => Promise<AdminMutationResult>;
  /** Retries a failed Stripe cancellation refund using the original idempotency keys. */
  readonly retryOrderRefund: (ticketCode: string) => Promise<AdminMutationResult>;
  /** Deletes a registered guest account from the admin panel. */
  readonly deleteMemberAccount: (
    memberId: string,
  ) => Promise<AdminMutationResult>;
  /** Signs a team member out of every device, leaving their role untouched. */
  readonly revokeMemberSessions: (
    memberId: string,
  ) => Promise<AdminMutationResult>;
}
