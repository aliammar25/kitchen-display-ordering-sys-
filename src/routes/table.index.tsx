/** Main Dine-In Table route (`/table`, optionally `/table?table=4&pin=1234`). */
import { createFileRoute } from "@tanstack/react-router";
import { TableShellView } from "@/features/table/TableShellView";

interface TableIndexSearch {
  readonly table?: string;
  readonly pin?: string;
}

interface RawTableSearchInput {
  readonly table?: unknown;
  readonly pin?: unknown;
}

function TableIndexPage() {
  const search = Route.useSearch();
  return (
    <TableShellView initialTable={search.table} initialPin={search.pin} />
  );
}

export const Route = createFileRoute("/table/")({
  validateSearch: (raw: RawTableSearchInput): TableIndexSearch => ({
    table: typeof raw.table === "string" ? raw.table : undefined,
    pin: typeof raw.pin === "string" ? raw.pin : undefined,
  }),
  component: TableIndexPage,
});
