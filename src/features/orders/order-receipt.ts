/** Cairo timestamp formatter, payment channel labels, and standalone HTML receipt downloader. */
import type { KitchenOrder, PaymentChannel } from "@/domain/contracts";
import { RESTAURANT_BRAND } from "@/config/brand";
import { ONLINE_PAYMENT_CHANNELS } from "@/domain/formatters";
import { formatEgp, formatOrderLinePrice } from "@/domain/money";
import { escapeHtml } from "@/lib/html";

export function formatCairoTimestamp(ms: number, isAr: boolean): string {
  try {
    return new Intl.DateTimeFormat(isAr ? "ar-EG-u-nu-latn" : "en-US", {
      timeZone: "Africa/Cairo",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function getChannelLabel(
  channel: PaymentChannel | undefined,
  isAr: boolean,
): string {
  if (channel === "cashier") {
    return isAr ? "الكاشير" : "Cashier";
  }
  if (channel === "card") {
    return isAr ? "دفع أونلاين (Stripe)" : "Stripe Online";
  }
  const match = ONLINE_PAYMENT_CHANNELS.find((entry) => entry.id === channel);
  if (!match) {
    return isAr ? "دفع أونلاين" : "Online";
  }
  return isAr ? match.labelAr : match.labelEn;
}

export function buildOrderReceiptHtml(
  order: KitchenOrder,
  locale: "en" | "ar",
): string {
  const isAr = locale === "ar";
  const safeOrderId = escapeHtml(order.id);
  const safeTableNumber = escapeHtml(order.tableNumber);
  const safeGuestName = escapeHtml(order.guestName);
  const itemRows = order.items
    .map((it) => {
      const modifiers = isAr ? it.modifiersSummaryAr : it.modifiersSummaryEn;
      return `<div class="row"><div><div><strong>${it.quantity}×</strong> ${escapeHtml(isAr ? it.nameAr : it.nameEn)}</div>${modifiers ? `<div class="sub">${escapeHtml(modifiers)}</div>` : ""}</div><span>${escapeHtml(formatOrderLinePrice(it, locale))}</span></div>`;
    })
    .join("");

  return `<!doctype html><html lang="${locale}" dir="${isAr ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Krave #${safeOrderId}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:400px;margin:24px auto;padding:20px;color:#181715;background:#faf9f6}h1{font-size:18px;margin:0 0 6px}hr{border:none;border-top:1px dashed #d6d3ce;margin:14px 0}.row{display:flex;justify-content:space-between;gap:12px;margin:8px 0;font-size:13px}.sub{font-size:11px;color:#6b6761;margin-top:2px}.tot{font-weight:700;font-size:16px}</style></head><body><h1>${escapeHtml(RESTAURANT_BRAND.nameEn)} · #${safeOrderId}</h1><div class="row"><span>${isAr ? "ترابيزة" : "Table"} ${safeTableNumber}</span><span>${safeGuestName}</span></div><hr>${itemRows}<hr><div class="row tot"><span>${isAr ? "الإجمالي" : "Total"}</span><span>${escapeHtml(formatEgp(order.totalPiasters, locale))}</span></div><p style="font-size:11px;color:#6b6761;margin-top:14px">${isAr ? "الأسعار شاملة 14% ضريبة القيمة المضافة" : "Prices include 14% VAT"}</p></body></html>`;
}

export function downloadOrderReceiptHtml(
  order: KitchenOrder,
  locale: "en" | "ar",
): void {
  const htmlDoc = buildOrderReceiptHtml(order, locale);
  const blob = new Blob([htmlDoc], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `krave-receipt-${order.id}.html`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
