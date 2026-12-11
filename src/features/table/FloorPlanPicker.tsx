/** Interactive Maadi dining-room floor plan grouped into 4 seating zones: Patio (T1–T4), Indoor (T5–T8), Chef Counter (T9–T10), and Private Room (T11–T12). */
import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { FloorTableInfo, TableZone, UserAccount } from "@/domain/contracts";
import { FloorTableTile } from "@/features/table/FloorTableTile";
import { formatZoneLabel } from "@/domain/reservation-engine";
import { FilterRail } from "@/components/shared/FilterRail";
import { cn } from "@/lib/utils";

type FloorFilter = "all" | "open" | "reserved" | "occupied";

interface FloorPlanPickerProps {
  readonly floorTables: ReadonlyArray<FloorTableInfo>;
  readonly isHydratingTables: boolean;
  readonly pickedTableNumber: string;
  readonly account: UserAccount | null;
  readonly isAr: boolean;
  readonly isVenueClosed?: boolean;
  readonly onPickTable: (tableNumber: string) => void;
}

const ZONE_SECTIONS: ReadonlyArray<{
  readonly zone: TableZone;
  readonly shortEn: string;
  readonly shortAr: string;
}> = [
  { zone: "patio", shortEn: "Patio", shortAr: "التراس" },
  { zone: "indoor", shortEn: "Hall", shortAr: "الصالة" },
  { zone: "chef-counter", shortEn: "Counter", shortAr: "الكاونتر" },
  { zone: "private", shortEn: "Private", shortAr: "الخاصة" },
];

type FloorZoneFilter = TableZone | "all";

