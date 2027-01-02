import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Issue #457 (follow-up from the #454 inspection): in the AR captures
 * the password placeholder rendered left-aligned inside the input
 * while its label was RTL, because Input/Textarea set no alignment
 * and platform defaults decided. Inline-start alignment must follow
 * the app direction mechanism (I18nManager, forced by the product
 * providers), with caller style winning over the default.
 */
// Comments may name the mechanism; only code is guarded.
function codeOf(name: string): string {
  return readFileSync(join(__dirname, `${name}.tsx`), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
}

describe.each(["input", "textarea"])("%s RTL alignment (#457)", (name) => {
  const src = codeOf(name);

  it("aligns to inline-start for both directions", () => {
    expect(src).toMatch(
      /textAlign:\s*I18nManager\.isRTL\s*\?\s*'right'\s*:\s*'left'/,
    );
  });

  it("caller style wins over the direction default", () => {
    // style is destructured out of props and merged after the
    // default, so an explicit caller textAlign is never overridden
    // and {...props} cannot reintroduce it ahead of the default.
    expect(src).toMatch(/\{\s*className,\s*style,/);
    expect(src).toMatch(
      /style=\{\[\{\s*textAlign:[^}]+\},\s*style\]\}/,
    );
  });
});
