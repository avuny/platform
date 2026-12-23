import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { hasSession, initialRouteForSession } from "../lib/session";

// Thin boot guard: hydrate the SecureStore session (this also
// populates the api mutator's sync token cache via readAccessToken)
// and route by presence only. Renders nothing while restoring so
// neither shell flashes; token validity is proven by the api on
// first use, not guessed here.
export default function Index() {
  const [route, setRoute] = useState<"/(tabs)" | "/sign-in" | null>(null);

  useEffect(() => {
    let live = true;
    void hasSession().then((present) => {
      if (live) setRoute(initialRouteForSession(present));
    });
    return () => {
      live = false;
    };
  }, []);

  if (route === null) return null;
  return <Redirect href={route} />;
}
