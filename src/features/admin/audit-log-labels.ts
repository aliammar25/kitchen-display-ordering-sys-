/** Human-readable bilingual labels and tones for every FlameLink audit log action. */

export type AuditBadgeTone = "neutral" | "positive" | "warning" | "danger";

export interface AuditActionDisplay {
  readonly labelEn: string;
  readonly labelAr: string;
  readonly tone: AuditBadgeTone;
}

const EXACT_ACTION_MAP = {
  "stock.86": {
    labelEn: "Sold Out",
    labelAr: "نفدت الكمية",
    tone: "warning",
  },
  "stock.sold_out": {
    labelEn: "Sold Out",
    labelAr: "نفدت الكمية",
    tone: "warning",
  },
  "stock.restore": {
    labelEn: "Back in Stock",
    labelAr: "إعادة الإتاحة",
    tone: "positive",
  },
  "stock.bulk_86": {
    labelEn: "Category Sold Out",
    labelAr: "نفد قسم من المنيو",
    tone: "warning",
  },
  "stock.bulk_sold_out": {
    labelEn: "Category Sold Out",
    labelAr: "نفد قسم من المنيو",
    tone: "warning",
  },
  "stock.bulk_restore": {
    labelEn: "Category Restored",
    labelAr: "رجع القسم للمنيو",
    tone: "positive",
  },

  "menu.seed_default": {
    labelEn: "Menu Initialized",
    labelAr: "تهيئة المنيو",
    tone: "neutral",
  },
  "menu.create": {
    labelEn: "Dish Added",
    labelAr: "إضافة طبق",
    tone: "positive",
  },
  "menu.update": {
    labelEn: "Dish Updated",
    labelAr: "تعديل طبق",
    tone: "neutral",
  },
  "menu.archive": {
    labelEn: "Dish Archived",
    labelAr: "أرشفة طبق",
    tone: "warning",
  },
  "menu.restore": {
    labelEn: "Dish Restored",
    labelAr: "استعادة طبق",
    tone: "positive",
  },
  "menu.table_perk": {
    labelEn: "Table Perk Changed",
    labelAr: "تعديل هدية الترابيزة",
    tone: "neutral",
  },

  "cashier.confirm_payment": {
    labelEn: "Cash Paid",
    labelAr: "تأكيد دفع كاش",
    tone: "positive",
  },
  "cashier.confirm_self_order": {
    labelEn: "Self-Order Paid",
    labelAr: "تأكيد طلب ذاتي مدفوع",
    tone: "warning",
  },
  "order.cancel_hold": {
    labelEn: "Hold Cancelled",
    labelAr: "إلغاء طلب معلق",
    tone: "warning",
  },
  "order.admin_cancel_hold": {
    labelEn: "Hold Cancelled",
    labelAr: "إلغاء طلب معلق",
    tone: "warning",
  },
  "order.admin_void_paid": {
    labelEn: "Paid Order Voided",
    labelAr: "إلغاء واسترداد طلب",
    tone: "danger",
  },
  "order.kds_status_changed": {
    labelEn: "Kitchen Status Changed",
    labelAr: "تغيير حالة الطلب في المطبخ",
    tone: "neutral",
  },
  "order.admin_status_override": {
    labelEn: "Order Stage Updated",
    labelAr: "تعديل حالة الطلب",
    tone: "neutral",
  },
  "order.admin_delete": {
    labelEn: "Order Deleted",
    labelAr: "حذف طلب",
    tone: "danger",
  },
  "order.admin_retry_refund": {
    labelEn: "Refund Retried",
    labelAr: "إعادة محاولة الاسترجاع",
    tone: "warning",
  },
  "order.auto_served_service_close": {
    labelEn: "Auto-Served (Close)",
    labelAr: "إغلاق تلقائي للشيفت",
    tone: "neutral",
  },
  "order.auto_served_on_table_close": {
    labelEn: "Auto-Served (Table Closed)",
    labelAr: "إغلاق مع الترابيزة",
    tone: "neutral",
  },
  "order.auto_served_timeout": {
    labelEn: "Auto-Served (Timeout)",
    labelAr: "تقديم تلقائي",
    tone: "neutral",
  },
  "order.auto_cancel_service_close": {
    labelEn: "Auto-Cancelled (Close)",
    labelAr: "إلغاء تلقائي للإغلاق",
    tone: "warning",
  },
  "order.auto_cancel_table_closed": {
    labelEn: "Auto-Cancelled (Table Closed)",
    labelAr: "إلغاء تلقائي للطلب مع الترابيزة",
    tone: "warning",
  },
  "order.auto_cancel_kitchen_timeout": {
    labelEn: "Auto-Cancelled (Timeout)",
    labelAr: "إلغاء لتجاوز الوقت",
    tone: "warning",
  },
  "order.split_dishes_removed": {
    labelEn: "Dishes Taken Out of Split",
    labelAr: "شيل أطباق من التقسيم",
    tone: "neutral",
  },
  "order.auto_cancel_unpaid_timeout": {
    labelEn: "Unpaid Hold Expired",
    labelAr: "انتهاء مهلة الدفع",
    tone: "warning",
  },

  "payment.double_collection_alert": {
    labelEn: "Double-Charge Alert",
    labelAr: "تنبيه دفع مكرر",
    tone: "danger",
  },
  "payment.cancelled_order_capture_alert": {
    labelEn: "Cancelled Capture Alert",
    labelAr: "تنبيه تحصيل لطلب ملغي",
    tone: "danger",
  },
  "payment.share_changed_refund": {
    labelEn: "Split Payment Refunded",
    labelAr: "استرجاع دفع بعد تعديل التقسيم",
    tone: "warning",
  },
  "payment.split_refund": {
    labelEn: "Split Share Refunded",
    labelAr: "استرجاع جزء من حصة",
    tone: "neutral",
  },
  "payment.split_refund_failed": {
    labelEn: "Split Refund Failed",
    labelAr: "فشل استرجاع جزء من حصة",
    tone: "danger",
  },
  "payment.captured_unfulfilled_alert": {
    labelEn: "Unfulfilled Payment Alert",
    labelAr: "تنبيه دفع غير مكتمل",
    tone: "danger",
  },

  "reservation.staff_create": {
    labelEn: "Phone Booking Created",
    labelAr: "حجز تليفوني جديد",
    tone: "positive",
  },
  "reservation.status": {
    labelEn: "Reservation Updated",
    labelAr: "تحديث حجز",
    tone: "neutral",
  },
  "reservation.late_seat": {
    labelEn: "Late Arrival Seated",
    labelAr: "تسكين وصول متأخر",
    tone: "warning",
  },
  "reservation.late_cancel": {
    labelEn: "Cancelled After Grace",
    labelAr: "إلغاء بعد المهلة",
    tone: "warning",
  },
  "reservation.admin_delete": {
    labelEn: "Reservation Deleted",
    labelAr: "حذف حجز",
    tone: "danger",
  },
  "table.force_close": {
    labelEn: "Table Force-Closed",
    labelAr: "إغلاق ترابيزة قسري",
    tone: "warning",
  },
  "table.move": {
    labelEn: "Party Moved",
    labelAr: "نقل ترابيزة",
    tone: "neutral",
  },
  "table.hold": {
    labelEn: "Table Kept Longer",
    labelAr: "تمديد وقت ترابيزة",
    tone: "neutral",
  },
  "table.merge_seats": {
    labelEn: "Guest Re-seated",
    labelAr: "رجوع ضيف لكرسيه",
    tone: "neutral",
  },
  "table.mark_ready": {
    labelEn: "Table Marked Ready",
    labelAr: "تجهيز ترابيزة",
    tone: "positive",
  },
  "table.add_seat": {
    labelEn: "Seat Added",
    labelAr: "إضافة كرسي",
    tone: "neutral",
  },
  "table.remove_seat": {
    labelEn: "Seat Removed",
    labelAr: "إزالة كرسي",
    tone: "neutral",
  },
  "table.remove_empty_seat": {
    labelEn: "Empty Seat Cleared",
    labelAr: "إخلاء كرسي فارغ",
    tone: "neutral",
  },

  "staff.invite": {
    labelEn: "Staff Invited",
    labelAr: "دعوة طاقم",
    tone: "positive",
  },
  "staff.invite_refreshed": {
    labelEn: "Invite Refreshed",
    labelAr: "تجديد دعوة",
    tone: "neutral",
  },
  "staff.invite_revoked": {
    labelEn: "Invite Revoked",
    labelAr: "إلغاء دعوة",
    tone: "warning",
  },
  "staff.account_deleted": {
    labelEn: "Guest Account Deleted",
    labelAr: "حذف حساب ضيف",
    tone: "danger",
  },
  "staff.sessions_revoked": {
    labelEn: "Signed Out of All Devices",
    labelAr: "خروج من كل الأجهزة",
    tone: "warning",
  },
  "staff.role_change": {
    labelEn: "Role Changed",
    labelAr: "تغيير صلاحية",
    tone: "warning",
  },
  "staff.assign": {
    labelEn: "Role Assigned",
    labelAr: "تعيين صلاحية",
    tone: "positive",
  },
  staff_login_denied: {
    labelEn: "Staff Sign-In Blocked",
    labelAr: "محاولة دخول مرفوضة",
    tone: "danger",
  },
} satisfies Record<string, AuditActionDisplay>;

