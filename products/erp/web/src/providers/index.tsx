import { SelectedOrganizationContextProvider } from "@avuny/web-ui/providers/selected-org-provider";
import { UiLabelsProvider } from "@avuny/web-ui/providers/ui-labels-provider";
import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LanguageProvider } from "./language-provider.js";
import { ThemeProvider } from "./theme-provider.js";

export { LanguageProvider, useLanguage } from "./language-provider.js";
export { ThemeProvider, useTheme } from "./theme-provider.js";

// Books UiLabelsBridge equivalent: primitives that render their own
// chrome (sheet close, mobile sidebar dialog, sidebar toggle) take
// accessible names from here, translated host-side; web-ui itself
// carries no i18n hook.
const UiLabelsBridge = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation();
  return (
    <UiLabelsProvider
      closeLabel={t("shell.close")}
      sidebarTitle={t("shell.sidebarTitle")}
      sidebarDescription={t("shell.sidebarDescription")}
      toggleSidebarLabel={t("shell.toggleSidebar")}
    >
      {children}
    </UiLabelsProvider>
  );
};

// Provider order inside the app shell: language/dir -> theme ->
// ui-labels -> selected-org. main.tsx wraps this in the query
// provider and renders the router inside it: query -> language/dir
// -> theme -> selected-org -> router (frontend-standards §2).
// Selected-org holds only the selected id (cookie); no org data is
// invented here, membership data waits on contracts/auth (#324).
export const AppProviders = ({ children }: { children: ReactNode }) => (
  <LanguageProvider>
    <ThemeProvider>
      <UiLabelsBridge>
        <SelectedOrganizationContextProvider>
          {children}
        </SelectedOrganizationContextProvider>
      </UiLabelsBridge>
    </ThemeProvider>
  </LanguageProvider>
);
