import { describe, expect, it } from "vitest";
import type { Doc, Id } from "../../_generated/dataModel";
import {
  constantTimeEqual,
  generateOrderTicketCode,
  sha256Hex,
} from "../security/crypto";
import {
  buildSplitSharesFromSnapshot,
  getCairoServiceDayStartUtcMs,
  mintOrderTrackingToken,
  sanitizeCancelledOrderForSharedSession,
  sanitizeOrderForSharedSession,
} from "./orderDb";
import { classifyStripeRefundError } from "../payments/doubleCollectionDb";
import { getVenueConfig, resolveAllowedSiteUrl } from "../core/venueConfig";

describe("Order ticket security & Cairo service-day rollover", () => {
  it("mints 6-char unambiguous alphanumeric KR-XXXXXX codes without 0/O/1/I", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i += 1) {
      const code = generateOrderTicketCode();
      expect(code).toMatch(/^KR-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
      seen.add(code);
    }
    expect(seen.size).toBe(40);
  });

  it("mints 24-byte (48-hex-char) random tracking tokens", () => {
    const tokenA = mintOrderTrackingToken();
    const tokenB = mintOrderTrackingToken();
    expect(tokenA).toMatch(/^[0-9a-f]{48}$/);
    expect(tokenB).toMatch(/^[0-9a-f]{48}$/);
    expect(tokenA).not.toBe(tokenB);
  });

  it("rolls over Cairo service day at 01:30 Africa/Cairo, matching the table-session grace end", () => {
    // 2026-11-27 01:00 Cairo still belongs to the Nov 26 dinner service day,
    // which started 2026-11-26 01:30 Cairo == 2026-11-25 23:30 UTC.
    const lateNightUtc = Date.parse("2026-11-27T01:00:00+02:00");
    expect(getCairoServiceDayStartUtcMs(lateNightUtc)).toBe(
      Date.parse("2026-11-26T01:30:00+02:00"),
    );

    // Exactly 01:30 Cairo starts the Nov 27 service day (== 2026-11-26 23:30 UTC).
    const rolloverUtc = Date.parse("2026-11-27T01:30:00+02:00");
    expect(getCairoServiceDayStartUtcMs(rolloverUtc)).toBe(rolloverUtc);

    // 02:00-04:00 Cairo are already in the new service day (no 04:00 rollover).
    for (const stamp of [
      "2026-11-27T02:00:00+02:00",
      "2026-11-27T03:59:00+02:00",
      "2026-11-27T04:00:00+02:00",
    ]) {
      expect(getCairoServiceDayStartUtcMs(Date.parse(stamp))).toBe(
        Date.parse("2026-11-27T01:30:00+02:00"),
      );
    }

    // Lunch on Nov 27 shares the Nov 27 service-day start.
    const lunchUtc = Date.parse("2026-11-27T12:00:00+02:00");
    expect(getCairoServiceDayStartUtcMs(lunchUtc)).toBe(
      Date.parse("2026-11-27T01:30:00+02:00"),
    );
  });

  it("centralizes venue configuration with safe defaults and origin allowlist", () => {
    const venue = getVenueConfig();
    expect(venue.venueId).toBe("krave");
    expect(venue.currency).toBe("egp");
    expect(venue.brandNameEn).toBe("Krave");
    expect(resolveAllowedSiteUrl("http://localhost:5173")).toBe(
      "http://localhost:5173",
    );
    expect(resolveAllowedSiteUrl("https://evil.example.com")).toBe(
      venue.siteUrl,
    );
  });

  it("hashes Stripe client secrets with SHA-256 and verifies in constant time", async () => {
    const secret = "pi_3Abc123_secret_xyz987";
    const hashA = await sha256Hex(secret);
    const hashB = await sha256Hex(secret);
    const hashWrong = await sha256Hex("pi_3Abc123_secret_wrong");
    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
    expect(constantTimeEqual(hashA, hashB)).toBe(true);
    expect(constantTimeEqual(hashA, hashWrong)).toBe(false);
  });

  it("classifies Stripe refund errors so transient 5xx/429/network errors retry while 4xx/already_refunded terminate", () => {
    expect(
      classifyStripeRefundError({
        code: "charge_already_refunded",
        statusCode: 400,
      }),
    ).toBe("already_refunded");
    expect(
      classifyStripeRefundError({
        code: "resource_missing",
        statusCode: 404,
      }),
    ).toBe("terminal");
    expect(
      classifyStripeRefundError({
        type: "StripeInvalidRequestError",
        statusCode: 400,
      }),
    ).toBe("terminal");
    expect(
      classifyStripeRefundError({
        type: "StripeRateLimitError",
        statusCode: 429,
      }),
    ).toBe("retryable");
    expect(classifyStripeRefundError({ statusCode: 503 })).toBe("retryable");
    expect(
      classifyStripeRefundError({ type: "StripeConnectionError" }),
    ).toBe("retryable");
    expect(classifyStripeRefundError(new Error("ECONNRESET"))).toBe("retryable");
  });

  it("builds split shares from snapshotted diners without mutating amounts if a diner leaves", () => {
    const shares = buildSplitSharesFromSnapshot({
      snapshot: [
        { dinerId: "d1", dinerName: "Nadine", amountPiasters: 30_000 },
        { dinerId: "d2", dinerName: "Ziad", amountPiasters: 30_000 },
        { dinerId: "d3", dinerName: "Hassan", amountPiasters: 30_000 },
      ],
      initiatorDinerId: "d2",
      initiatorName: "Ziad",
      initiatorPaidOnline: true,
      paidChannel: "card",
      stripePaymentIntentId: "pi_test_split",
      now: 1_700_000_000_000,
    });
    expect(shares).toHaveLength(3);
    expect(shares?.[0]?.paid).toBe(false);
    expect(shares?.[1]?.paid).toBe(true);
    expect(shares?.[1]?.stripePaymentIntentId).toBe("pi_test_split");
    expect(shares?.[2]?.amountPiasters).toBe(30_000);
  });

  it("keeps a safe refund summary while hiding private cancellation and payment metadata", () => {
    const order: Doc<"orders"> = {
      _id: "orders:test" as Id<"orders">,
      _creationTime: 1,
      ticketCode: "KR-TEST12",
      tableNumber: "12",
      guestName: "Omar",
      status: "cancelled",
      subtotalPiasters: 4000,
      servicePiasters: 0,
      vatPiasters: 0,
      tipPercent: 0,
      tipPiasters: 0,
      totalPiasters: 4000,
      paymentMethod: "full",
      paymentStatus: "paid",
      items: [],
      createdAtMs: 1,
      trackingToken: "private-tracking-token",
      memberId: "members:private" as Id<"members">,
      dinerId: "private-diner-id",
      stripePaymentIntentId: "pi_private",
      refundId: "re_private",
      refundError: "provider detail",
      stripeReceiptUrl: "https://receipt.invalid/private",
      cashierConfirmedByMemberId: "members:cashier" as Id<"members">,
      cashierConfirmedByName: "Cashier",
      cancelledByMemberId: "members:staff" as Id<"members">,
      cancelledReason: "Internal cancellation details",
      refundStatus: "pending",
      splitShares: [
        {
          dinerId: "private-share-id",
          dinerName: "Diner",
          amountPiasters: 4000,
          paid: true,
          stripePaymentIntentId: "pi_share_private",
        },
      ],
    };

    const sharedSessionOrder = sanitizeOrderForSharedSession(order);
    const sharedOrder = sanitizeCancelledOrderForSharedSession(
      order,
      "pending",
      4000,
    );

    expect(sharedSessionOrder.splitShares).toHaveLength(1);
    expect(sharedSessionOrder.splitShares?.[0]).not.toHaveProperty(
      "stripePaymentIntentId",
    );

    expect(sharedOrder).toMatchObject({
      ticketCode: "KR-TEST12",
      status: "cancelled",
      refundStatus: "pending",
      refundAmountPiasters: 4000,
    });
    for (const privateField of [
      "trackingToken",
      "memberId",
      "dinerId",
      "stripePaymentIntentId",
      "refundId",
      "refundError",
      "stripeReceiptUrl",
      "cashierConfirmedByMemberId",
      "cashierConfirmedByName",
      "cancelledByMemberId",
      "cancelledReason",
    ]) {
      expect(sharedOrder).not.toHaveProperty(privateField);
    }
  });

  it("rejects active orders so callers cannot apply the reduced cancellation view", () => {
    const order: Doc<"orders"> = {
      _id: "orders:test" as Id<"orders">,
      _creationTime: 1,
      ticketCode: "KR-TEST12",
      tableNumber: "12",
      guestName: "Omar",
      status: "new",
      subtotalPiasters: 0,
      servicePiasters: 0,
      vatPiasters: 0,
      tipPercent: 0,
      tipPiasters: 0,
      totalPiasters: 0,
      paymentMethod: "full",
      paymentStatus: "unpaid",
      items: [],
      createdAtMs: 1,
    };

    expect(() =>
      sanitizeCancelledOrderForSharedSession(order, "none", 0),
    ).toThrow("Only cancelled orders can use the shared-session view.");
  });
});
