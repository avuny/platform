import { describe, expect, it } from "vitest"
import { createMemoryAttachmentStore } from "./attachment-store.js"

describe("memory attachment store (books port semantics)", () => {
  it("put/get round-trips a copy; replace overwrites; missing is null", async () => {
    const store = createMemoryAttachmentStore()
    const bytes = new Uint8Array([1, 2, 3])
    await store.put("org-1", "att-1", bytes)
    bytes[0] = 99
    expect(await store.get("org-1", "att-1")).toEqual(new Uint8Array([1, 2, 3]))
    await store.put("org-1", "att-1", new Uint8Array([7]))
    expect(await store.get("org-1", "att-1")).toEqual(new Uint8Array([7]))
    expect(await store.get("org-1", "missing")).toBeNull()
    expect(await store.get("org-2", "att-1")).toBeNull()
  })

  it("delete/deleteMany are idempotent and org-scoped", async () => {
    const store = createMemoryAttachmentStore()
    await store.put("org-1", "a", new Uint8Array([1]))
    await store.put("org-1", "b", new Uint8Array([2]))
    await store.put("org-2", "a", new Uint8Array([3]))
    await store.delete("org-1", "a")
    await store.delete("org-1", "a")
    await store.deleteMany("org-1", ["b", "gone"])
    expect(store.size()).toBe(1)
    expect(await store.get("org-2", "a")).toEqual(new Uint8Array([3]))
  })

  it("unsafe ids throw", async () => {
    const store = createMemoryAttachmentStore()
    await expect(store.put("../org", "a", new Uint8Array())).rejects.toThrow(
      /Unsafe id/
    )
    await expect(store.get("org-1", "a/b")).rejects.toThrow(/Unsafe id/)
    await expect(store.deleteMany("org-1", ["ok", ""])).rejects.toThrow(
      /Unsafe id/
    )
  })
})
