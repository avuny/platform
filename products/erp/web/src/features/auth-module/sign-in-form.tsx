import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useEffect, useRef } from "react";
import type { Resolver } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { ApiError } from "@avuny/api-client/errors";
import { useApiForm } from "@avuny/api-client/form";
import { InputField } from "@avuny/web-ui/blocks/form/fields/input-field";
import { FormShell } from "@avuny/web-ui/blocks/form/form-shell";
import { SubmitButton } from "@avuny/web-ui/blocks/form/submit-button";
import { signIn } from "./auth-api.js";
import {
  passwordMinLength,
  signInSchema,
  type SignInValues,
} from "./sign-in-schema.js";

// Email-only sign-in (D-AUTH-06). Form wiring is the headless kit
// (@avuny/api-client/form, #50): useApiForm owns submit + server
// error mapping, auth-api.ts owns the generated client. Markup
// comes from @avuny/web-ui blocks only; primitives stay inside
// web-ui, no host-local reusable components. Schema/server
// messages are i18n keys (contracts/kit carry keys only, D-0004),
// translated host-side before the blocks render them, since
// InputField displays fieldState.error.message verbatim. Inline
// errors first; toast is reserved for session exceptional events.
export const SignInForm = ({
  onSignedIn,
}: {
  onSignedIn: () => void;
}) => {
  const { t } = useTranslation();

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
    const result = await baseResolver(values, context, options);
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

  const { form, onSubmit, isSubmitting, errorMessageKey } =
    useApiForm<SignInValues, { ok: true }>({
      resolver,
      defaultValues: { email: "", password: "" },
      submit: async (values) => {
        const result = await signIn(values);
        if (result.ok) return result;
        // Kit contract: throw on failure; server field errors and
        // the root messageKey land via mapApiErrorToForm.
        throw new ApiError({
          code: result.code,
          messageKey: result.code,
          fieldErrors: Object.fromEntries(
            Object.entries(result.fieldErrors ?? {}).map(([field, key]) => [
              field,
              { code: key, messageKey: key },
            ]),
          ),
        });
      },
      onSuccess: () => onSignedIn(),
      resetOnCode: { "auth.invalidCredentials": ["password"] },
    });

  // Server field errors arrive as i18n keys; translate once before
  // InputField renders them verbatim (resolver errors already are).
  const fieldErrors = form.formState.errors;
  useEffect(() => {
    for (const field of ["email", "password"] as const) {
      const message = fieldErrors[field]?.message;
      if (message?.startsWith("auth.")) {
        form.setError(field, {
          type: "server",
          message: translate(message),
        });
      }
    }
  }, [fieldErrors, form]);

  return (
    <FormShell
      title={t("auth.signInTitle")}
      description={t("auth.signInBody")}
      errorMessage={
        errorMessageKey
          ? t(errorMessageKey, { min: passwordMinLength })
          : null
      }
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <InputField
          control={form.control}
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
          control={form.control}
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
