/** Root data-layer provider that switches between live Convex and offline demo mode. */
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  getBackendRuntimeConfig,
  type BackendProviderId,
} from "@/config/env";
import { ConvexClientProvider } from "@/data/api/convex/client";
import { RemoteDishReviewSummariesProvider } from "@/data/api/hooks";
import { createLocalFallbackRepository } from "@/data/offline/local-fallback-store";
import type { KraveRepository } from "@/data/offline/local-fallback-store";

export interface BackendModeState {
  readonly provider: BackendProviderId;
  readonly isRemoteActive: boolean;
  readonly remoteUrl: string;
  readonly isRealtimeDisconnected: boolean;
}

interface BackendContextValue extends BackendModeState {
  readonly repository: KraveRepository;
}

const BackendContext = createContext<BackendContextValue | null>(null);
const FALLBACK_REPOSITORY = createLocalFallbackRepository();

const DEFAULT_BACKEND_MODE: BackendModeState = {
  provider: "local",
  isRemoteActive: false,
  remoteUrl: "",
  isRealtimeDisconnected: false,
};

export function ApiProvider({
  children,
}: {
  readonly children: ReactNode;
}) {
  const runtime = useMemo(() => getBackendRuntimeConfig(), []);
  const [isRealtimeDisconnected, setIsRealtimeDisconnected] = useState(false);

  const value = useMemo<BackendContextValue>(
    () => ({
      repository: FALLBACK_REPOSITORY,
      provider: runtime.provider,
      isRemoteActive: runtime.isRemoteActive,
      remoteUrl: runtime.remoteUrl,
      isRealtimeDisconnected,
    }),
    [runtime, isRealtimeDisconnected],
  );

  if (runtime.isRemoteActive && runtime.provider === "convex") {
    return (
      <ConvexClientProvider
        url={runtime.remoteUrl}
        onDisconnectChange={setIsRealtimeDisconnected}
      >
        <BackendContext.Provider value={value}>
          <RemoteDishReviewSummariesProvider>
            {children}
          </RemoteDishReviewSummariesProvider>
        </BackendContext.Provider>
      </ConvexClientProvider>
    );
  }

  return (
    <BackendContext.Provider value={value}>{children}</BackendContext.Provider>
  );
}

export function useKraveRepository(): KraveRepository {
  const context = useContext(BackendContext);
  if (!context) {
    return FALLBACK_REPOSITORY;
  }
  return context.repository;
}

export function useBackendMode(): BackendModeState {
  const context = useContext(BackendContext);
  return context ?? DEFAULT_BACKEND_MODE;
}
