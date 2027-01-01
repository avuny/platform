import { useRouter } from "expo-router";
import { SignInScreen } from "../../features/auth-module/sign-in-screen";

// Thin route (glue only): the feature never navigates, the route
// decides.
export default function SignInRoute() {
  const router = useRouter();
  return (
    <SignInScreen
      onSignedIn={() => router.replace("/")}
      onSignUp={() => router.push("/sign-up")}
    />
  );
}
