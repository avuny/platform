import { useRouter } from "expo-router";
import { SignUpScreen } from "../../features/auth-module/sign-up-screen";

// Thin route (glue only): the feature never navigates, the route
// decides. Success replaces to the root guard, which reads the
// persisted session and lands on the tabs shell (sign-in pattern).
export default function SignUpRoute() {
  const router = useRouter();
  return <SignUpScreen onSignedUp={() => router.replace("/")} />;
}
