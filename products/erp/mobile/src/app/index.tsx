import { Redirect } from "expo-router";

// Thin route: no session exists until #26 lands, so the host opens
// on the auth shell. Guard logic moves here once session restore
// is real.
export default function Index() {
  return <Redirect href="/sign-in" />;
}
