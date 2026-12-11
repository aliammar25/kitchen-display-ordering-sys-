/** Copyright (c) 2026 Ahmed Hesham. All rights reserved. Shared for DEPI internship evaluation only. Not licensed for reuse. See LICENSE. Browser entrypoint (loaded by index.html). */
import "./index.css";
import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { AppProviders } from "@/app/providers";
import {
  installClientErrorMonitor,
  reportClientError,
} from "@/lib/error-monitor";

installClientErrorMonitor();

interface RootErrorBoundaryState {
  readonly hasError: boolean;
}

class RootErrorBoundary extends Component<
  { readonly children: ReactNode },
  RootErrorBoundaryState
> {
  override state: RootErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RootErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error) {
    void reportClientError(error, { kind: "boundary" });
  }

  override render() {
    if (this.state.hasError) {
      const isAr =
        typeof document !== "undefined" &&
        document.documentElement.lang === "ar";
      return (
        <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-6 text-center text-foreground">
          <h1 className="text-xl font-bold tracking-tight">
            {isAr ? "حدث خطأ غير متوقع" : "Something went wrong"}
          </h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            {isAr
              ? "حصلت مشكلة مؤقتة أثناء تحميل الصفحة. أعد التحميل للمتابعة."
              : "A temporary issue prevented the page from loading. Reload to continue."}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
          >
            {isAr ? "إعادة التحميل" : "Reload page"}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.querySelector("#root");
if (!rootElement) {
  throw new Error("Root mount element #root was not found.");
}

createRoot(rootElement).render(
  <StrictMode>
    <RootErrorBoundary>
      <AppProviders />
    </RootErrorBoundary>
  </StrictMode>,
);
