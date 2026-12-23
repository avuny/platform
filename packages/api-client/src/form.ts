// Headless form wiring (issue #50 kit train). Books shape
// (packages/ui use-api-form): RHF + resolver + submit; server errors
// land on mapped fields, otherwise root.server; resetOnCode clears
// fields (e.g. INVALID_CREDENTIALS -> password). Named divergence:
// books mapped code -> localized text supplied by the caller; here
// errors carry messageKey only (D-0004) and the host i18n layer
// resolves text. Rendering belongs to web-ui/mobile-ui.
import {
  get,
  useForm,
  type DefaultValues,
  type FieldPath,
  type FieldValues,
  type Resolver,
} from "react-hook-form";
import { parseApiError, type ApiFieldError } from "./errors.js";

export interface FormErrorMapping {
  /** Field path -> server error for that field. */
  fieldErrors: Record<string, ApiFieldError>;
  /** Set when no field mapping applies; host resolves messageKey. */
  rootError?: ApiFieldError;
  /** Fields to reset to their defaults before errors are applied. */
  resetFields: string[];
}

export interface MapApiErrorOptions {
  /** API error code -> field that should show that error. */
  fieldErrorsByCode?: Record<string, string>;
  /** API error code -> fields to clear. */
  resetOnCode?: Record<string, string[]>;
  /** When given, server field errors for unknown fields go to root. */
  knownFields?: readonly string[];
}

/** Pure mapping of any thrown/wire error onto form error slots. */
export function mapApiErrorToForm(
  error: unknown,
  options: MapApiErrorOptions = {},
): FormErrorMapping {
  const apiError = parseApiError(error);
  const resetFields = options.resetOnCode?.[apiError.code] ?? [];
  const fieldErrors: Record<string, ApiFieldError> = {};
  let rootError: ApiFieldError | undefined;
  const known = options.knownFields
    ? new Set(options.knownFields)
    : undefined;
  for (const [field, fieldError] of Object.entries(
    apiError.fieldErrors ?? {},
  )) {
    if (known && !known.has(field)) {
      rootError ??= { code: apiError.code, messageKey: apiError.messageKey };
    } else {
      fieldErrors[field] = fieldError;
    }
  }
  const mappedField = options.fieldErrorsByCode?.[apiError.code];
  if (mappedField && !fieldErrors[mappedField]) {
    fieldErrors[mappedField] = {
      code: apiError.code,
      messageKey: apiError.messageKey,
    };
  }
  if (Object.keys(fieldErrors).length === 0) {
    rootError ??= { code: apiError.code, messageKey: apiError.messageKey };
  }
  return { fieldErrors, rootError, resetFields: [...resetFields] };
}

export interface UseApiFormOptions<T extends FieldValues, R> {
  /** e.g. zodResolver(SomeBodySchema) from contracts. */
  resolver: Resolver<T>;
  defaultValues: DefaultValues<T>;
  /** Calls the API and returns the unwrapped result. Throw on failure. */
  submit: (values: T) => Promise<R>;
  onSuccess: (result: R) => void;
  fieldErrorsByCode?: Partial<Record<string, FieldPath<T>>>;
  resetOnCode?: Partial<Record<string, FieldPath<T>[]>>;
}

/**
 * The one place that wires useForm + resolver + API submit + server
 * errors. Server errors land in errors.<field> when mapped (by code
 * or server fieldErrors), otherwise errors.root.server whose message
 * is the messageKey for the host to resolve.
 */
export function useApiForm<T extends FieldValues, R>(
  options: UseApiFormOptions<T, R>,
) {
  const form = useForm<T>({
    resolver: options.resolver,
    defaultValues: options.defaultValues,
  });
  const handleError = (error: unknown) => {
    const mapping = mapApiErrorToForm(error, {
      fieldErrorsByCode: options.fieldErrorsByCode as
        | Record<string, string>
        | undefined,
      resetOnCode: options.resetOnCode as
        | Record<string, string[]>
        | undefined,
    });
    // Reset before setError: resetField also clears that field's error.
    for (const name of mapping.resetFields) {
      form.resetField(name as FieldPath<T>);
      form.setValue(
        name as FieldPath<T>,
        get(options.defaultValues, name),
      );
    }
    for (const [field, fieldError] of Object.entries(mapping.fieldErrors)) {
      form.setError(
        field as FieldPath<T>,
        { type: "server", message: fieldError.messageKey ?? fieldError.code },
        { shouldFocus: true },
      );
    }
    if (mapping.rootError) {
      form.setError("root.server", {
        type: "server",
        message: mapping.rootError.messageKey ?? mapping.rootError.code,
      });
    }
  };
  const onSubmit = form.handleSubmit(async (values) => {
    let result: R;
    try {
      result = await options.submit(values);
    } catch (error) {
      handleError(error);
      return;
    }
    // Outside the try: a throwing onSuccess must not look like an API error.
    options.onSuccess(result);
  });
  return {
    form,
    onSubmit,
    isSubmitting: form.formState.isSubmitting,
    /** messageKey of the root server error, or null. Host resolves text. */
    errorMessageKey: form.formState.errors.root?.server?.message ?? null,
  };
}