export function FloorPlanPicker({
  floorTables,
  isHydratingTables,
  pickedTableNumber,
  account: _account,
  isAr,
  isVenueClosed = false,
  onPickTable,
}: FloorPlanPickerProps) {
  const [filter, setFilter] = useState<FloorFilter>("all");
  const [zoneFilter, setZoneFilter] = useState<FloorZoneFilter>("all");

  const occupiedCount = floorTables.filter((t) => t.occupied).length;
  const reservedCount = floorTables.filter(
    (t) => Boolean(t.reserved) && !t.occupied,
  ).length;
  const openCount = floorTables.length - occupiedCount - reservedCount;

  const visibleTables = floorTables.filter((t) => {
    if (filter === "open") {
      return !t.occupied && !t.reserved;
    }
    if (filter === "reserved") {
      return Boolean(t.reserved) && !t.occupied;
    }
    if (filter === "occupied") {
      return t.occupied;
    }
    return true;
  });

  const zoneCounts = ZONE_SECTIONS.map((section) => ({
    zone: section.zone,
    shortEn: section.shortEn,
    shortAr: section.shortAr,
    count: floorTables.filter((t) => t.zone === section.zone).length,
  }));

  const statusLegend: ReadonlyArray<{
    readonly id: FloorFilter;
    readonly labelEn: string;
    readonly labelAr: string;
    readonly count: number;
    readonly dotClassName: string;
  }> = [
    {
      id: "open",
      labelEn: "Open",
      labelAr: "متاحة",
      count: openCount,
      dotClassName: "bg-status-ready",
    },
    {
      id: "reserved",
      labelEn: "Reserved",
      labelAr: "محجوزة",
      count: reservedCount,
      dotClassName: "bg-primary",
    },
    {
      id: "occupied",
      labelEn: "Occupied",
      labelAr: "مشغولة",
      count: occupiedCount,
      dotClassName: "bg-muted-foreground",
    },
  ];

  const groupedZones = ZONE_SECTIONS.flatMap((section) => {
    if (zoneFilter !== "all" && section.zone !== zoneFilter) {
      return [];
    }
    const tables = visibleTables
      .filter((t) => t.zone === section.zone)
      .toSorted((a, b) => Number(a.number) - Number(b.number));
    return tables.length > 0 ? [{ ...section, tables }] : [];
  });

  return (
    <div
      
      
      
      
      className="rounded-[28px] bg-card p-5 shadow-card sm:p-6 lg:col-span-7"
    >
      {/* Header + Segmented Availability Filter */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-bold text-foreground">
            {isAr ? "صالة كريف · المعادي" : "Krave Dining Room"}
          </span>
          <span className="text-xs text-muted-foreground tabular-price">
            {isVenueClosed
              ? isAr
                ? `${floorTables.length} ترابيزة · بنفتح 12:00 الظهر`
                : `${floorTables.length} tables · Opens at 12:00 PM Cairo`
              : isAr
                ? `${openCount} متاحة · ${reservedCount} محجوزة · ${occupiedCount} مشغولة`
                : `${openCount} open · ${reservedCount} reserved · ${occupiedCount} occupied`}
          </span>
        </div>

        <FilterRail
          className="w-full"
          ariaLabel={isAr ? "مناطق الصالة" : "Dining zones"}
          chips={[
            {
              id: "all" as const,
              label: isAr ? "كل المناطق" : "All zones",
              count: floorTables.length,
            },
            ...zoneCounts.map((entry) => ({
              id: entry.zone,
              label: isAr ? entry.shortAr : entry.shortEn,
              count: entry.count,
            })),
          ]}
          activeId={zoneFilter}
          onSelect={setZoneFilter}
        />
      </div>

      <div
        role="group"
        aria-label={isAr ? "حالة الترابيزات" : "Table status"}
        className="mb-5 grid grid-cols-3 gap-1 rounded-[16px] bg-secondary/40 p-1"
      >
        {statusLegend.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={filter === entry.id}
            onClick={() => {
              setFilter((previous) =>
                previous === entry.id ? "all" : entry.id,
              );
            }}
            className={cn(
              "inline-flex h-8 items-center justify-center gap-1.5 rounded-[12px] px-1 text-xs whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/30",
              filter === entry.id
                ? "bg-raised font-bold text-foreground shadow-2xs"
                : "font-normal text-muted-foreground hover:text-foreground",
            )}
          >
            <span
              aria-hidden="true"
              className={cn("size-1.5 shrink-0 rounded-full", entry.dotClassName)}
            />
            <span className="min-w-[1ch] text-center tabular-price">
              {entry.count}
            </span>
            <span>{isAr ? entry.labelAr : entry.labelEn}</span>
          </button>
        ))}
      </div>

      {/* Architectural 4-Zone Spatial Floor Canvas */}
      {isHydratingTables && floorTables.length === 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {Array.from({ length: 12 }).map((_, index) => (
            <Skeleton
              key={`floor-skeleton-${index}`}
              className="h-36 w-full rounded-2xl"
            />
          ))}
        </div>
      ) : visibleTables.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-secondary/40 px-4 py-8 text-center">
          <p className="text-xs text-muted-foreground">
            {filter === "reserved"
              ? isAr
                ? "مفيش ترابيزات محجوزة في الفترة دي حاليا."
                : "No tables are currently held for reservations."
              : filter === "occupied"
                ? isAr
                  ? "مفيش ترابيزات مشغولة حاليا. كل الترابيزات متاحة للبدء فورا."
                  : "No occupied tables right now. Every open table is ready to claim."
                : isAr
                  ? "كل الترابيزات مشغولة أو محجوزة حاليا."
                  : "All tables are currently occupied or held for reservations."}
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter("all");
              setZoneFilter("all");
            }}
            className="inline-flex h-9 items-center rounded-full bg-raised px-4 text-xs font-bold text-foreground transition-colors hover:bg-secondary"
          >
            {isAr ? "اعرض كل الترابيزات" : "Show all tables"}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-7">
          {groupedZones.map((group) => (
            <div key={group.zone} className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-sm font-bold text-foreground">
                  {formatZoneLabel(group.zone, isAr)}
                </span>
                <bdi
                  dir="ltr"
                  className="shrink-0 text-xs font-normal text-muted-foreground tabular-price"
                >
                  {/* A zone with a single table reads "T9", never "T9-T9". */}
                  {group.tables.length > 1
                    ? `T${group.tables[0]?.number}–T${group.tables.at(-1)?.number}`
                    : `T${group.tables[0]?.number}`}
                </bdi>
              </div>
              <div
                className={cn(
                  "grid grid-cols-2 gap-3",
                  group.tables.length > 2 ? "sm:grid-cols-4" : "sm:grid-cols-2",
                )}
              >
                {group.tables.map((table) => (
                  <FloorTableTile
                    key={table.number}
                    table={table}
                    selected={pickedTableNumber === table.number}
                    isAr={isAr}
                    isVenueClosed={isVenueClosed}
                    onPick={() => onPickTable(table.number)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
