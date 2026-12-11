import { describe, expect, it } from "vitest";
import type { QueryCtx } from "../../_generated/server";
import { sha256Hex } from "../security/crypto";
import {
  hashAuthSessionToken,
  tagAuthSessionTokenHash,
} from "../auth/authSessionTokens";
import { queryCheckoutReturnStatus } from "./checkoutReturnDb";
import { authorizeInvoiceAccess } from "./orderStripeDb";

interface FakeDiner {
  readonly id: string;
  readonly dinerToken?: string;
  readonly memberId?: string;
}

type FakeScalar = string | number | boolean | undefined;

interface FakeRow {
  readonly _id: string;
  readonly [field: string]:
    | FakeScalar
    | ReadonlyArray<FakeDiner>
    | ReadonlyArray<string>;
}

interface FakeTables {
  readonly orders?: ReadonlyArray<FakeRow>;
  readonly pendingCheckouts?: ReadonlyArray<FakeRow>;
  readonly consumedStripeIntents?: ReadonlyArray<FakeRow>;
  readonly authSessions?: ReadonlyArray<FakeRow>;
  readonly members?: ReadonlyArray<FakeRow>;
  readonly tableSessions?: ReadonlyArray<FakeRow>;
}

interface FakeIndexBuilder {
  eq(field: string, value: string): FakeIndexBuilder;
  gte(field: string, value: string): FakeIndexBuilder;
  lte(field: string, value: string): FakeIndexBuilder;
  gt(field: string, value: string): FakeIndexBuilder;
  lt(field: string, value: string): FakeIndexBuilder;
}

interface FakeQuery {
  withIndex(
    name: string,
    build: (builder: FakeIndexBuilder) => void,
  ): FakeQuery;
  unique(): Promise<FakeRow | null>;
  first(): Promise<FakeRow | null>;
  take(count: number): Promise<ReadonlyArray<FakeRow>>;
  order(): FakeQuery;
  collect(): Promise<ReadonlyArray<FakeRow>>;
}

function rowsFor(
  tables: FakeTables,
  table: string,
): ReadonlyArray<FakeRow> {
  switch (table) {
    case "orders":
      return tables.orders ?? [];
    case "pendingCheckouts":
      return tables.pendingCheckouts ?? [];
    case "consumedStripeIntents":
      return tables.consumedStripeIntents ?? [];
    case "authSessions":
      return tables.authSessions ?? [];
    case "members":
      return tables.members ?? [];
    case "tableSessions":
      return tables.tableSessions ?? [];
    default:
      return [];
  }
}

function makeCtx(tables: FakeTables): QueryCtx {
  const match = (
    table: string,
    eqs: ReadonlyArray<readonly [string, string]>,
  ): ReadonlyArray<FakeRow> =>
    rowsFor(tables, table).filter((row) =>
      eqs.every(([field, value]) => row[field] === value),
    );
  const partial = {
    db: {
      get: async (table: string, id: string) =>
        rowsFor(tables, table).find((row) => row._id === id) ?? null,
      query: (table: string): FakeQuery => {
        const eqs: Array<readonly [string, string]> = [];
        const builder: FakeIndexBuilder = {
          eq: (field, value) => {
            eqs.push([field, value]);
            return builder;
          },
          gte: () => builder,
          lte: () => builder,
          gt: () => builder,
          lt: () => builder,
        };
        const result: FakeQuery = {
          withIndex: (_name, build) => {
            build(builder);
            return result;
          },
          unique: async () => match(table, eqs)[0] ?? null,
          first: async () => match(table, eqs)[0] ?? null,
          take: async (count) => match(table, eqs).slice(0, count),
          order: () => result,
          collect: async () => match(table, eqs),
        };
        return result;
      },
    },
  };
  // The fake implements only db.query/get, which the helpers under test use.
  // @ts-expect-error This fake omits the rest of the Convex QueryCtx surface.
  const ctx: QueryCtx = partial;
  return ctx;
}

const TRACKING_TOKEN = "a".repeat(48);
const DINER_TOKEN = "seated-diner-secret";

