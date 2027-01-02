import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Issue #450 (named owner leg of #447 criterion 4): the disabled
 * Button must not dim the whole control with opacity — that halves
 * the label's effective contrast over the page background in every
 * variant (washed-out disabled submit label in all four #440
 * EN/AR x dark/light capture cells). The disabled treatment is a
 * muted surface with a muted-foreground label, a token pair the
 * board contrast guard already holds to WCAG AA in both schemes
 * (src/board/board-contrast.test.ts). Books carries the same
 * `disabled:opacity-50` defect; this is the named divergence fixing
 * the known gap, recorded in MIGRATION.md.
 */
// Comments may name the old class; only code is guarded.
const src = readFileSync(join(__dirname, "button.tsx"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\/\/.*$/gm, "");

describe("disabled button contrast (#450)", () => {
  it("never dims the whole button with opacity", () => {
    expect(src).not.toMatch(/opacity-\d+/);
  });

  it("disabled surface is muted with a muted-foreground label", () => {
    expect(src).toContain("bg-muted");
    expect(src).toContain("text-muted-foreground");
  });

  it("link variant stays surface-less when disabled", () => {
    // The muted surface must be conditional on a non-link variant;
    // a disabled link is muted text only.
    expect(src).toMatch(/variant !== "link"/);
  });

  it("sign-up/sign-in submit labels inherit the Button text context", () => {
    // Gate cure at fb657a95 (comment 8297830689): an explicit
    // text-primary-foreground on the submit label Text wins over the
    // Button's disabled text-muted-foreground context (Text merges
    // its className after the context), leaving ~1.1:1 on the muted
    // surface. The label colour must come from the context alone:
    // primary-foreground enabled, muted-foreground disabled.
    for (const block of ["sign-up.tsx", "sign-in.tsx"]) {
      const blockSrc = readFileSync(
        join(__dirname, "..", "blocks", block),
        "utf8"
      )
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(blockSrc, block).not.toContain("text-primary-foreground");
    }
  });
});
