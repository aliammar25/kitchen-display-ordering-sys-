/** Live Convex subscription bridge feeding admin revenue, staff, orders, and audit data. */
import { useMutation } from "convex/react";
import { useCallback, useMemo, type ReactNode } from "react";
import {
  mapOrderDoc,
  useKraveStore,
  type KitchenOrder,
} from "@/app/store/store-context";
import { mapMenuItemToDish } from "@/app/store/menu-helpers";
import type { ForceCloseResult } from "@/features/staff/force-close-result";
import { convexAdminRefs } from "@/data/api/convex/staff-and-payment-refs";
import {
  useAdminBackend,
  useBackendMode,
  useTableSeatChanges,
  type DishMutationPayload,
  type FloorTableDoc,
  type UpdateReservationStatusResult,
} from "@/data/api";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import type {
  KdsOrderStatus,
  MemberRole,
  ReservationStatus,
} from "@/domain/contracts";
import type { TablePerkSettingsInput } from "@/domain/table-perk";
import { toLocalizedMutationError } from "@/features/admin/admin-bridge-helpers";
import type {
  AdminDashboardData,
  AdminMutationResult,
} from "@/features/admin/admin-dashboard-data";
import { LocalAdminBridge } from "@/features/admin/LocalAdminBridge";

export type {
  AdminDashboardData,
  AdminMutationResult,
} from "@/features/admin/admin-dashboard-data";

const EMPTY_SET = new Set<string>();