const EXACT_ACTION_LOOKUP = new Map<string, AuditActionDisplay>(
  Object.entries(EXACT_ACTION_MAP),
);

function findExactAction(action: string): AuditActionDisplay | undefined {
  return EXACT_ACTION_LOOKUP.get(action);
}

export function formatAuditAction(action: string): AuditActionDisplay {
  const exact = findExactAction(action);
  if (exact) {
    return exact;
  }
  if (action.startsWith("order.auto_cancel_")) {
    return {
      labelEn: "Order Auto-Cancelled",
      labelAr: "إلغاء تلقائي للطلب",
      tone: "warning",
    };
  }
  const readable = action
    .replaceAll(".", " · ")
    .replaceAll("_", " ")
    .replaceAll(/\b\w/g, (ch) => ch.toUpperCase());
  return {
    labelEn: readable,
    labelAr: "عملية غير مصنفة",
    tone: "neutral",
  };
}

export function normalizeAuditSummary(summary: string, isAr = false): string {
  const trimmed = summary.trim();
  const legacyMatch = /^86'd\s+(.+)$/i.exec(trimmed);
  if (legacyMatch?.[1]) {
    return isAr
      ? `تم إيقاف ${legacyMatch[1]} مؤقتاً`
      : `Marked ${legacyMatch[1]} sold out`;
  }
  if (!isAr) {
    return trimmed;
  }
  const soldOutMatch = /^Marked\s+(.+?)\s+sold out$/i.exec(trimmed);
  if (soldOutMatch?.[1]) {
    return `تم إيقاف ${soldOutMatch[1]} مؤقتاً`;
  }
  const restoredMatch = /^Restored\s+(.+)$/i.exec(trimmed);
  if (restoredMatch?.[1]) {
    return `تم إرجاع ${restoredMatch[1]} للمنيو`;
  }
  return "تفاصيل العملية في السجل";
}
