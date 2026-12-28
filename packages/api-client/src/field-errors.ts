// Internal: prototype-safe field-error record writes, shared by
// ./errors (wire parsing) and ./form-errors (form mapping). Not a
// package export; the public shapes stay ApiFieldError records.
import type { ApiFieldError } from "./errors.js";

/**
 * Write a server-supplied field name as an own property. Direct
 * assignment (`record[field] = ...`) silently drops a field named
 * `__proto__` (it sets the prototype instead) and a truthiness read
 * (`record[field]`) then reports inherited members such as
 * `constructor` as already present. Field names are untrusted wire
 * data, so every field-error record is built through here and
 * deduped with `Object.hasOwn`.
 */
export function setFieldError(
  record: Record<string, ApiFieldError>,
  field: string,
  error: ApiFieldError,
): void {
  Object.defineProperty(record, field, {
    value: error,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}
