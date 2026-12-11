/** Result of a staff force-close; sessionChanged means the dialog was stale. */
export interface ForceCloseResult {
  readonly ok: boolean;
  readonly sessionChanged?: boolean;
}
