/** Top-level React provider tree. */
import { RouterProvider } from "@tanstack/react-router";
import { LocaleDirectionProvider } from "@/app/locale-context";
import { router } from "@/app/router";
import { KraveStoreProvider } from "@/app/store/store-context";
import { Toaster } from "@/components/ui/toast";
import { ApiProvider } from "@/data/api";

export function AppProviders() {
  return (
      <LocaleDirectionProvider>
        <ApiProvider>
          <KraveStoreProvider>
            <RouterProvider router={router} />
            <Toaster />
          </KraveStoreProvider>
        </ApiProvider>
      </LocaleDirectionProvider>
  );
}
