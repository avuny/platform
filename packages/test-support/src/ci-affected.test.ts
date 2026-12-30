import { describe, expect, it } from "vitest"
import { assertResolvedPackages, resolveCiAffectedBase } from "./ci-affected.js"
import {
  formatCiAffectedResolution,
  parseCiAffectedEnv,
} from "./ci-affected-cli.js"

const CODE = ["packages/auth/src/session.ts"]
const DOCS = ["docs/versioning.md", "README.md"]
const BEFORE = "3bd95d5f0a1b2c3d4e5f60718293a4b5c6d7e8f9"

describe("resolveCiAffectedBase", () => {
  it("pull request resolves from origin/<base>", () => {
    expect(
      resolveCiAffectedBase({
        event: "pull_request",
        baseRef: "dev",
        files: CODE,
      }),
    ).toMatchObject({ mode: "filter", base: "origin/dev", filter: "...[origin/dev]" })
  })

  it("pull request without a base ref fails safe to full", () => {
    expect(
      resolveCiAffectedBase({ event: "pull_request", files: CODE }).mode,
    ).toBe("full")
  })

  it("dev push resolves from the event before-sha, never origin/dev", () => {
    // The defect: on a dev push HEAD is origin/dev, so the old
    // hard-coded ...[origin/dev] range was empty and resolved
    // 0 packages. The before-sha range covers the pushed commits.
    const resolution = resolveCiAffectedBase({
      event: "push",
      beforeSha: BEFORE,
      files: CODE,
    })
    expect(resolution).toMatchObject({
      mode: "filter",
      base: BEFORE,
      filter: `...[${BEFORE}]`,
    })
  })

  it("push without a before-sha falls back to HEAD^", () => {
    expect(
      resolveCiAffectedBase({ event: "push", files: CODE }),
    ).toMatchObject({ mode: "filter", base: "HEAD^" })
  })

  it("zero or malformed before-sha fails safe to full", () => {
    for (const beforeSha of [
      "0000000000000000000000000000000000000000",
      "not-a-sha",
      "origin/dev",
    ]) {
      expect(
        resolveCiAffectedBase({ event: "push", beforeSha, files: CODE }).mode,
        beforeSha,
      ).toBe("full")
    }
  })

  it("dispatch and schedule run the full suite", () => {
    for (const event of ["workflow_dispatch", "schedule"] as const) {
      expect(resolveCiAffectedBase({ event, files: CODE }).mode).toBe("full")
    }
  })
})

describe("assertResolvedPackages", () => {
  it("zero resolved on a code diff fails loud", () => {
    expect(() =>
      assertResolvedPackages({ files: CODE, resolvedCount: 0 }),
    ).toThrow(/selected 0 packages/)
  })

  it("zero resolved on an unknown diff fails loud", () => {
    expect(() =>
      assertResolvedPackages({ files: [], resolvedCount: 0 }),
    ).toThrow(/unknown diff/)
  })

  it("docs-only diff may resolve zero", () => {
    expect(() =>
      assertResolvedPackages({ files: DOCS, resolvedCount: 0 }),
    ).not.toThrow()
  })

  it("any positive resolution passes", () => {
    expect(() =>
      assertResolvedPackages({ files: CODE, resolvedCount: 3 }),
    ).not.toThrow()
    expect(() =>
      assertResolvedPackages({ files: [], resolvedCount: 1 }),
    ).not.toThrow()
  })
})

describe("ci-affected CLI adapter", () => {
  it("parses env + file list and renders shell-readable lines", () => {
    const input = parseCiAffectedEnv(
      { CI_AFFECTED_EVENT: "push", CI_AFFECTED_BEFORE: BEFORE },
      "packages/auth/src/session.ts\n\ndocs/notes.md\n",
    )
    expect(input).toMatchObject({ event: "push", beforeSha: BEFORE })
    expect(input.files).toEqual(["packages/auth/src/session.ts", "docs/notes.md"])
    expect(formatCiAffectedResolution(resolveCiAffectedBase(input))).toBe(
      "mode=filter\n" +
        `base=${BEFORE}\n` +
        `filter=...[${BEFORE}]\n` +
        "reason=push affected range from the event before-sha\n",
    )
  })

  it("renders full mode without a filter line", () => {
    const out = formatCiAffectedResolution(
      resolveCiAffectedBase({ event: "schedule", files: [] }),
    )
    expect(out).toContain("mode=full\n")
    expect(out).not.toContain("filter=")
  })

  it("rejects an unknown event", () => {
    expect(() => parseCiAffectedEnv({ CI_AFFECTED_EVENT: "merge" }, "")).toThrow(
      /CI_AFFECTED_EVENT/,
    )
  })
})
