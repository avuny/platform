/**
 * AttachmentStore: where the bytes of uploaded files live.
 * Ported from books `apps/server/src/api/modules/attachment/attachment-store.ts`
 * (owner decision D-19 there): the store is a port, storage is an
 * adapter a product wires. Files are private: read only through the
 * product API after a permission check.
 *
 * Only the books-used universal surface lives here: the port, the id
 * guard, and the in-memory adapter. The books Postgres chunked
 * adapter needs a product db schema, so it is product wiring
 * (D-0006 shape), not core. Routes/service/targets/archive/retention
 * are ERP product surface.
 */
export interface AttachmentStore {
  /** Stores the bytes of one attachment. Putting an id that already exists replaces it. */
  put(orgId: string, attachmentId: string, bytes: Uint8Array): Promise<void>
  /** The bytes, or null when the attachment has none. */
  get(orgId: string, attachmentId: string): Promise<Uint8Array | null>
  /** Removes the bytes. Succeeds when they are already gone. */
  delete(orgId: string, attachmentId: string): Promise<void>
  /** Removes the bytes of many attachments of one organization. Succeeds for ids already gone. */
  deleteMany(orgId: string, attachmentIds: readonly string[]): Promise<void>
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/

/** Org/attachment ids become store keys; refuse anything unsafe. */
export function checkAttachmentIds(orgId: string, attachmentId: string): void {
  if (!SAFE_ID.test(orgId) || !SAFE_ID.test(attachmentId))
    throw new Error("Unsafe id for an attachment store key")
}

/** In-memory store for tests. Keys are org first, like a bucket prefix. */
export function createMemoryAttachmentStore(): AttachmentStore & {
  size(): number
} {
  const m = new Map<string, Uint8Array>()
  const key = (orgId: string, id: string) => `attachments/${orgId}/${id}`
  return {
    async put(orgId, id, bytes) {
      checkAttachmentIds(orgId, id)
      m.set(key(orgId, id), new Uint8Array(bytes))
    },
    async get(orgId, id) {
      checkAttachmentIds(orgId, id)
      const v = m.get(key(orgId, id))
      return v ? new Uint8Array(v) : null
    },
    async delete(orgId, id) {
      checkAttachmentIds(orgId, id)
      m.delete(key(orgId, id))
    },
    async deleteMany(orgId, ids) {
      for (const id of ids) {
        checkAttachmentIds(orgId, id)
        m.delete(key(orgId, id))
      }
    },
    size: () => m.size,
  }
}
