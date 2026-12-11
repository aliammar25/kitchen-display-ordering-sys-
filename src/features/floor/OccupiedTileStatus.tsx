/** The status line on an occupied floor tile: how long they've been here and when it frees. */
import { useNowTick } from "@/components/shared/use-now-tick";
import type { FloorTableDoc } from "@/data/api";
import { formatUtcMsToCairoTimeLabel } from "@/domain/reservation-time";

function minutesSince(ms: number, nowMs: number): number {
  return Math.max(1, Math.floor((nowMs - ms) / 60_000));
}

function Time(props: { readonly ms: number }) {
  return <bdi dir="ltr">{formatUtcMsToCairoTimeLabel(props.ms, false)}</bdi>;
}

export function OccupiedTileStatus(props: {
  readonly table: FloorTableDoc;
  readonly isClearing: boolean;
  readonly isAr: boolean;
}) {
  const nowMs = useNowTick();
  const { table, isAr } = props;
  const visit = table.visit;
  const seatedMin = table.openedAtMs === undefined ? null : minutesSince(table.openedAtMs, nowMs);

  if (visit?.leavingReleaseAtMs != null) {
    return (
      <p role="status" className="text-xs font-bold leading-relaxed text-primary-ink dark:text-primary">
        {isAr ? <>الضيوف قالوا إنهم مشيوا · بتتفضى <Time ms={visit.leavingReleaseAtMs} /></> : <>Guests say they’ve left · frees at <Time ms={visit.leavingReleaseAtMs} /></>}
      </p>
    );
  }

  const seated =
    seatedMin === null ? null : isAr ? `قاعدين من ${seatedMin} دقيقة` : `Seated ${seatedMin} min`;
  const parts: Array<React.ReactNode> = [];
  if (visit?.releaseMode === "after_meal" && visit.lastServedAtMs !== null) {
    const servedMin = minutesSince(visit.lastServedAtMs, nowMs);
    parts.push(isAr ? `الأكل اتقدّم من ${servedMin} دقيقة` : `Served ${servedMin} min ago`);
  } else if (seated !== null) {
    parts.push(seated);
  }
  if (visit?.releaseMode === "no_order") {
    parts.push(isAr ? "لسه مطلبوش" : "No order yet");
  } else if (visit !== undefined && visit.releaseMode === null) {
    parts.push(isAr ? "الأكل بيتحضر" : "Food on the way");
  }
  if (visit?.releaseAtMs != null) {
    parts.push(isAr ? <>بتتفضى <Time ms={visit.releaseAtMs} /></> : <>frees at <Time ms={visit.releaseAtMs} /></>);
  }
  if (table.finishByMs !== undefined) {
    parts.push(isAr ? <>خلصوا على <Time ms={table.finishByMs} /></> : <>finish by <Time ms={table.finishByMs} /></>);
  }
  if (props.isClearing) {
    parts.push(isAr ? "بتتنضف" : "being cleared");
  }
  if (parts.length === 0) {
    parts.push(isAr ? "مشغولة" : "Occupied");
  }

  return (
    <p className="text-xs leading-relaxed text-muted-foreground tabular-price">
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 ? " · " : null}
          {part}
        </span>
      ))}
    </p>
  );
}
