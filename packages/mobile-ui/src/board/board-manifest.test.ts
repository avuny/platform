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

  it("classifies every entry kind exactly as the mirror inventory does", () => {
    // Manifest copy/state naming audit at dev b98cb6b6 (issue #65
    // ungated slice after PR #218 pressed): coverage pinned the
    // ids on disk, but kind was unguarded — flipping a primitive
    // to rnr-internal (same components/ folder, same source path)
    // stayed green while the board mislabelled what it renders.
    // components/mirror-inventory.test.ts names text/icon/
    // native-only-animated-view as the RNR-internal keeps; the
    // blocks are the two files under src/blocks. Any other
    // classification turns this red.
    const byKind = (kind: string) =>
      boardManifest
        .filter((e) => e.kind === kind)
        .map((e) => e.id)
        .sort();
    expect(byKind("rnr-internal")).toEqual([
      "icon",
      "native-only-animated-view",
      "text",
    ]);
    expect(byKind("block")).toEqual(["otp", "sign-in"]);
    expect(byKind("primitive")).toEqual([
      "alert",
      "alert-dialog",
      "avatar",
      "badge",
      "button",
      "card",
      "checkbox",
      "dialog",
      "dropdown-menu",
      "input",
      "label",
      "popover",
      "select",
      "separator",
      "skeleton",
      "switch",
      "tabs",
      "textarea",
      "tooltip",
    ]);
  });

  it("pins the remaining entry states the source defines", () => {
    // Same audit: button/text/dropdown/select/tabs/otp/checkbox/
    // switch/input/textarea states were pinned above, the other
    // fourteen entries were not — dropping e.g. badge "outline"
    // or sign-in "pending" shrank the capture matrix silently,
    // because the matrix is derived from this manifest. Each
    // list below was checked against its source at dev b98cb6b6:
    // alert/badge variant unions, avatar image+fallback, card
    // footer export, separator orientation, label disabled,
    // icon size classes, sign-in isPending/errorMessage, and
    // closed/open for the four overlay primitives. Removing,
    // renaming or adding a state turns this red.
    const states = (id: string) =>
      boardManifest.find((e) => e.id === id)?.states;
    expect(states("alert")).toEqual(["default", "destructive"]);
    expect(states("alert-dialog")).toEqual(["closed", "open"]);
    expect(states("avatar")).toEqual(["image", "fallback"]);
    expect(states("badge")).toEqual([
      "default",
      "secondary",
      "destructive",
      "outline",
    ]);
    expect(states("card")).toEqual(["default", "with-footer"]);
    expect(states("dialog")).toEqual(["closed", "open"]);
    expect(states("label")).toEqual(["default", "disabled"]);
    expect(states("popover")).toEqual(["closed", "open"]);
    expect(states("separator")).toEqual(["horizontal", "vertical"]);
    expect(states("skeleton")).toEqual(["loading"]);
    expect(states("tooltip")).toEqual(["closed", "open"]);
    expect(states("icon")).toEqual(["default", "small", "large"]);
    expect(states("native-only-animated-view")).toEqual(["mounted"]);
    expect(states("sign-in")).toEqual([
      "empty",
      "filled",
      "pending",
      "error",
    ]);
  });

  it("keeps copy keys camelCase/dotted and EN copy Latin-script", () => {
    // Same audit: AR copy script is guarded in
    // capture-matrix.test.ts, EN copy was not — Arabic pasted
    // into `en` (a locale swap) or a punctuation-only EN value
    // photographed as the labelled fixture while every test
    // stayed green. Copy key naming was likewise unguarded:
    // keys are camelCase, dotted only for nested block fields
    // (sign-in identifier.label); a kebab/space key would drift
    // from the props the board passes copy through. All 73 EN
    // values and keys at dev b98cb6b6 already satisfy this
    // (dropdown-menu shortcut "⌘E" carries a Latin letter, so
    // no exception is needed); a swap or drift turns this red.
    // Cure (039 CHANGES_REQUESTED 6515481630 on PR #222): the
    // first cut required only some Latin letter and no
    // Arabic-script character, so mixed boundary values passed
    // — Arabic punctuation (U+061F), tatweel (U+0640), an
    // Arabic diacritic, or Cyrillic/CJK letters appended to
    // English. Mirror of the AR-side bypass cured in PR #201:
    // every letter must be Latin-script, at least one letter
    // must exist, and no character from an Arabic Unicode
    // block may appear at all (punctuation, marks and tatweel
    // carry Script=Common, so a script check alone misses
    // them).
    const keyPattern = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$/;
    expect(keyPattern.test("groupLabel")).toBe(true);
    expect(keyPattern.test("identifier.label")).toBe(true);
    expect(keyPattern.test("group-label")).toBe(false);
    expect(keyPattern.test("Group Label")).toBe(false);
    const arabicBlock =
      /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u;
    const isLatinEnCopy = (value: string) => {
      const letters = [...value].filter((ch) => /\p{L}/u.test(ch));
      return (
        letters.length > 0 &&
        letters.every((ch) => /\p{Script=Latin}/u.test(ch)) &&
        !arabicBlock.test(value)
      );
    };
    expect(isLatinEnCopy("⌘E")).toBe(true);
    expect(isLatinEnCopy("Sign in…")).toBe(true);
    expect(isLatinEnCopy("Save؟")).toBe(false);
    expect(isLatinEnCopy("Save ـ")).toBe(false);
    expect(isLatinEnCopy("Saveً")).toBe(false);
    expect(isLatinEnCopy("Save Сохранить")).toBe(false);
    expect(isLatinEnCopy("Save中文")).toBe(false);
    expect(isLatinEnCopy("…")).toBe(false);
    for (const e of boardManifest) {
      for (const [key, value] of Object.entries(e.copy.en)) {
        expect(key, `${e.id}.en.${key}`).toMatch(keyPattern);
        expect(isLatinEnCopy(value), `${e.id}.en.${key}`).toBe(true);
      }
    }
  });

  it("pins the exact copy keys every entry carries", () => {
    // Board-guard audit at dev efc652f3 (issue #65 ungated leg
    // after PR #222 pressed): EN/AR key parity, camelCase naming
    // and script guards were pinned, but the key set itself was
    // not — renaming e.g. badge `label` to `caption` in both
    // locales, or dropping sign-in `errorMessage`, stayed green
    // while the native board lost the labelled fixture its
    // states (pending/error) exist to photograph. Each list
    // below is the exact key set at dev efc652f3; adding,
    // dropping or renaming a key in either locale turns red.
    const keys = (id: string) => {
      const e = boardManifest.find((x) => x.id === id);
      return {
        en: Object.keys(e?.copy.en ?? {}).sort(),
        ar: Object.keys(e?.copy.ar ?? {}).sort(),
      };
    };
    const expected: Record<string, string[]> = {
      alert: ["description", "title"],
      "alert-dialog": ["cancel", "confirm", "description", "title"],
      avatar: ["fallback", "label"],
      badge: ["label"],
      button: ["label"],
      card: ["description", "footer", "title"],
      checkbox: ["label"],
      dialog: ["close", "description", "title"],
      "dropdown-menu": [
        "archive",
        "card",
        "cash",
        "duplicate",
        "edit",
        "emailReceipt",
        "groupLabel",
        "more",
        "printReceipt",
        "refund",
        "remove",
        "shortcut",
        "trigger",
      ],
      input: ["label", "placeholder", "value"],
      label: ["label"],
      popover: ["body", "trigger"],
      select: [
        "acme",
        "closedBranch",
        "groupLabel",
        "label",
        "nile",
        "placeholder",
      ],
      separator: ["after", "before"],
      skeleton: ["label"],
      switch: ["label"],
      tabs: [
        "activity",
        "activityBody",
        "overview",
        "overviewBody",
        "settings",
      ],
      textarea: ["label", "placeholder", "value"],
      tooltip: ["body", "trigger"],
      icon: ["label"],
      "native-only-animated-view": ["label"],
      text: ["body"],
      "sign-in": [
        "description",
        "errorMessage",
        "forgotPasswordLabel",
        "identifier.label",
        "identifier.placeholder",
        "password.label",
        "password.placeholder",
        "signUpLabel",
        "signUpPrompt",
        "submitLabel",
        "submittingLabel",
        "title",
      ],
      otp: ["errorMessage", "label"],
    };
    expect(Object.keys(expected).sort()).toEqual(
      boardManifest.map((e) => e.id).sort(),
    );
    for (const [id, want] of Object.entries(expected)) {
      expect(keys(id), id).toEqual({ en: want, ar: want });
    }
  });

  it("keeps OTP slots ltr in AR and everything else rtl in AR", () => {
    for (const e of boardManifest) {
      expect(e.direction.en, e.id).toBe("ltr");
      expect(e.direction.ar, e.id).toBe(e.id === "otp" ? "ltr" : "rtl");
    }
  });
});
