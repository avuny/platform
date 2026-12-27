import "../../global.css";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppProviders } from "../lib/providers";

// Root layout: SafeAreaProvider outermost (surfaces/mobile: root
// carries it, so screens get device insets under Android
// edge-to-edge), then providers (query -> i18n -> theme), then the
// route stack. Auth is a route group, not a provider concern. The
// portal host lands with the first dialog/select block that needs
// it; the sign-in block renders none.
//
// The stack declares no named screens: `(auth)` and `(tabs)` are route
// groups with no `_layout.tsx` of their own, so naming them here produced
// "No route named "(auth)" exists in nested children" and rendered a blank
// root. The stack discovers its routes itself.
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProviders>
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false }} />
      </AppProviders>
    </SafeAreaProvider>
  );
}
