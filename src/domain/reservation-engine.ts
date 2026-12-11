/** Pure spatial table allocator and zone-matching rules mirrored from backend logic. */
import {
  bookingGapConflicts,
  cairoLocalDateTimeToUtcMs,
  FIRST_SEATING_MINUTES,
  formatMinutesTo12Hour,
  getSeatingDurationMinutes,
  LAST_SEATING_MINUTES,
  MAX_PARTY_SIZE,
  MIN_PARTY_SIZE,
  type ReservationStatus,
  type SeatingPreference,
  type SpatialTableNode,
  type TableZone,
} from "@/domain/reservation-time";

export * from "@/domain/reservation-time";

export interface ExistingReservationInterval {
  readonly id?: string;
  readonly code?: string;
  readonly assignedTableNumbers: ReadonlyArray<string>;
  readonly startMs: number;
  readonly endMs: number;
  readonly status: ReservationStatus;
}

export type TableAllocationResult =
  | {
      readonly ok: true;
      readonly tableNumbers: ReadonlyArray<string>;
      readonly zone: TableZone;
      readonly totalSeats: number;
      readonly wastedSeats: number;
      readonly matchedPreference: boolean;
      readonly combined: boolean;
    }
  | {
      readonly ok: false;
      readonly reason: "invalid_party_size" | "no_capacity";
    };

export interface NearestSlotSuggestion {
  readonly time: string;
  readonly timeAr: string;
  readonly minutes: number;
  readonly offsetMinutes: number;
  readonly assignedTableNumbers: ReadonlyArray<string>;
  readonly zone: TableZone;
  readonly matchedPreference: boolean;
}

const ZONE_FALLBACK_PRIORITY: ReadonlyArray<TableZone> = [
  "indoor",
  "patio",
  "chef-counter",
  "private",
];

const SUGGESTION_OFFSETS_MINUTES: ReadonlyArray<number> = [
  -30, 30, -60, 60, -90, 90,
];

function compareTableNumber(a: string, b: string): number {
  const numA = Number.parseInt(a, 10);
  const numB = Number.parseInt(b, 10);
  if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
    return numA - numB;
  }
  return a.localeCompare(b);
}

function getZoneRank(zone: TableZone): number {
  const idx = ZONE_FALLBACK_PRIORITY.indexOf(zone);
  return idx >= 0 ? idx : 99;
}

export function isContiguousSameZone(
  tableNumbers: ReadonlyArray<string>,
  tables: ReadonlyArray<SpatialTableNode>,
): boolean {
  if (tableNumbers.length === 0) {
    return false;
  }
  const byNum = new Map(tables.map((t) => [t.number, t]));
  const selected = new Set<string>();
  let zone: TableZone | null = null;
  for (const num of tableNumbers) {
    const node = byNum.get(num);
    if (!node || selected.has(num)) {
      return false;
    }
    if (zone === null) {
      zone = node.zone;
    } else if (node.zone !== zone) {
      return false;
    }
    selected.add(num);
  }
  if (selected.size === 1) {
    return true;
  }

  const start = tableNumbers[0]!;
  const visited = new Set<string>([start]);
  const queue: Array<string> = [start];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const node = byNum.get(current)!;
    for (const neighborNum of node.adjacentTo) {
      if (!selected.has(neighborNum) || visited.has(neighborNum)) {
        continue;
      }
      const neighbor = byNum.get(neighborNum);
      if (
        neighbor &&
        neighbor.zone === zone &&
        neighbor.adjacentTo.includes(current)
      ) {
        visited.add(neighborNum);
        queue.push(neighborNum);
      }
    }
  }
  return visited.size === selected.size;
}

interface CandidateCombo {
  readonly tables: ReadonlyArray<SpatialTableNode>;
  readonly zone: TableZone;
  readonly totalSeats: number;
  readonly wastedSeats: number;
  readonly span: number;
  readonly sortedKey: string;
}