function seatedSession(): FakeRow {
  return {
    _id: "tableSessions:1",
    status: "active",
    diners: [{ id: "diner-1", dinerToken: DINER_TOKEN }],
  };
}

async function makeMemberCtx(
  rawToken: string,
  member: FakeRow,
  orderRow: FakeRow,
): Promise<QueryCtx> {
  const stored = tagAuthSessionTokenHash(
    await hashAuthSessionToken(rawToken),
  );
  return makeCtx({
    orders: [orderRow],
    tableSessions: [seatedSession()],
    authSessions: [
      {
        _id: "authSessions:1",
        memberId: member._id,
        token: stored,
        createdAtMs: 1,
        expiresAtMs: Date.now() + 60_000,
      },
    ],
    members: [member],
  });
}

describe("queryCheckoutReturnStatus ticket-code reveal gate", () => {
  it("hides ticketCode and trackingToken from a pending checkout without proof of access", async () => {
    const clientSecretHash = await sha256Hex("pi_1_secret_correct");
    const ctx = makeCtx({
      pendingCheckouts: [
        {
          _id: "pendingCheckouts:1",
          stripePaymentIntentId: "pi_1",
          status: "pending",
          ticketCode: "KR-ABC123",
          trackingToken: TRACKING_TOKEN,
          clientSecretHash,
        },
      ],
    });

    const anonymous = await queryCheckoutReturnStatus(ctx, {
      paymentIntentId: "pi_1",
    });
    expect(anonymous.status).toBe("pending");
    expect(anonymous.ticketCode).toBeUndefined();
    expect(anonymous.trackingToken).toBeUndefined();

    const wrongSecret = await queryCheckoutReturnStatus(ctx, {
      paymentIntentId: "pi_1",
      clientSecret: "pi_1_secret_wrong",
    });
    expect(wrongSecret.ticketCode).toBeUndefined();
    expect(wrongSecret.trackingToken).toBeUndefined();
  });

  it("reveals ticketCode and trackingToken when the client secret matches", async () => {
    const clientSecretHash = await sha256Hex("pi_1_secret_correct");
    const ctx = makeCtx({
      pendingCheckouts: [
        {
          _id: "pendingCheckouts:1",
          stripePaymentIntentId: "pi_1",
          status: "pending",
          ticketCode: "KR-ABC123",
          trackingToken: TRACKING_TOKEN,
          clientSecretHash,
        },
      ],
    });

    const res = await queryCheckoutReturnStatus(ctx, {
      paymentIntentId: "pi_1",
      clientSecret: "pi_1_secret_correct",
    });
    expect(res.ticketCode).toBe("KR-ABC123");
    expect(res.trackingToken).toBe(TRACKING_TOKEN);
  });

  it("reveals a fulfilled order only to the seated diner who placed it", async () => {
    const ctx = makeCtx({
      orders: [
        {
          _id: "orders:1",
          ticketCode: "KR-XYZ789",
          trackingToken: TRACKING_TOKEN,
          stripePaymentIntentId: "pi_2",
          sessionId: "tableSessions:1",
          dinerId: "diner-1",
        },
      ],
      tableSessions: [
        {
          ...seatedSession(),
          diners: [
            { id: "diner-1", dinerToken: DINER_TOKEN },
            { id: "diner-2", dinerToken: "tablemate-secret" },
          ],
        },
      ],
    });

    const tablemate = await queryCheckoutReturnStatus(ctx, {
      paymentIntentId: "pi_2",
      dinerToken: "tablemate-secret",
    });
    expect(tablemate.trackingToken).toBeUndefined();

    const anonymous = await queryCheckoutReturnStatus(ctx, {
      paymentIntentId: "pi_2",
    });
    expect(anonymous.status).toBe("fulfilled");
    expect(anonymous.ticketCode).toBeUndefined();
    expect(anonymous.trackingToken).toBeUndefined();

    const seated = await queryCheckoutReturnStatus(ctx, {
      paymentIntentId: "pi_2",
      dinerToken: DINER_TOKEN,
    });
    expect(seated.ticketCode).toBe("KR-XYZ789");
    expect(seated.trackingToken).toBe(TRACKING_TOKEN);
  });

  it("reports hold_released for a cancelled manual-capture hold without leaking ticket codes", async () => {
    const ctx = makeCtx({
      pendingCheckouts: [
        {
          _id: "pendingCheckouts:2",
          stripePaymentIntentId: "pi_released",
          status: "hold_released",
          failureReason: "sold_out",
        },
      ],
    });
    const res = await queryCheckoutReturnStatus(ctx, {
      paymentIntentId: "pi_released",
    });
    expect(res.status).toBe("hold_released");
    expect(res.failureReason).toBe("sold_out");
    expect(res.ticketCode).toBeUndefined();
  });
});

