import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Export-parity contract (issue #168): every mirrored primitive
// exports the same names as its web-ui counterpart, except the
// divergences named here and in MIGRATION.md ("Export divergences").
// Adding or removing an export on either side without updating both
// turns this red; mirroring a web-only export removes its entry.
//
// Web-only exports are ABANDON (used-only): no books app consumer of
// these subcomponents exists, so they mirror only when a mobile
// consumer proves need. Mobile-only exports are RNR-pattern keeps:
// text-variant helpers the native text-context pattern needs
// (buttonTextVariants is consumed by alert-dialog in-package) and
// the RN select primitive's Option type.
const webOnly: Record<string, string[]> = {
  alert: ["AlertAction"],
  "alert-dialog": ["AlertDialogMedia"],
  avatar: ["AvatarBadge", "AvatarGroup", "AvatarGroupCount"],
  card: ["CardAction"],
  popover: ["PopoverDescription", "PopoverHeader", "PopoverTitle"],
  tabs: ["tabsListVariants"],
  tooltip: ["TooltipProvider"],
};
const mobileOnly: Record<string, string[]> = {
  badge: ["BadgeProps", "badgeTextVariants"],
  button: ["ButtonProps", "buttonTextVariants"],
  select: ["Option"],
};

const mirrored = [
  "alert", "alert-dialog", "avatar", "badge", "button", "card",
  "checkbox", "dialog", "dropdown-menu", "input", "label", "popover",
  "select", "separator", "skeleton", "switch", "tabs", "textarea",
  "tooltip",
];

function exportsOf(path: string): string[] {
  const src = readFileSync(path, "utf8");
  const names = new Set<string>();
  for (const m of src.matchAll(
    /export\s+(?:function|const|class|type|interface)\s+([A-Za-z0-9_]+)/g,
  )) {
    names.add(m[1]);
  }
  for (const m of src.matchAll(/export\s+(?:type\s+)?\{([^}]+)\}/g)) {
    for (const part of m[1].split(",")) {
      const name = part.trim().replace(/^type\s+/, "");
      if (name) names.add(name.split(/\s+as\s+/).pop() as string);
    }
  }
  return [...names].sort();
}

describe("mobile-ui export parity with web-ui", () => {
  it("differs only by the named divergences", () => {
    for (const name of mirrored) {
      const web = exportsOf(
        join(__dirname, "..", "..", "..", "web-ui", "src", "components", `${name}.tsx`),
      );
      const mobile = exportsOf(join(__dirname, `${name}.tsx`));
      expect(
        web.filter((n) => !mobile.includes(n)),
        `${name} web-only`,
      ).toEqual([...(webOnly[name] ?? [])].sort());
      expect(
        mobile.filter((n) => !web.includes(n)),
        `${name} mobile-only`,
      ).toEqual([...(mobileOnly[name] ?? [])].sort());
    }
  });

  it("names every divergence in MIGRATION.md", () => {
    const migration = readFileSync(
      join(__dirname, "..", "..", "MIGRATION.md"),
      "utf8",
    );
    for (const names of [...Object.values(webOnly), ...Object.values(mobileOnly)]) {
      for (const name of names) {
        expect(migration, name).toContain(`\`${name}\``);
      }
    }
  });
});