function compareCandidateCombos(a: CandidateCombo, b: CandidateCombo): number {
  if (a.wastedSeats !== b.wastedSeats) {
    return a.wastedSeats - b.wastedSeats;
  }
  if (a.tables.length !== b.tables.length) {
    return a.tables.length - b.tables.length;
  }
  if (a.span !== b.span) {
    return a.span - b.span;
  }
  const zoneCmp = getZoneRank(a.zone) - getZoneRank(b.zone);
  return zoneCmp !== 0 ? zoneCmp : a.sortedKey.localeCompare(b.sortedKey);
}

function findBestSingleTable(
  freeTables: ReadonlyArray<SpatialTableNode>,
  guests: number,
): SpatialTableNode | null {
  const fitting = freeTables.filter((t) => t.seats >= guests);
  if (fitting.length === 0) {
    return null;
  }
  const sorted = fitting.toSorted((a, b) => {
    const wasteDiff = a.seats - guests - (b.seats - guests);
    if (wasteDiff !== 0) {
      return wasteDiff;
    }
    const zoneDiff = getZoneRank(a.zone) - getZoneRank(b.zone);
    return zoneDiff !== 0 ? zoneDiff : compareTableNumber(a.number, b.number);
  });
  return sorted[0] ?? null;
}

function findBestContiguousComboInZone(
  zoneTables: ReadonlyArray<SpatialTableNode>,
  guests: number,
): CandidateCombo | null {
  if (zoneTables.length < 2) {
    return null;
  }
  if (zoneTables.reduce((sum, t) => sum + t.seats, 0) < guests) {
    return null;
  }

  const ordered = zoneTables.toSorted((a, b) =>
    compareTableNumber(a.number, b.number),
  );
  const indexByNum = new Map<string, number>();
  for (let i = 0; i < ordered.length; i += 1) {
    indexByNum.set(ordered[i]!.number, i);
  }

  const neighbors: Array<Array<number>> = ordered.map((table) => {
    const list: Array<number> = [];
    for (const adjNum of table.adjacentTo) {
      const adjIdx = indexByNum.get(adjNum);
      if (adjIdx === undefined) {
        continue;
      }
      const adjTable = ordered[adjIdx]!;
      if (
        adjTable.zone === table.zone &&
        adjTable.adjacentTo.includes(table.number)
      ) {
        list.push(adjIdx);
      }
    }
    return list;
  });

  const visitedComp = new Set<number>();
  const components: Array<Array<number>> = [];
  for (let i = 0; i < ordered.length; i += 1) {
    if (visitedComp.has(i)) {
      continue;
    }
    const comp: Array<number> = [];
    const queue: Array<number> = [i];
    visitedComp.add(i);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      comp.push(curr);
      for (const next of neighbors[curr]!) {
        if (!visitedComp.has(next)) {
          visitedComp.add(next);
          queue.push(next);
        }
      }
    }
    components.push(comp);
  }

  const maxCombineTables = 4;
  let best: CandidateCombo | null = null;

  for (const comp of components) {
    if (
      comp.length < 2 ||
      comp.reduce((sum, idx) => sum + ordered[idx]!.seats, 0) < guests
    ) {
      continue;
    }
    const localIdxByGlobal = new Map<number, number>();
    for (let li = 0; li < comp.length; li += 1) {
      localIdxByGlobal.set(comp[li]!, li);
    }
    const seenMasks = new Set<number>();

    const evaluateSubset = (selectedGlobal: ReadonlyArray<number>, seats: number) => {
      const subsetTables = selectedGlobal
        .map((idx) => ordered[idx]!)
        .toSorted((a, b) => compareTableNumber(a.number, b.number));
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const t of subsetTables) {
        minX = Math.min(minX, t.x);
        maxX = Math.max(maxX, t.x);
        minY = Math.min(minY, t.y);
        maxY = Math.max(maxY, t.y);
      }
      const candidate: CandidateCombo = {
        tables: subsetTables,
        zone: subsetTables[0]!.zone,
        totalSeats: seats,
        wastedSeats: seats - guests,
        span: maxX - minX + (maxY - minY),
        sortedKey: subsetTables.map((t) => t.number.padStart(3, "0")).join("-"),
      };
      if (!best || compareCandidateCombos(candidate, best) < 0) {
        best = candidate;
      }
    };

    const dfs = (
      mask: number,
      selectedGlobal: Array<number>,
      seats: number,
      frontier: Set<number>,
    ) => {
      if (selectedGlobal.length >= 2 && seats >= guests) {
        evaluateSubset(selectedGlobal, seats);
        return;
      }
      if (selectedGlobal.length >= maxCombineTables || (best && seats >= guests)) {
        return;
      }
      for (const nextGlobal of frontier) {
        const nextMask = mask | (1 << localIdxByGlobal.get(nextGlobal)!);
        if (seenMasks.has(nextMask)) {
          continue;
        }
        seenMasks.add(nextMask);
        const nextFrontier = new Set<number>(frontier);
        nextFrontier.delete(nextGlobal);
        for (const nbr of neighbors[nextGlobal]!) {
          const nbrLocal = localIdxByGlobal.get(nbr);
          if (nbrLocal !== undefined && (nextMask & (1 << nbrLocal)) === 0) {
            nextFrontier.add(nbr);
          }
        }
        selectedGlobal.push(nextGlobal);
        dfs(nextMask, selectedGlobal, seats + ordered[nextGlobal]!.seats, nextFrontier);
        selectedGlobal.pop();
      }
    };

    for (let li = 0; li < comp.length; li += 1) {
      const startGlobal = comp[li]!;
      const startMask = 1 << li;
      if (seenMasks.has(startMask)) {
        continue;
      }
      seenMasks.add(startMask);
      const initialFrontier = new Set<number>(
        neighbors[startGlobal]!.filter((nbr) => localIdxByGlobal.has(nbr)),
      );
      dfs(startMask, [startGlobal], ordered[startGlobal]!.seats, initialFrontier);
    }
  }
  return best;
}

