/** Main entry point for talking to the server (UI components import from here instead of Convex directly). */
export {
  ApiProvider,
  useBackendMode,
  useKraveRepository,
  type BackendModeState,
} from "@/data/api/ApiProvider";
export {
  getActiveBackendProvider,
  getBackendRuntimeConfig,
  type BackendProviderId,
  type BackendRuntimeConfig,
} from "@/config/env";
export {
  RemoteDishReviewSummariesProvider,
  useAdminBackend,
  useCashierBackend,
  useFloorBackend,
  useCheckoutReturnStatus,
  useDishReviewsBackend,
  useDishReviewSummariesMap,
  useKdsTicketsQuery,
  useKdsTicketStatusQuery,
  useOrderByTicketCode,
  usePaymentsBackend,
  useReservationManageBackend,
  useSlotAvailabilityBackend,
  useStaffReservationLookup,
  useCreateStaffReservation,
  useStoreBackend,
  useTableSeatChanges,
  type SlotAvailabilityQueryParams,
} from "@/data/api/hooks";
export type {
  SeatChangeResult,
  TableSeatChanges,
} from "@/data/api/convex/table-seat-actions";
export type { MoveTableResult } from "@/data/api/convex/tables-refs";
export type { SeatRef } from "@/data/api/convex/table-seat-refs";
export type { FloorDinerDoc } from "@/data/api/floor-diner";
export type {
  ActiveTableSessionDoc,
  AdminOrdersPayload,
  AuditLogEntry,
  CancelReservationByTokenResult,
  CashierOrdersPayload,
  CheckoutReturnStatusDoc,
  ClearingTableDoc,
  CreateReservationMutationResult,
  ExtendTableVisitResult,
  DishMutationPayload,
  DishReviewDoc,
  DishReviewListDoc,
  DishReviewSummaryDoc,
  FinalizeStripePaymentResult,
  FloorTableDoc,
  ManageReservationDoc,
  MemberDoc,
  MenuItemDoc,
  OrderDoc,
  OrderItemInput,
  OrderLookupAuth,
  ReservationDoc,
  SessionAuthMutationResult,
  SlotAvailabilityDoc,
  StaffMemberSummary,
  StaffTableAlertDoc,
  StaffReservationDoc,
  StripeInvoiceResult,
  StripePaymentIntentResult,
  UpdateReservationByTokenResult,
  UpdateReservationStatusResult,
  VerifyEmailCodeMutationResult,
} from "@/data/api/types";
