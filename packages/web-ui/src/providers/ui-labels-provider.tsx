import { createContext, useContext, useMemo, type ReactNode } from "react"

/**
 * Accessible names for controls that the shared primitives render on their
 * own (#1208). `packages/ui` has no i18n hook, so an app passes the strings
 * for its current locale here. Without a provider the English default stays,
 * so apps that do not translate (and existing tests) behave as before.
 */
export interface UiLabels {
  /** Accessible name of the icon-only close button on dialogs and sheets. */
  closeLabel: string
  /** Title of the mobile sidebar dialog. */
  sidebarTitle: string
  /** Description of the mobile sidebar dialog. */
  sidebarDescription: string
  /** Accessible name of the sidebar toggle trigger and rail. */
  toggleSidebarLabel: string
}

const DEFAULT_UI_LABELS: UiLabels = {
  closeLabel: "Close",
  sidebarTitle: "Sidebar",
  sidebarDescription: "Displays the mobile sidebar.",
  toggleSidebarLabel: "Toggle Sidebar",
}

const UiLabelsContext = createContext<UiLabels>(DEFAULT_UI_LABELS)

export function UiLabelsProvider({
  closeLabel,
  sidebarTitle,
  sidebarDescription,
  toggleSidebarLabel,
  children,
}: Partial<UiLabels> & { children: ReactNode }) {
  const value = useMemo(
    () => ({
      closeLabel: closeLabel ?? DEFAULT_UI_LABELS.closeLabel,
      sidebarTitle: sidebarTitle ?? DEFAULT_UI_LABELS.sidebarTitle,
      sidebarDescription:
        sidebarDescription ?? DEFAULT_UI_LABELS.sidebarDescription,
      toggleSidebarLabel:
        toggleSidebarLabel ?? DEFAULT_UI_LABELS.toggleSidebarLabel,
    }),
    [closeLabel, sidebarTitle, sidebarDescription, toggleSidebarLabel]
  )
  return (
    <UiLabelsContext.Provider value={value}>
      {children}
    </UiLabelsContext.Provider>
  )
}

export function useUiLabels(): UiLabels {
  return useContext(UiLabelsContext)
}