function findBestContiguousComboAcrossZones(
  freeTables: ReadonlyArray<SpatialTableNode>,
  zones: ReadonlyArray<TableZone>,
  guests: number,
): CandidateCombo | null {
  let best: CandidateCombo | null = null;
  for (const zone of zones) {
    const candidate = findBestContiguousComboInZone(
      freeTables.filter((t) => t.zone === zone),
      guests,
    );
    if (candidate && (!best || compareCandidateCombos(candidate, best) < 0)) {
      best = candidate;
    }
  }
  return best;
}

function comboToResult(
  c: CandidateCombo,
  matchedPreference: boolean,
): TableAllocationResult {
  return {
    ok: true,
    tableNumbers: c.tables.map((t) => t.number),
    zone: c.zone,
    totalSeats: c.totalSeats,
    wastedSeats: c.wastedSeats,
    matchedPreference,
    combined: true,
  };
}

function singleToResult(
  t: SpatialTableNode,
  guests: number,
  matchedPreference: boolean,
): TableAllocationResult {
  return {
    ok: true,
    tableNumbers: [t.number],
    zone: t.zone,
    totalSeats: t.seats,
    wastedSeats: t.seats - guests,
    matchedPreference,
    combined: false,
  };
}

export function allocateTables(params: {
  readonly tables: ReadonlyArray<SpatialTableNode>;
  readonly existingBookings: ReadonlyArray<ExistingReservationInterval>;
  readonly guests: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly preferredZone?: SeatingPreference;
  readonly excludeBookingId?: string;
}): TableAllocationResult {
  const { tables, existingBookings, guests, startMs, endMs, preferredZone = "any", excludeBookingId } = params;
  if (!Number.isInteger(guests) || guests < MIN_PARTY_SIZE || guests > MAX_PARTY_SIZE) {
    return { ok: false, reason: "invalid_party_size" };
  }

  const occupied = new Set<string>();
  for (const booking of existingBookings) {
    if (booking.status !== "confirmed" && booking.status !== "seated") { continue; }
    if (excludeBookingId && (booking.id === excludeBookingId || booking.code === excludeBookingId)) { continue; }
    if (bookingGapConflicts(startMs, endMs, booking.startMs, booking.endMs)) {
      for (const num of booking.assignedTableNumbers) { occupied.add(num); }
    }
  }

  const freeTables = tables.filter((t) => !occupied.has(t.number));
  if (freeTables.length === 0) {
    return { ok: false, reason: "no_capacity" };
  }

  if (preferredZone !== "any") {
    const prefFree = freeTables.filter((t) => t.zone === preferredZone);
    const singlePref = findBestSingleTable(prefFree, guests);
    if (singlePref) { return singleToResult(singlePref, guests, true); }
    const comboPref = findBestContiguousComboInZone(prefFree, guests);
    if (comboPref) { return comboToResult(comboPref, true); }

    const otherFree = freeTables.filter((t) => t.zone !== preferredZone);
    const singleOther = findBestSingleTable(otherFree, guests);
    if (singleOther) { return singleToResult(singleOther, guests, false); }
    const comboOther = findBestContiguousComboAcrossZones(
      otherFree,
      ZONE_FALLBACK_PRIORITY.filter((z) => z !== preferredZone),
      guests,
    );
    return comboOther ? comboToResult(comboOther, false) : { ok: false, reason: "no_capacity" };
  }

  const singleAny = findBestSingleTable(freeTables, guests);
  if (singleAny) { return singleToResult(singleAny, guests, true); }
  const comboAny = findBestContiguousComboAcrossZones(freeTables, ZONE_FALLBACK_PRIORITY, guests);
  return comboAny ? comboToResult(comboAny, true) : { ok: false, reason: "no_capacity" };
}