function ConvexAdminBridge({
  children,
}: {
  readonly children: (data: AdminDashboardData) => ReactNode;
}) {
  const { authSessionToken, account, menuDishes } = useKraveStore();
  const isAuthorized = Boolean(authSessionToken) && account?.role === "admin";
  const {
    remoteDishes,
    remoteMembers,
    remoteOrders,
    remoteReservations,
    remoteAuditLogs,
    remoteTables,
    createDish: mCreateDish,
    updateDish: mUpdateDish,
    archiveDish: mArchiveDish,
    restoreDish: mRestoreDish,
    updateTablePerk: mUpdateTablePerk,
    uploadDishImage: uploadRemoteDishImage,
    setMemberRole: mSetRole,
    inviteStaffMember: mInviteStaff,
    updateReservationStatus: mUpdateRes,
    adminDeleteReservation: mDeleteRes,
    forceCloseTableSession: mForceCloseTable,
    confirmCashierPayment: mConfirmPay,
    adminSetOrderStatus: mSetOrderStatus,
    adminDeleteOrder: mDeleteOrder,
    deleteMemberAccount: mDeleteMember,
    revokeMemberSessions: mRevokeSessions,
  } = useAdminBackend(isAuthorized && authSessionToken ? authSessionToken : null);
  const mRetryOrderRefund = useMutation(convexAdminRefs.retryOrderRefund);
  const seatChanges = useTableSeatChanges(isAuthorized && authSessionToken ? authSessionToken : null);

  const occupiedTables = useMemo<ReadonlyArray<FloorTableDoc>>(
    () => (remoteTables ?? []).filter((t) => t.occupied),
    [remoteTables],
  );

  const allDishes = useMemo<ReadonlyArray<MenuDish>>(() => {
    if (remoteDishes && remoteDishes.length > 0) {
      return remoteDishes.map(mapMenuItemToDish);
    }
    return menuDishes;
  }, [menuDishes, remoteDishes]);

  const orders = useMemo<ReadonlyArray<KitchenOrder>>(
    () => (remoteOrders?.orders ?? []).map((doc) => mapOrderDoc(doc, EMPTY_SET)),
    [remoteOrders],
  );
  const cashierReviewOrderIds = useMemo<ReadonlySet<string>>(
    () => new Set(remoteOrders?.cashierReviewTicketCodes ?? []),
    [remoteOrders],
  );

  const createDish = useCallback(
    async (payload: DishMutationPayload): Promise<AdminMutationResult> => {
      if (!authSessionToken) {
        return { ok: false, errorEn: "Session expired.", errorAr: "انتهت الجلسة." };
      }
      try {
        const res = await mCreateDish({ sessionToken: authSessionToken, ...payload });
        return res.ok ? { ok: true } : res;
      } catch (error) {
        return toLocalizedMutationError(
          error,
          "Could not create dish. Please try again.",
          "تعذر إضافة الطبق حاليا. جرب تاني.",
        );
      }
    },
    [authSessionToken, mCreateDish],
  );

  const updateDish = useCallback(
    async (
      dishId: string,
      payload: DishMutationPayload,
      clearUploadedImage?: boolean,
    ): Promise<AdminMutationResult> => {
      if (!authSessionToken) {
        return { ok: false, errorEn: "Session expired.", errorAr: "انتهت الجلسة." };
      }
      try {
        const res = await mUpdateDish({
          sessionToken: authSessionToken,
          dishId,
          clearUploadedImage,
          ...payload,
        });
        return res.ok ? { ok: true } : res;
      } catch (error) {
        return toLocalizedMutationError(
          error,
          "Could not update dish. Please try again.",
          "تعذر تحديث الطبق حاليا. جرب تاني.",
        );
      }
    },
    [authSessionToken, mUpdateDish],
  );

  const updateTablePerk = useCallback(
    async (settings: TablePerkSettingsInput): Promise<AdminMutationResult> => {
      if (!authSessionToken) {
        return {
          ok: false,
          errorEn: "Sign in again to change the table perk.",
          errorAr: "سجل دخول تاني عشان تعدل هدية الترابيزة.",
        };
      }
      try {
        return await mUpdateTablePerk({
          sessionToken: authSessionToken,
          enabled: settings.enabled,
          dishId: settings.dishId,
          thresholdPiasters: Math.round(settings.thresholdPiasters),
          maxPerTable: settings.maxPerTable ?? 1,
        });
      } catch (error) {
        return toLocalizedMutationError(
          error,
          "Could not save the table perk. Please try again.",
          "تعذر حفظ هدية الترابيزة. جرب تاني.",
        );
      }
    },
    [authSessionToken, mUpdateTablePerk],
  );

  const archiveDish = useCallback(
    async (dishId: string): Promise<boolean> => {
      if (!authSessionToken) { return false; }
      try {
        const res = await mArchiveDish({ sessionToken: authSessionToken, dishId });
        return res.ok;
      } catch {
        return false;
      }
    },
    [authSessionToken, mArchiveDish],
  );

  const restoreDish = useCallback(
    async (dishId: string): Promise<boolean> => {
      if (!authSessionToken) { return false; }
      try {
        const res = await mRestoreDish({ sessionToken: authSessionToken, dishId });
        return res.ok;
      } catch {
        return false;
      }
    },
    [authSessionToken, mRestoreDish],
  );

  const uploadDishImage = useCallback(
    async (blob: Blob): Promise<string | null> => {
      if (!authSessionToken) { return null; }
      return uploadRemoteDishImage(authSessionToken, blob);
    },
    [authSessionToken, uploadRemoteDishImage],
  );

  const setMemberRole = useCallback(
    async (
      targetMemberId: string,
      role: MemberRole,
      expectedRole?: MemberRole,
    ): Promise<AdminMutationResult> => {
      if (!authSessionToken) {
        return { ok: false, errorEn: "Session expired.", errorAr: "انتهت الجلسة." };
      }
      try {
        return await mSetRole({
          sessionToken: authSessionToken,
          targetMemberId,
          role,
          expectedRole,
        });
      } catch (error) {
        return toLocalizedMutationError(
          error,
          "Could not update member role.",
          "تعذر تحديث صلاحية الموظف حاليا.",
        );
      }
    },
    [authSessionToken, mSetRole],
  );

  const inviteStaffMember = useCallback(
    async (input: {
      readonly email: string;
      readonly role: "kitchen" | "floor" | "cashier" | "admin";
      readonly name?: string;
      readonly expectedRole?: MemberRole;
    }): Promise<AdminMutationResult> => {
      if (!authSessionToken) {
        return { ok: false, errorEn: "Session expired.", errorAr: "انتهت الجلسة." };
      }
      try {
        const res = await mInviteStaff({ sessionToken: authSessionToken, ...input });
        return res.ok ? { ok: true } : res;
      } catch (error) {
        return toLocalizedMutationError(
          error,
          "Could not assign staff role.",
          "تعذر تعيين صلاحية الموظف حاليا.",
        );
      }
    },
    [authSessionToken, mInviteStaff],
  );

  const revokeMemberSessions = useCallback(
    async (memberId: string): Promise<AdminMutationResult> => {
      if (!authSessionToken) {
        return { ok: false, errorEn: "Session expired.", errorAr: "انتهت الجلسة." };
      }
      try {
        const res = await mRevokeSessions({
          sessionToken: authSessionToken,
          targetMemberId: memberId,
        });
        return res.ok ? { ok: true } : res;
      } catch (error) {
        return toLocalizedMutationError(
          error,
          "Could not sign the team member out.",
          "تعذر تسجيل خروج الموظف من الأجهزة.",
        );
      }
    },
    [authSessionToken, mRevokeSessions],
  );

  const updateReservationStatus = useCallback(
    async (
      code: string,
      status: ReservationStatus,
      tableNumber?: string,
    ): Promise<UpdateReservationStatusResult> => {
      if (!authSessionToken) {
        return { ok: false, errorEn: "Session expired.", errorAr: "انتهت الجلسة." };
      }
      try {
        return await mUpdateRes({ sessionToken: authSessionToken, code, status, tableNumber });
      } catch {
        return { ok: false, errorEn: "Could not update reservation status.", errorAr: "تعذر تحديث حالة الحجز." };
      }
    },
    [authSessionToken, mUpdateRes],
  );

  const deleteReservation = useCallback(
    async (code: string): Promise<AdminMutationResult> => {
      if (!authSessionToken) {
        return { ok: false, errorEn: "Session expired.", errorAr: "انتهت الجلسة." };
      }
      try {
        return await mDeleteRes({ sessionToken: authSessionToken, code });
      } catch (error) {
        return toLocalizedMutationError(
          error,
          "Could not delete reservation.",
          "تعذر حذف الحجز حاليا.",
        );
      }
    },
    [authSessionToken, mDeleteRes],
  );

  const confirmOrderPayment = useCallback(
    async (ticketCode: string, expectedDuePiasters: number): Promise<AdminMutationResult> => {
      if (!authSessionToken) {
        return { ok: false, errorEn: "Session expired.", errorAr: "انتهت الجلسة." };
      }
      try {
        const res = await mConfirmPay({
          sessionToken: authSessionToken,
          ticketCode,
          expectedDuePiasters,
        });
        if (res.ok) {
          return { ok: true };
        }
        return {
          ok: false,
          errorEn: res.errorEn ?? "Could not confirm payment.",
          errorAr: res.errorAr ?? "تعذر تأكيد الدفع.",
        };
      } catch (error) {
        return toLocalizedMutationError(
          error,
          "Could not confirm payment.",
          "تعذر تأكيد الدفع.",
        );
      }
    },
    [authSessionToken, mConfirmPay],
  );

  const setOrderStatus = useCallback(
    async (
      ticketCode: string,
      nextStatus: KdsOrderStatus,
      reason?: string,
    ): Promise<AdminMutationResult> => {
      if (!authSessionToken) {
        return { ok: false, errorEn: "Session expired.", errorAr: "انتهت الجلسة." };
      }
      try {
        return await mSetOrderStatus({
          sessionToken: authSessionToken,
          ticketCode,
          nextStatus,
          reason,
        });
      } catch (error) {
        return toLocalizedMutationError(
          error,
          "Could not update order status.",
          "تعذر تحديث حالة الطلب.",
        );
      }
    },
    [authSessionToken, mSetOrderStatus],
  );

  const deleteOrder = useCallback(
    async (ticketCode: string): Promise<AdminMutationResult> => {
      if (!authSessionToken) {
        return { ok: false, errorEn: "Session expired.", errorAr: "انتهت الجلسة." };
      }
      try {
        return await mDeleteOrder({ sessionToken: authSessionToken, ticketCode });
      } catch (error) {
        return toLocalizedMutationError(error, "Could not delete order.", "تعذر حذف الطلب.");
      }
    },
    [authSessionToken, mDeleteOrder],
  );

  const retryOrderRefund = useCallback(
    async (ticketCode: string): Promise<AdminMutationResult> => {
      if (!authSessionToken) {
        return { ok: false, errorEn: "Session expired.", errorAr: "انتهت الجلسة." };
      }
      try {
        return await mRetryOrderRefund({ sessionToken: authSessionToken, ticketCode });
      } catch (error) {
        return toLocalizedMutationError(
          error,
          "Could not retry the refund right now.",
          "مقدرناش نعيد محاولة الاسترجاع دلوقتي.",
        );
      }
    },
    [authSessionToken, mRetryOrderRefund],
  );

  const deleteMemberAccount = useCallback(
    async (memberId: string): Promise<AdminMutationResult> => {
      if (!authSessionToken) {
        return { ok: false, errorEn: "Session expired.", errorAr: "انتهت الجلسة." };
      }
      try {
        return await mDeleteMember({
          sessionToken: authSessionToken,
          targetMemberId: memberId,
        });
      } catch (error) {
        return toLocalizedMutationError(
          error,
          "Could not delete the account.",
          "تعذر حذف الحساب.",
        );
      }
    },
    [authSessionToken, mDeleteMember],
  );

  const forceCloseTableSession = useCallback(
    async (tableNumber: string, expectedSessionId?: string): Promise<ForceCloseResult> => {
      if (!authSessionToken) { return { ok: false }; }
      try {
        const res = await mForceCloseTable({ sessionToken: authSessionToken, tableNumber, expectedSessionId });
        return res.ok
          ? { ok: true }
          : { ok: false, sessionChanged: res.reason === "session_changed" };
      } catch {
        return { ok: false };
      }
    },
    [authSessionToken, mForceCloseTable],
  );

  return children({
    isRemoteBackend: true,
    isHydrating:
      isAuthorized &&
      (remoteDishes === undefined ||
        remoteMembers === undefined ||
        remoteOrders === undefined),
    allDishes,
    staffMembers: remoteMembers ?? [],
    orders,
    cashierReviewOrderIds,
    summary: remoteOrders?.summary ?? {
      todayPaidCount: 0,
      todayRevenuePiasters: 0,
      pendingHoldCount: 0,
      activeKitchenCount: 0,
    },
    reservations: remoteReservations ?? [],
    occupiedTables,
    seatChanges,
    auditLogs: remoteAuditLogs ?? [],
    createDish,
    updateDish,
    archiveDish,
    restoreDish,
    updateTablePerk,
    uploadDishImage,
    setMemberRole,
    inviteStaffMember,
    revokeMemberSessions,
    updateReservationStatus,
    deleteReservation,
    forceCloseTableSession,
    confirmOrderPayment,
    setOrderStatus,
    deleteOrder,
    retryOrderRefund,
    deleteMemberAccount,
  });
}

export function AdminDataBridge({
  children,
}: {
  readonly children: (data: AdminDashboardData) => ReactNode;
}) {
  const { isRemoteActive } = useBackendMode();
  return isRemoteActive ? (
    <ConvexAdminBridge>{children}</ConvexAdminBridge>
  ) : (
    <LocalAdminBridge>{children}</LocalAdminBridge>
  );
}
