import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./global.css";
import { initI18n } from "./i18n/index.js";
import { languageStorageKey, resolveStoredLocale } from "./lib/language.js";
import { AppProviders } from "./providers/index.js";
import { routeTree } from "./routeTree.gen.js";

// Provider order: query -> language/dir -> theme -> selected-org -> router.
// Query defaults are the books-proven tiers (frontend-standards §2);
// router preloads on intent (§3.10).
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

initI18n(resolveStoredLocale(localStorage.getItem(languageStorageKey)));

const router = createRouter({
  routeTree,
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Missing #root element");
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>
    </QueryClientProvider>
  </StrictMode>,
);
