// Headless form wiring (issue #50 kit train). The pure
// error-mapping half lives in ./form-errors (no React imports);
// this module adds the react-hook-form hook on top and re-exports
// the mapping so existing `./form` imports keep working.
import {
  get,
  useForm,
  type DefaultValues,
  type FieldPath,
  type FieldValues,
  type Resolver,
} from "react-hook-form";
import { mapApiErrorToForm } from "./form-errors.js";

export * from "./form-errors.js";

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
