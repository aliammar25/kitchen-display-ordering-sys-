/** Offline/local fallback bridge supplying admin console data without Convex. */
import { useMemo, type ReactNode } from "react";
import { useKraveStore } from "@/app/store/store-context";
import type {
  FloorTableDoc,
  StaffMemberSummary,
  StaffReservationDoc,
} from "@/data/api";
import type { AdminDashboardData } from "@/features/admin/AdminDataBridge";
import { validateTablePerkSettings } from "@/domain/table-perk";
import { deriveStaffPassCode } from "@/features/staff/staff-pass-code";
import {
  buildLocalDishFromPayload,
  mapLocalOccupiedTables,
  normalizeDishSlug,
} from "@/features/admin/admin-bridge-helpers";

export function LocalAdminBridge({
  children,
}: {
  readonly children: (data: AdminDashboardData) => ReactNode;
}) {
  const {
    account,
    orders,
    reservations,
    floorTables,
    leaveTable,
    localAdminMenu,
    menuDishes,
  } = useKraveStore();

  const occupiedTables = useMemo<ReadonlyArray<FloorTableDoc>>(
    () => mapLocalOccupiedTables(floorTables),
    [floorTables],
  );

  const allDishes = localAdminMenu?.allDishes ?? menuDishes;
  const cashierReviewOrderIds = useMemo<ReadonlySet<string>>(() => {
    const soldOutIds = new Set(
      allDishes.filter((d) => d.soldOut || d.isArchived).map((d) => d.id),
    );
    const flagged = new Set<string>();
    for (const order of orders) {
      if (
        order.status === "new" &&
        order.paymentStatus === "unpaid" &&
        order.payByMs !== undefined &&
        (order.splitShares?.length ?? 0) === 0 &&
        order.items.some((item) => !item.complimentary && soldOutIds.has(item.dishId))
      ) {
        flagged.add(order.id);
      }
    }
    return flagged;
  }, [allDishes, orders]);
  const summary = useMemo(() => {
    let todayPaidCount = 0;
    let todayRevenuePiasters = 0;
    let pendingHoldCount = 0;
    let activeKitchenCount = 0;
    for (const order of orders) {
      if (order.status === "cancelled") {
        continue;
      }
      if (order.paymentStatus === "unpaid") {
        pendingHoldCount += 1;
      } else {
        todayPaidCount += 1;
        todayRevenuePiasters += order.totalPiasters;
        if (order.status !== "served") {
          activeKitchenCount += 1;
        }
      }
    }
    return {
      todayPaidCount,
      todayRevenuePiasters,
      pendingHoldCount,
      activeKitchenCount,
    };
  }, [orders]);

  const mappedReservations = useMemo<ReadonlyArray<StaffReservationDoc>>(
    () =>
      reservations.map((r) => ({
        _id: r.id,
        code: r.id,
        name: r.name,
        phone: r.phone,
        email: r.email,
        date: r.date,
        time: r.time,
        guests: r.guests,
        status: r.status ?? "confirmed",
        assignedTableNumbers: r.assignedTableNumbers,
        assignedZone: r.assignedZone,
        seatingZone: r.seatingZone,
        occasion: r.occasion,
        specialRequest: r.specialRequest,
        startMs: r.startMs,
        endMs: r.endMs,
        graceExpiresAtMs: r.graceExpiresAtMs,
        seatingDurationMinutes: r.seatingDurationMinutes,
        createdAtMs: r.createdAtMs,
      })),
    [reservations],
  );

  const staffMembers = useMemo<ReadonlyArray<StaffMemberSummary>>(
    () =>
      account
        ? [
            {
              id: account.id,
              email: account.email,
              name: account.name,
              role: account.role,
              isOwner: account.role === "admin",
              passCode: deriveStaffPassCode(account.id, account.role, account.role === "admin"),
              disabled: false,
              avatarId: account.avatarId,
              avatarStyle: account.avatarStyle ?? "face",
              joinedAtMs: Date.parse(account.joinedAtIso) || 0,
            },
          ]
        : [],
    [account],
  );

  return children({
    isRemoteBackend: false,
    isHydrating: false,
    allDishes,
    staffMembers,
    orders,
    cashierReviewOrderIds,
    summary,
    reservations: mappedReservations,
    occupiedTables,
    auditLogs: [],
    createDish: async (payload) => {
      const slug = normalizeDishSlug(payload.slug || payload.nameEn);
      if (slug.length < 2) {
        return {
          ok: false,
          errorEn: "Enter a valid English dish name or URL slug.",
          errorAr: "اكتب اسم إنجليزي صحيح أو رابط مناسب للطبق.",
        };
      }
      if (allDishes.some((d) => d.slug === slug || d.id === slug)) {
        return {
          ok: false,
          errorEn: `A dish with slug "${slug}" already exists.`,
          errorAr: `يوجد طبق بالفعل بنفس الرابط "${slug}".`,
        };
      }
      localAdminMenu?.upsertDish(buildLocalDishFromPayload(slug, slug, payload));
      return { ok: true };
    },
    updateDish: async (dishId, payload) => {
      const existing = allDishes.find((d) => d.id === dishId);
      const slug = normalizeDishSlug(payload.slug || existing?.slug || dishId);
      if (slug.length < 2) {
        return {
          ok: false,
          errorEn: "Enter a valid URL slug.",
          errorAr: "اكتب رابط صحيح للطبق.",
        };
      }
      if (allDishes.some((d) => d.id !== dishId && d.slug === slug)) {
        return {
          ok: false,
          errorEn: `Slug "${slug}" is already in use by another dish.`,
          errorAr: `الرابط "${slug}" مستخدم في طبق تاني.`,
        };
      }
      localAdminMenu?.upsertDish(
        buildLocalDishFromPayload(dishId, slug, payload, existing),
      );
      return { ok: true };
    },
    archiveDish: async (dishId) => {
      localAdminMenu?.setArchived(dishId, true);
      return true;
    },
    restoreDish: async (dishId) => {
      localAdminMenu?.setArchived(dishId, false);
      return true;
    },
    updateTablePerk: async (settings) => {
      const check = validateTablePerkSettings(settings, allDishes);
      if (!check.ok) {
        return check;
      }
      localAdminMenu?.setTablePerk({
        ...settings,
        thresholdPiasters: Math.round(settings.thresholdPiasters),
      });
      return { ok: true };
    },
    uploadDishImage: async () => null,
    setMemberRole: async () => ({
      ok: false,
      errorEn: "Staff roles require a live backend connection.",
      errorAr: "إدارة صلاحيات الطاقم تتطلب الاتصال بالسيرفر.",
    }),
    inviteStaffMember: async () => ({
      ok: false,
      errorEn: "Inviting staff requires a live backend connection.",
      errorAr: "دعوة الموظفين تتطلب الاتصال بالسيرفر.",
    }),
    revokeMemberSessions: async () => ({
      ok: false,
      errorEn: "Signing staff out of devices requires a live backend connection.",
      errorAr: "تسجيل خروج الموظفين من الأجهزة يتطلب الاتصال بالسيرفر.",
    }),
    updateReservationStatus: async (code, status, tableNumber) => {
      localAdminMenu?.updateReservationStatus(code, status, tableNumber);
      return { ok: true };
    },
    deleteReservation: async () => ({
      ok: false,
      errorEn: "Deleting reservations requires a live backend connection.",
      errorAr: "حذف الحجوزات يتطلب الاتصال بالسيرفر.",
    }),
    forceCloseTableSession: async () => {
      await leaveTable();
      return { ok: true };
    },
    confirmOrderPayment: async () => ({
      ok: false,
      errorEn: "Confirming order payment requires a live backend connection.",
      errorAr: "تأكيد الدفع يتطلب الاتصال بالسيرفر.",
    }),
    setOrderStatus: async () => ({
      ok: false,
      errorEn: "Updating order status requires a live backend connection.",
      errorAr: "تحديث حالة الطلب يتطلب الاتصال بالسيرفر.",
    }),
    deleteMemberAccount: async () => ({
      ok: false,
      errorEn: "Deleting guest accounts requires a live backend connection.",
      errorAr: "حذف حسابات الضيوف يتطلب الاتصال بالسيرفر.",
    }),
    deleteOrder: async () => ({
      ok: false,
      errorEn: "Deleting orders requires a live backend connection.",
      errorAr: "حذف الطلبات يتطلب الاتصال بالسيرفر.",
    }),
    retryOrderRefund: async () => ({
      ok: false,
      errorEn: "Retrying a card refund requires a live backend connection.",
      errorAr: "إعادة محاولة الاسترجاع على الكارت تتطلب الاتصال بالسيرفر.",
    }),
  });
}
