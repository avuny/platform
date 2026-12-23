import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useEffect, useRef, useState } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { InputField } from "@avuny/web-ui/blocks/form/fields/input-field";
import { FormShell } from "@avuny/web-ui/blocks/form/form-shell";
import { SubmitButton } from "@avuny/web-ui/blocks/form/submit-button";
import { signIn } from "./auth-api.js";
import { mapSignInError } from "./map-server-errors.js";
import {
  passwordMinLength,
  signInSchema,
  type SignInValues,
} from "./sign-in-schema.js";

// Email-only sign-in shell (D-AUTH-06). Inline errors first; toast
// is reserved for session/auth exceptional events. Markup comes
// from @avuny/web-ui blocks only (#36 integration after #35 merged
// in PR #60); primitives stay inside web-ui, no host-local reusable
// components. Schema/server messages are i18n keys (contracts carry
// keys only), translated here before the blocks render them, since
// InputField displays fieldState.error.message verbatim.
export const SignInForm = ({
  onSignedIn,
}: {
  onSignedIn: () => void;
}) => {
  const { t } = useTranslation();
  const [formErrorKey, setFormErrorKey] = useState<string | null>(null);

  const translateRef = useRef(t);
  useEffect(() => {
    translateRef.current = t;
  }, [t]);
  const translate = (key: string | undefined): string | undefined =>
    key ? translateRef.current(key, { min: passwordMinLength }) : undefined;

  const resolver: Resolver<SignInValues> = async (values, context, options) => {
    const baseResolver = standardSchemaResolver(
      signInSchema,
    ) as Resolver<SignInValues>;
    const result = await baseResolver(
      values,
      context,
      options,
    );
    const errors = Object.fromEntries(
      Object.entries(result.errors).map(([field, error]) => [
        field,
        error && "message" in error
          ? { ...error, message: translate(error.message as string) }
          : error,
      ]),
    );
    return { ...result, errors } as typeof result;
  };

  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm<SignInValues>({
    resolver,
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormErrorKey(null);
    const result = await signIn(values);
    if (result.ok) {
      onSignedIn();
      return;
    }
    const mapped = mapSignInError(result);
    for (const [field, key] of Object.entries(mapped.fieldErrors)) {
      setError(field as keyof SignInValues, { message: translate(key) });
    }
    setFormErrorKey(mapped.formErrorKey);
  });

  return (
    <FormShell
      title={t("auth.signInTitle")}
      description={t("auth.signInBody")}
      errorMessage={formErrorKey ? t(formErrorKey) : null}
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <InputField
          control={control}
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          // Email identifiers are LTR data inside an RTL page; the
          // block has no dir prop yet (named gap for web-ui), so the
          // direction is set on the input element only, label stays
          // in page direction.
          className="[&_input]:[direction:ltr]"
          copy={{
            label: t("auth.email"),
            placeholder: t("auth.emailPlaceholder"),
            required: true,
          }}
        />
        <InputField
          control={control}
          name="password"
          type="password"
          autoComplete="current-password"
          copy={{ label: t("auth.password"), required: true }}
        />
        <SubmitButton
          loading={isSubmitting}
          label={t("auth.submit")}
          loadingLabel={t("auth.submitting")}
        />
      </form>
    </FormShell>
  );
};
