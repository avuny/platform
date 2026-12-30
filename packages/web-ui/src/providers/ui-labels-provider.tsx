import { createContext, useContext, useMemo, type ReactNode } from "react"

/**
 * Accessible names for controls that the shared primitives render on their
 * own (#1208, #371). `packages/ui` has no i18n hook, so an app passes the
 * strings for its current locale here.
 *
 * Sidebar labels have no English fallback (frontend copy rule: copy arrives
 * via props, no English defaults): a host rendering a sidebar must supply
 * all three through this provider. The provider type enforces
 * all-or-none, so a partial set cannot silently fall back. Without them
 * the sidebar names are empty, never English. `closeLabel` keeps its
 * pre-#371 behaviour so dialog/sheet-only hosts are unchanged.
 */
export interface UiLabels {
  /** Accessible name of the icon-only close button on dialogs and sheets. */
  closeLabel: string
  /** Title of the mobile sidebar dialog. Required with a sidebar. */
  sidebarTitle: string
  /** Description of the mobile sidebar dialog. Required with a sidebar. */
  sidebarDescription: string
  /** Accessible name of the sidebar toggle trigger and rail. Required with a sidebar. */
  toggleSidebarLabel: string
}

type SidebarLabels = Pick<
  UiLabels,
  "sidebarTitle" | "sidebarDescription" | "toggleSidebarLabel"
>

const DEFAULT_UI_LABELS: UiLabels = {
  closeLabel: "Close",
  sidebarTitle: "",
  sidebarDescription: "",
  toggleSidebarLabel: "",
}

const UiLabelsContext = createContext<UiLabels>(DEFAULT_UI_LABELS)

export type UiLabelsProviderProps = {
  closeLabel?: string
  children: ReactNode
} & (SidebarLabels | Partial<Record<keyof SidebarLabels, never>>)

export function UiLabelsProvider(props: UiLabelsProviderProps) {
  const { closeLabel, children } = props
  const sidebarTitle = "sidebarTitle" in props ? props.sidebarTitle : undefined
  const sidebarDescription =
    "sidebarDescription" in props ? props.sidebarDescription : undefined
  const toggleSidebarLabel =
    "toggleSidebarLabel" in props ? props.toggleSidebarLabel : undefined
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
