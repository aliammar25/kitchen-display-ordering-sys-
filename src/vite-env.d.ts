/** Vite client types and app env declarations. */
declare global {
  const __APP_VERSION__: string;
  interface ImportMetaEnv {
    readonly VITE_BACKEND_PROVIDER?: string;
    readonly VITE_DATA_MODE?: string;
    readonly VITE_CONVEX_URL?: string;
    readonly VITE_STRIPE_PUBLISHABLE_KEY?: string;
    readonly VITE_GOOGLE_CLIENT_ID?: string;
    readonly VITE_TURNSTILE_SITE_KEY?: string;
    readonly VITE_SHOW_ROUTER_DEVTOOLS?: string;
  }
}

export {};
