/** Keeps this phone's table in step with its visit on the server: when staff move the party it follows them to the new table, and when the visit ends it lets go of the table. */
import { useEffect } from "react";
import { visitEndedCopy } from "@/app/store/open-table-result";
import { toast } from "@/components/ui/toast";

export function useFollowVisit(params: {
  readonly activeTableNumber: string;
  /** undefined while loading, null when this phone has no visit at the table. */
  readonly visitTableNumber: string | null | undefined;
  readonly dinerToken: string | null;
  readonly tableStillOccupied: (tableNumber: string) => boolean;
  readonly isAr: boolean;
  readonly persistActiveTable: (tableNumber: string) => void;
  readonly persistTableDinerToken: (tableNumber: string, token: string | null) => void;
}) {
  const {
    activeTableNumber,
    visitTableNumber,
    dinerToken,
    tableStillOccupied,
    isAr,
    persistActiveTable,
    persistTableDinerToken,
  } = params;
  useEffect(() => {
    if (!activeTableNumber || visitTableNumber === undefined || visitTableNumber === activeTableNumber) {
      return;
    }
    const fromTable = activeTableNumber;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) {
        return;
      }
      if (visitTableNumber === null) {
        toast.add({ type: "info", ...visitEndedCopy(fromTable, tableStillOccupied(fromTable), isAr) });
      } else {
        persistTableDinerToken(visitTableNumber, dinerToken);
        toast.add({
          type: "info",
          title: isAr
            ? `فريقنا نقلكم لترابيزة T${visitTableNumber}`
            : `Our team moved you to Table T${visitTableNumber}`,
          description: isAr ? "السلة والطلبات معاكم زي ما هي." : "Your bag and orders came with you.",
        });
      }
      persistTableDinerToken(fromTable, null);
      persistActiveTable(visitTableNumber ?? "");
    });
    return () => {
      cancelled = true;
    };
  }, [activeTableNumber, dinerToken, isAr, persistActiveTable, persistTableDinerToken, tableStillOccupied, visitTableNumber]);
}
