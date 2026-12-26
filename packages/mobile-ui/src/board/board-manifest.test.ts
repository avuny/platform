import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { boardManifest } from "./board-manifest";

// Coverage contract (issue #65): the native board manifest must
// carry an entry for every mirrored primitive, RNR-internal keep
// and block on disk, so a new component cannot land board-less.
// Removing any entry turns this red (inversion shown in PR #65
// evidence); adding a component without an entry does too.
const packageRoot = join(__dirname, "..", "..");

function namesIn(folder: string): string[] {
  return readdirSync(join(packageRoot, "src", folder))
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => f.replace(/\.tsx$/, ""))
    .sort();
}

describe("mobile-ui board manifest coverage", () => {
  it("covers exactly the components and blocks on disk", () => {
    const onDisk = [...namesIn("components"), ...namesIn("blocks")].sort();
    const inManifest = boardManifest.map((e) => e.id).sort();
    expect(inManifest).toEqual(onDisk);
  });

  it("points every entry at an existing source file", () => {
    for (const e of boardManifest) {
      expect(existsSync(join(packageRoot, e.source)), e.id).toBe(true);
    }
  });

  it("gives every entry states, both themes and labelled EN/AR copy", () => {
    for (const e of boardManifest) {
      expect(e.states.length, e.id).toBeGreaterThan(0);
      expect([...e.themes].sort(), e.id).toEqual(["dark", "light"]);
      const enKeys = Object.keys(e.copy.en).sort();
      const arKeys = Object.keys(e.copy.ar).sort();
      expect(arKeys, e.id).toEqual(enKeys);
      expect(enKeys.length, e.id).toBeGreaterThan(0);
      for (const key of enKeys) {
        expect(e.copy.en[key].trim(), `${e.id}.en.${key}`).not.toBe("");
        expect(e.copy.ar[key].trim(), `${e.id}.ar.${key}`).not.toBe("");
      }
    }
  });

  it("shows every button variant and size the source defines", () => {
    // components/button.tsx: variant default/secondary/outline/
    // ghost/destructive/link, size default/sm/lg/icon (board names
    // small/large), plus disabled. Named by the PR #90 review
    // (link/icon missing) — removing any state turns this red.
    const button = boardManifest.find((e) => e.id === "button");
    expect(button?.states).toEqual([
      "default",
      "secondary",
      "outline",
      "ghost",
      "destructive",
      "link",
      "disabled",
      "small",
      "large",
      "icon",
    ]);
  });

  it("shows every text variant and dropdown item variant the source defines", () => {
    // components/text.tsx textVariants: default/h1/h2/h3/h4/p/
    // blockquote/code/lead/large/small/muted — the manifest showed
    // only default/muted/large/small. components/dropdown-menu.tsx
    // item variant default/destructive — the manifest named no
    // destructive item. Variant audit over every component with a
    // variant prop (alert/badge/button already complete) found
    // these two gaps; removing any state turns this red.
    const text = boardManifest.find((e) => e.id === "text");
    expect(text?.states).toEqual([
      "default",
      "h1",
      "h2",
      "h3",
      "h4",
      "p",
      "blockquote",
      "code",
      "lead",
      "large",
      "small",
      "muted",
    ]);
    const dropdown = boardManifest.find((e) => e.id === "dropdown-menu");
    expect(dropdown?.states).toEqual([
      "closed",
      "open",
      "destructive-item",
      "disabled-item",
      "checkbox-item-checked",
      "checkbox-item-unchecked",
      "radio-item-selected",
      "radio-item-unselected",
      "sub-menu-open",
      "label-separator-shortcut",
    ]);
  });

  it("shows every compound menu/select/tab state the source exports", () => {
    // Compound-state audit at dev 70e73182 (issue #65 prep):
    // components/dropdown-menu.tsx exports CheckboxItem,
    // RadioItem/RadioGroup, Sub/SubTrigger/SubContent, Label,
    // Separator, Shortcut and disabled items — the manifest
    // showed none of them. components/select.tsx exports
    // Group/Label/Separator and disabled items; components/
    // tabs.tsx triggers take disabled. A native board built
    // from the old manifest would invent these states (and
    // their EN/AR copy) under capture pressure. Removing any
    // state turns this red.
    const select = boardManifest.find((e) => e.id === "select");
    expect(select?.states).toEqual([
      "closed",
      "open",
      "selected",
      "disabled",
      "disabled-item",
      "group-label-separator",
    ]);
    const tabs = boardManifest.find((e) => e.id === "tabs");
    expect(tabs?.states).toEqual([
      "first-active",
      "second-active",
      "disabled-trigger",
    ]);
  });

  it("shows the OTP focused-slot state the source renders natively", () => {
    // blocks/otp.tsx: focused state (useState) rings the active
    // slot border-ring/bg-accent on native — the manifest showed
    // empty/partial/complete/error/disabled only, so a native
    // board built from it would never photograph the focused
    // slot. Input/textarea focus rings are web-only
    // (Platform.select web), so they are not native board states.
    // Removing the focused state turns this red.
    const otp = boardManifest.find((e) => e.id === "otp");
    expect(otp?.states).toEqual([
      "empty",
      "partial",
      "complete",
      "focused",
      "error",
      "disabled",
    ]);
  });

  it("shows disabled polarity and no web-only invalid state natively", () => {
    // State-coverage audit at dev d075a7b5 (issue #65 ungated
    // slice, fleet post 8084048494): components/checkbox.tsx and
    // switch.tsx render checked/on + disabled distinctly
    // (bg-primary/border-primary under opacity-50) — the manifest
    // showed only one disabled polarity. components/input.tsx
    // and textarea.tsx put aria-invalid styling inside
    // Platform.select({ web }) only, so a native "invalid" cell
    // would photograph a state native does not render (same rule
    // as the OTP focused case above for focus rings); the web
    // board keeps invalid. Removing/adding any state turns red.
    const states = (id: string) =>
      boardManifest.find((e) => e.id === id)?.states;
    expect(states("checkbox")).toEqual([
      "unchecked",
      "checked",
      "disabled",
      "disabled-checked",
    ]);
    expect(states("switch")).toEqual(["off", "on", "disabled", "disabled-on"]);
    expect(states("input")).toEqual(["empty", "filled", "disabled"]);
    expect(states("textarea")).toEqual(["empty", "filled", "disabled"]);
  });

  it("keeps OTP slots ltr in AR and everything else rtl in AR", () => {
    for (const e of boardManifest) {
      expect(e.direction.en, e.id).toBe("ltr");
      expect(e.direction.ar, e.id).toBe(e.id === "otp" ? "ltr" : "rtl");
    }
  });
});
