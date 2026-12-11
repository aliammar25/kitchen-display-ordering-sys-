/** Scheduled background reconciliation jobs for stale orders, table sessions, expired reservations, and old sign-in rows. */
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "reconcile stale orders and table sessions",
  { minutes: 5 },
  internal.orders.sweepStaleOrdersAndSessionsInternal,
);

crons.interval(
  "reconcile expired reservations",
  { minutes: 5 },
  internal.reservations.sweepExpiredReservationsInternal,
);

crons.daily(
  "clear expired sign-in codes, limits and sessions",
  { hourUTC: 3, minuteUTC: 0 },
  internal.authMaintenance.sweepExpiredAuthRowsInternal,
);

export default crons;
