/** On-demand Stripe hosted invoice and PDF receipt generation for paid orders. */
import type Stripe from "stripe";
import { internal } from "../../_generated/api";
import type { Doc } from "../../_generated/dataModel";
import type { ActionCtx } from "../../_generated/server";
import { getVenueConfig } from "../core/venueConfig";

export interface StripeInvoiceResult {
  readonly ok: boolean;
  readonly invoiceId?: string;
  readonly hostedInvoiceUrl?: string;
  readonly invoicePdfUrl?: string;
  readonly errorEn?: string;
  readonly errorAr?: string;
}

export async function issuePaidStripeInvoice(
  ctx: ActionCtx,
  stripe: Stripe,
  order: Doc<"orders">,
  customerEmail?: string,
): Promise<StripeInvoiceResult> {
  if (order.stripeInvoiceId && order.stripeInvoiceUrl) {
    return {
      ok: true,
      invoiceId: order.stripeInvoiceId,
      hostedInvoiceUrl: order.stripeInvoiceUrl,
      invoicePdfUrl: order.stripeInvoicePdfUrl,
    };
  }

  try {
    const venue = getVenueConfig();
    const customer = await stripe.customers.create({
      name: order.guestName || `${venue.brandNameEn} Guest`,
      email: customerEmail?.trim() || undefined,
      address: {
        line1: venue.addressLine1,
        city: venue.city,
        country: venue.country,
      },
      metadata: {
        venue: venue.venueId,
        ticketCode: order.ticketCode,
        tableNumber: order.tableNumber,
      },
    });

    const invoice = await stripe.invoices.create({
      customer: customer.id,
      currency: venue.currency,
      collection_method: "charge_automatically",
      auto_advance: false,
      custom_fields: [
        { name: "Order", value: `#${order.ticketCode}` },
        { name: "Table", value: `Table ${order.tableNumber}` },
        { name: "Status", value: "PAID IN FULL" },
      ],
      description: `${venue.brandNameEn} · ${venue.fullAddress} · Table ${order.tableNumber} · Order #${order.ticketCode} (Menu prices incl. 14% VAT)`,
      footer: `${venue.brandNameEn} · ${venue.fullAddress} · Paid Receipt Record`,
      metadata: {
        venue: venue.venueId,
        ticketCode: order.ticketCode,
        tableNumber: order.tableNumber,
        paymentIntentId: order.stripePaymentIntentId ?? "",
      },
    });

    for (const item of order.items) {
      // The free table-perk dish costs nothing; Stripe has no zero-amount lines, and a
      // 0-piaster line bumped to 1 EGP would bill above what the guest actually paid.
      if (item.complimentary === true || item.lineTotalPiasters <= 0) {
        continue;
      }
      await stripe.invoiceItems.create({
        customer: customer.id,
        invoice: invoice.id,
        currency: venue.currency,
        amount: Math.max(100, Math.round(item.lineTotalPiasters)),
        description: `${item.quantity}x ${item.nameEn} (${item.modifiersSummaryEn})`,
      });
    }

    if (order.tipPiasters > 0) {
      await stripe.invoiceItems.create({
        customer: customer.id,
        invoice: invoice.id,
        currency: venue.currency,
        amount: Math.round(order.tipPiasters),
        description:
          order.tipPercent > 0
            ? `Optional Team Tip (${order.tipPercent}%)`
            : "Optional Team Tip",
      });
    }

    const finalized = await stripe.invoices.finalizeInvoice(invoice.id);
    const paidInvoice = await stripe.invoices.pay(finalized.id, {
      paid_out_of_band: true,
    });
    const refreshed = await stripe.invoices.retrieve(paidInvoice.id);

    const hostedUrl =
      refreshed.hosted_invoice_url ??
      paidInvoice.hosted_invoice_url ??
      finalized.hosted_invoice_url ??
      "";
    const pdfUrl =
      refreshed.invoice_pdf ??
      paidInvoice.invoice_pdf ??
      finalized.invoice_pdf ??
      undefined;

    if (!hostedUrl) {
      return {
        ok: false,
        invoiceId: paidInvoice.id,
        errorEn: "Invoice was created but its hosted link is not ready yet. Please retry in a moment.",
        errorAr: "تم إنشاء الفاتورة لكن الرابط لم يجهز بعد. جرب تاني بعد لحظة.",
      };
    }

    await ctx.runMutation(internal.orders.attachStripeInvoiceInternal, {
      ticketCode: order.ticketCode,
      stripeInvoiceId: paidInvoice.id,
      stripeInvoiceUrl: hostedUrl,
      stripeInvoicePdfUrl: pdfUrl,
    });

    return {
      ok: true,
      invoiceId: paidInvoice.id,
      hostedInvoiceUrl: hostedUrl,
      invoicePdfUrl: pdfUrl,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not generate invoice.";
    return {
      ok: false,
      errorEn: message,
      errorAr: "تعذر إصدار فاتورة Stripe حاليا. جرب تاني بعد لحظة.",
    };
  }
}
