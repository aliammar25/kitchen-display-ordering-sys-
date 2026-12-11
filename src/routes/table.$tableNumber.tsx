/** QR-Scan Deep Link route (`/table/$tableNumber`, e.g. `/table/7?pin=4821`). */
import { createFileRoute } from "@tanstack/react-router";
import { TableShellView } from "@/features/table/TableShellView";

interface TableNumberSearch {
  readonly pin?: string;
}

interface RawTableNumberSearch {
  readonly pin?: unknown;
}

function TableNumberPage() {
  const { tableNumber } = Route.useParams();
  const search = Route.useSearch();
  return (
    <TableShellView
      key={`${tableNumber}-${search.pin ?? ""}`}
      initialTable={tableNumber}
      initialPin={search.pin}
    />
  );
}

export const Route = createFileRoute("/table/$tableNumber")({
  validateSearch: (raw: RawTableNumberSearch): TableNumberSearch => ({
    pin: typeof raw.pin === "string" ? raw.pin : undefined,
  }),
  component: TableNumberPage,
});
