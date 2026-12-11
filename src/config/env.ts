/** Reads frontend environment variables to decide where data comes from. */
export type BackendProviderId = "convex" | "local";

export interface BackendRuntimeConfig {
  readonly provider: BackendProviderId;
  readonly isRemoteActive: boolean;
  readonly remoteUrl: string;
}

function readConfiguredProviderRaw(): string {
  if (typeof import.meta.env.VITE_BACKEND_PROVIDER === "string") {
    const value = import.meta.env.VITE_BACKEND_PROVIDER.trim().toLowerCase();
    if (value.length > 0) {
      return value;
    }
  }
  if (typeof import.meta.env.VITE_DATA_MODE === "string") {
    return import.meta.env.VITE_DATA_MODE.trim().toLowerCase();
  }
  return "";
}

function readConvexUrl(): string {
  return typeof import.meta.env.VITE_CONVEX_URL === "string"
    ? import.meta.env.VITE_CONVEX_URL.trim()
    : "";
}

export function getActiveBackendProvider(): BackendProviderId {
  const configured = readConfiguredProviderRaw();
  const convexUrl = readConvexUrl();
  if (configured === "local") {
    return "local";
  }
  if (configured === "" || configured === "convex") {
    return convexUrl.length > 0 ? "convex" : "local";
  }
  return "local";
}

export function getBackendRuntimeConfig(): BackendRuntimeConfig {
  const provider = getActiveBackendProvider();
  const remoteUrl = provider === "convex" ? readConvexUrl() : "";
  return {
    provider,
    isRemoteActive: provider !== "local" && remoteUrl.length > 0,
    remoteUrl,
  };
}
