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
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProviders>
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
        </Stack>
      </AppProviders>
    </SafeAreaProvider>
  );
}
