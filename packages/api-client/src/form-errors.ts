// Pure form/messageKey error mapping (issue #116): no React, no
// react-hook-form, no host imports, so server code, tests and
// non-RHF hosts map API errors onto form slots the same way
// `useApiForm` (./form) does. Books shape (packages/ui
// use-api-form): server errors land on mapped fields, otherwise
// root; resetOnCode clears fields (e.g. INVALID_CREDENTIALS ->
// password). Named divergence from books, unchanged from #50:
// books mapped code -> localized text supplied by the caller; here
// errors carry messageKey only (D-0004) and the host i18n layer
// resolves text.
import { parseApiError, type ApiFieldError } from "./errors.js";
import { setFieldError } from "./field-errors.js";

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
      setFieldError(fieldErrors, field, fieldError);
    }
  }
  const mappedField = options.fieldErrorsByCode?.[apiError.code];
  if (mappedField && !Object.hasOwn(fieldErrors, mappedField)) {
    setFieldError(fieldErrors, mappedField, {
      code: apiError.code,
      messageKey: apiError.messageKey,
    });
  }
  if (Object.keys(fieldErrors).length === 0) {
    rootError ??= { code: apiError.code, messageKey: apiError.messageKey };
  }
  return { fieldErrors, rootError, resetFields: [...resetFields] };
}