describe("authorizeInvoiceAccess (pattern reused by createOrderPaymentIntent)", () => {
  const orderRow: FakeRow = {
    _id: "orders:1",
    ticketCode: "KR-ABC123",
    trackingToken: TRACKING_TOKEN,
    sessionId: "tableSessions:1",
    memberId: "members:owner",
  };

  it("rejects a bare ticket code with no tracking, diner, member, or staff proof", async () => {
    const ctx = makeCtx({
      orders: [orderRow],
      tableSessions: [seatedSession()],
    });
    await expect(
      authorizeInvoiceAccess(ctx, { ticketCode: "KR-ABC123" }),
    ).resolves.toEqual({ status: "forbidden" });
    await expect(
      authorizeInvoiceAccess(ctx, {
        ticketCode: "KR-ABC123",
        trackingToken: "wrong-token",
        dinerToken: "wrong-token",
      }),
    ).resolves.toEqual({ status: "forbidden" });
  });

  it("accepts the order tracking token or a seated diner token", async () => {
    const ctx = makeCtx({
      orders: [orderRow],
      tableSessions: [seatedSession()],
    });
    const byTracking = await authorizeInvoiceAccess(ctx, {
      ticketCode: "KR-ABC123",
      trackingToken: TRACKING_TOKEN,
    });
    expect(byTracking.status).toBe("ok");

    const byDiner = await authorizeInvoiceAccess(ctx, {
      ticketCode: "KR-ABC123",
      dinerToken: DINER_TOKEN,
    });
    expect(byDiner.status).toBe("ok");
  });

  it("accepts the owning member and cashier staff sessions", async () => {
    const ownerCtx = await makeMemberCtx(
      "owner-session-token",
      {
        _id: "members:owner",
        name: "Owner",
        email: "owner@example.com",
        role: "customer",
        dietaryNote: "",
        favoriteDishIds: [],
        avatarId: 0,
        avatarStyle: "face",
        joinedAtMs: 1,
      },
      orderRow,
    );
    await expect(
      authorizeInvoiceAccess(ownerCtx, {
        ticketCode: "KR-ABC123",
        sessionToken: "owner-session-token",
      }),
    ).resolves.toMatchObject({ status: "ok" });

    const cashierCtx = await makeMemberCtx(
      "cashier-session-token",
      {
        _id: "members:cashier",
        name: "Cashier",
        email: "cashier@example.com",
        role: "cashier",
        dietaryNote: "",
        favoriteDishIds: [],
        avatarId: 0,
        avatarStyle: "face",
        joinedAtMs: 1,
      },
      orderRow,
    );
    await expect(
      authorizeInvoiceAccess(cashierCtx, {
        ticketCode: "KR-ABC123",
        sessionToken: "cashier-session-token",
      }),
    ).resolves.toMatchObject({ status: "ok" });
  });

  it("reports not_found for unknown ticket codes", async () => {
    const ctx = makeCtx({ orders: [orderRow] });
    await expect(
      authorizeInvoiceAccess(ctx, {
        ticketCode: "KR-NOPE99",
        trackingToken: TRACKING_TOKEN,
      }),
    ).resolves.toEqual({ status: "not_found" });
  });
});
