import * as React from "react"

// Board-host shim (issue #65 web-rendered slice): the overlay
// primitives import FullWindowOverlay from react-native-screens,
// whose fabric entry pulls Flow-typed react-native internals that
// Rollup cannot parse. On web the components already select
// React.Fragment (Platform.OS !== "ios"), so this passthrough is
// never the rendered overlay — it only keeps the native module
// out of the web board bundle. No component or dependency change;
// native rendering stays gated on PR #179 + the EAS/device route.
export function FullWindowOverlay({
  children,
}: {
  children?: React.ReactNode
}) {
  return <>{children}</>
}
