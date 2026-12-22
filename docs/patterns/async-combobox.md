# Pattern: async combobox (entity picker)

Use when a form picks an existing entity whose list can grow
(role, customer, product, category): searchable, infinite-scroll,
optional select-or-create. Short fixed lists (< ~20) use a plain
select. Multi-select is not built; say so, never fake it.

Invariant: each new entity adds **one endpoint, one hook, one
field**. Editing shared pieces for one module = stop and reconsider.

## Shared pieces (reuse, never copy)

| Piece | Home | Gives |
|---|---|---|
| `OptionListQuerySchema`, `OptionListResponseSchema`, `OptionDtoSchema` | contracts | `search/cursor/limit` in, `{ items: {id,name}[], nextCursor }` out |
| `decodeCursor`, `toCursorPage` | server utils | keyset cursor, fetch limit+1 |
| `useCursorOptions` | features shared | debounce, infinite query, lazy fetch |
| `useCreateOption` | features shared | create-new -> dialog |
| `useAsyncComboboxCopy` | features shared | loading/empty/error copy |
| `AsyncComboboxField` | ui blocks/form | field; native same props, sheet + list |

Missing piece: say so and stop; mirror the first landed reference
module instead of writing a one-off.

## Decide first

What `name` is + sort order (unique: end with `id`); visible rows =
the module list condition (tenant, system+custom, archived);
permission guard (`read:<entity>`); create-new needed, and its
permission/plan gate.

## Steps

1. Server: repository `listOptions` beside `list`, same visibility
   conditions, keyset comparison matching `ORDER BY` exactly,
   `limit + 1`. Service decodes cursor (bad/stale cursor restarts
   page one, no new error code), returns `{ items, nextCursor }`.
   Route path `/<entity>-options` (never `/<entities>/options` — an
   earlier `/{id}` route would capture it), Hono OpenAPI like books.
2. Feature hook in `<module>-api.ts` wrapping `useCursorOptions`
   with the generated query key; mutations invalidate that key
   prefix. Cross-module picker hook is the named exception to
   private api hooks.
3. Controller composes source + copy + optional create action
   (permission-gated) + `initialOption` for edit forms.
4. Screen renders `AsyncComboboxField`; page owns the create dialog
   whose `onSuccess` receives the created entity so the new row
   ends selected. Strings: only `form.<entity>.createNew` is new.

## Easy to get wrong

Never send `search: ""`; query `limit + 1`; return only
`{ id, name }`; extra filters go in schema, repository, fetch and
query key together; edit forms need `initialOption` or the label is
blank until opened; don't fetch on mount (lazy on first open); form
values are plain id strings, never option objects. Cursor holds
every `ORDER BY` value in order; grouped/case-insensitive sorts put
the group/`lower(name)` expression in the cursor too. 100k+ rows:
trigram index on name.

## Done checklist

Client hook + query key exist; visibility matches `list`; sort ends
with `id`; `nextCursor` null on last page; signal passed, empty
search omitted; create hidden without permission, new row selected;
en+ar; manual: open/type/clear/scroll/pick/create/edit-label,
archived absent.
