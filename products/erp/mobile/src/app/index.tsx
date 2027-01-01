import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { hasSession, initialRouteForSession } from "../lib/session";

// Thin boot guard: hydrate the SecureStore session (this also
// populates the api mutator's sync token cache via readAccessToken)
// and route by presence only. Renders nothing while restoring so
// neither shell flashes; token validity is proven by the api on
// first use, not guessed here.
// The hydration decision, exported so it can be tested directly. The catch
// is the whole point: a storage read that fails is not a session, and failing
// to the sign-in screen beats rendering a blank root forever, which is what
// the capture run saw before this guard existed. Deleting it would leave the
// capture cells as the only thing that noticed, so it is pinned by a test
// that imports this module rather than by a boolean passed in by hand.
export const routeAfterHydration = async (
  read: () => Promise<boolean>,
): Promise<"/(tabs)" | "/sign-in"> => {
  try {
    return initialRouteForSession(await read());
  } catch {
    return initialRouteForSession(false);
  }
};

export default function Index() {
  const [route, setRoute] = useState<"/(tabs)" | "/sign-in" | null>(null);

  useEffect(() => {
    let live = true;
    void routeAfterHydration(hasSession).then((next) => {
      if (live) setRoute(next);
    });
    return () => {
      live = false;
    };
  }, []);

  if (route === null) return null;
  return <Redirect href={route} />;
}