export function findNearestAvailableSlots(params: {
  readonly tables: ReadonlyArray<SpatialTableNode>;
  readonly existingBookings: ReadonlyArray<ExistingReservationInterval>;
  readonly dateIso: string;
  readonly requestedMinutes: number;
  readonly guests: number;
  readonly preferredZone?: SeatingPreference;
  readonly nowMs: number;
  readonly excludeBookingId?: string;
  readonly maxSuggestions?: number;
}): ReadonlyArray<NearestSlotSuggestion> {
  const {
    tables,
    existingBookings,
    dateIso,
    requestedMinutes,
    guests,
    preferredZone = "any",
    nowMs,
    excludeBookingId,
    maxSuggestions = 4,
  } = params;

  const durationMs = getSeatingDurationMinutes(guests) * 60 * 1000;
  const results: Array<NearestSlotSuggestion> = [];

  for (const offset of SUGGESTION_OFFSETS_MINUTES) {
    const candidateMinutes = requestedMinutes + offset;
    if (
      candidateMinutes < FIRST_SEATING_MINUTES ||
      candidateMinutes > LAST_SEATING_MINUTES
    ) {
      continue;
    }
    const candidateStartMs = cairoLocalDateTimeToUtcMs(dateIso, candidateMinutes);
    if (candidateStartMs === null || candidateStartMs <= nowMs) {
      continue;
    }
    const allocation = allocateTables({
      tables,
      existingBookings,
      guests,
      startMs: candidateStartMs,
      endMs: candidateStartMs + durationMs,
      preferredZone,
      excludeBookingId,
    });
    if (allocation.ok) {
      results.push({
        time: formatMinutesTo12Hour(candidateMinutes, false),
        timeAr: formatMinutesTo12Hour(candidateMinutes, true),
        minutes: candidateMinutes,
        offsetMinutes: offset,
        assignedTableNumbers: allocation.tableNumbers,
        zone: allocation.zone,
        matchedPreference: allocation.matchedPreference,
      });
    }
  }

  return results
    .toSorted((a, b) => {
      const distDiff = Math.abs(a.offsetMinutes) - Math.abs(b.offsetMinutes);
      if (distDiff !== 0) { return distDiff; }
      if (a.matchedPreference !== b.matchedPreference) {
        return a.matchedPreference ? -1 : 1;
      }
      return a.offsetMinutes - b.offsetMinutes;
    })
    .slice(0, maxSuggestions);
}
