import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { signIn } from "./auth-api.js";
import { mapSignInError } from "./map-server-errors.js";
import {
  passwordMinLength,
  signInSchema,
  type SignInValues,
} from "./sign-in-schema.js";

// Email-only sign-in shell (D-AUTH-06). Inline errors first; toast
// is reserved for session/auth exceptional events. No host-local
// reusable components: primitives come from @avuny/web-ui once #35
// merges (#36 integration); until then plain semantic elements with
// theme roles only, swapped at that integration.
export const SignInForm = ({
  onSignedIn,
}: {
  onSignedIn: () => void;
}) => {
  const { t } = useTranslation();
  const [formErrorKey, setFormErrorKey] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: standardSchemaResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  const translate = (key: string | undefined): string | undefined =>
    key ? t(key, { min: passwordMinLength }) : undefined;

  const onSubmit = handleSubmit(async (values) => {
    setFormErrorKey(null);
    const result = await signIn(values);
    if (result.ok) {
      onSignedIn();
      return;
    }
    const mapped = mapSignInError(result);
    for (const [field, key] of Object.entries(mapped.fieldErrors)) {
      setError(field as keyof SignInValues, { message: key });
    }
    setFormErrorKey(mapped.formErrorKey);
  });

  const inputClass =
    "w-full rounded-md border border-input bg-card px-3 py-2 text-start text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <div className="grid gap-1.5">
        <label htmlFor="sign-in-email" className="text-sm font-medium">
          {t("auth.email")}
        </label>
        <input
          id="sign-in-email"
          type="email"
          autoComplete="email"
          dir="ltr"
          placeholder={t("auth.emailPlaceholder")}
          aria-invalid={Boolean(errors.email)}
          className={inputClass}
          {...register("email")}
        />
        {errors.email ? (
          <p role="alert" className="text-sm text-destructive">
            {translate(errors.email.message)}
          </p>
        ) : null}
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="sign-in-password" className="text-sm font-medium">
          {t("auth.password")}
        </label>
        <input
          id="sign-in-password"
          type="password"
          autoComplete="current-password"
          aria-invalid={Boolean(errors.password)}
          className={inputClass}
          {...register("password")}
        />
        {errors.password ? (
          <p role="alert" className="text-sm text-destructive">
            {translate(errors.password.message)}
          </p>
        ) : null}
      </div>
      {formErrorKey ? (
        <p
          role="alert"
          className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          {t(formErrorKey)}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={isSubmitting}
        className="rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-60"
      >
        {isSubmitting ? t("auth.submitting") : t("auth.submit")}
      </button>
    </form>
  );
};
