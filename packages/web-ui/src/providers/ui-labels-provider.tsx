import { createContext, useContext, useMemo, type ReactNode } from "react"

/**
 * Accessible names for controls that the shared primitives render on their
 * own (#1208, #371, #387). `packages/web-ui` has no i18n hook, so an app
 * passes the strings for its current locale here.
 *
 * No label has an English (or empty) fallback: copy arrives via props
 * (frontend copy rule). `closeLabel` is required of every host that
 * renders a dialog or sheet, and a host rendering a sidebar must also
 * supply all three sidebar labels. The provider type enforces the
 * sidebar set all-or-none, and the guarded hooks below throw a clear
 * error at render when the labels a primitive needs are absent, so a
 * forgotten provider fails loudly instead of producing empty or English
 * accessible names. Dialog-only usage stays separate: it needs only
 * `closeLabel`, never the sidebar set.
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

export type SidebarLabels = Pick<
  UiLabels,
  "sidebarTitle" | "sidebarDescription" | "toggleSidebarLabel"
>

interface UiLabelsContextValue {
  closeLabel: string
  sidebarLabels: SidebarLabels | null
}

const UiLabelsContext = createContext<UiLabelsContextValue | null>(null)

export type UiLabelsProviderProps = {
  closeLabel: string
  children: ReactNode
} & (SidebarLabels | Partial<Record<keyof SidebarLabels, never>>)

export function UiLabelsProvider(props: UiLabelsProviderProps) {
  const { closeLabel, children } = props
  const sidebarTitle = "sidebarTitle" in props ? props.sidebarTitle : undefined
  const sidebarDescription =
    "sidebarDescription" in props ? props.sidebarDescription : undefined
  const toggleSidebarLabel =
    "toggleSidebarLabel" in props ? props.toggleSidebarLabel : undefined
  const value = useMemo<UiLabelsContextValue>(
    () => ({
      closeLabel,
      sidebarLabels:
        sidebarTitle !== undefined &&
        sidebarDescription !== undefined &&
        toggleSidebarLabel !== undefined
          ? { sidebarTitle, sidebarDescription, toggleSidebarLabel }
          : null,
    }),
    [closeLabel, sidebarTitle, sidebarDescription, toggleSidebarLabel]
  )
  return (
    <UiLabelsContext.Provider value={value}>
      {children}
    </UiLabelsContext.Provider>
  )
}

function useUiLabelsContext(): UiLabelsContextValue {
  const value = useContext(UiLabelsContext)
  if (value === null) {
    throw new Error(
      "UiLabelsProvider is required: wrap the app (or story/test) in " +
        "<UiLabelsProvider closeLabel={...}> and supply the sidebar " +
        "labels too when rendering a sidebar. Labels have no English " +
        "or empty fallback (#387)."
    )
  }
  return value
}

/** Host-supplied close-button name; throws without a provider (#387). */
export function useCloseLabel(): string {
  const { closeLabel } = useUiLabelsContext()
  if (closeLabel.trim() === "") {
    throw new Error(
      "UiLabelsProvider closeLabel must be a non-empty host-supplied " +
        "string; there is no English fallback (#387)."
    )
  }
  return closeLabel
}

/**
 * Sidebar accessible names; throws when the provider is missing or the
 * three sidebar labels were not supplied (#387). Generic dialog-only
 * `closeLabel` usage does not go through this hook.
 */
export function useSidebarLabels(): SidebarLabels {
  const { sidebarLabels } = useUiLabelsContext()
  const missing =
    sidebarLabels === null
      ? ["sidebarTitle", "sidebarDescription", "toggleSidebarLabel"]
      : (
          Object.keys(sidebarLabels) as (keyof SidebarLabels)[]
        ).filter((key) => sidebarLabels[key].trim() === "")
  if (sidebarLabels === null || missing.length > 0) {
    throw new Error(
      "Sidebar labels are required: supply sidebarTitle, " +
        "sidebarDescription and toggleSidebarLabel (non-empty) through " +
        `UiLabelsProvider; missing: ${missing.join(", ")}. ` +
        "There is no English or empty fallback (#387)."
    )
  }
  return sidebarLabels
}
