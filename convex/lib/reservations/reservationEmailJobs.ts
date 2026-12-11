/** Queues a booking email (cancelled, missed) from the stored reservation. */
import { internal } from "../../_generated/api";
import type { Doc } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";

export async function scheduleReservationEmail(
  ctx: MutationCtx,
  row: Doc<"reservations">,
  event: "cancelled" | "missed",
  originUrl?: string,
): Promise<void> {
  if (!row.email) {
    return;
  }
  await ctx.scheduler.runAfter(0, internal.authActions.sendReservationConfirmationEmail, {
    event,
    locale: row.locale ?? "en",
    code: row.code,
    name: row.name,
    email: row.email,
    phone: row.phone,
    date: row.date,
    time: row.time,
    guests: row.guests,
    manageToken: row.manageToken,
    assignedTableNumbers: row.assignedTableNumbers,
    assignedZone: row.assignedZone,
    seatingDurationMinutes: row.seatingDurationMinutes,
    occasion: row.occasion,
    specialRequest: row.specialRequest || undefined,
    originUrl,
  });
}
