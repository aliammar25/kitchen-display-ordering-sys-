/** Floor staff console (`/floor`): booking alerts, live tables, cleaning, and close actions. */
import { createFileRoute } from "@tanstack/react-router";
import { FloorFeedBridge } from "@/features/floor/FloorFeedBridge";
import { FloorWorkspace } from "@/features/floor/FloorWorkspace";
import { StaffGuard } from "@/features/staff/StaffGuard";

export const Route = createFileRoute("/floor")({
  component: FloorRoute,
});

function FloorRoute() {
  return (
    <StaffGuard allowedRoles={["floor", "cashier", "admin"]}>
      <FloorFeedBridge>
        {(feed) => <FloorWorkspace feed={feed} />}
      </FloorFeedBridge>
    </StaffGuard>
  );
}
