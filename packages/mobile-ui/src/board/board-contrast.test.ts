import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Issues #301 + #306 (parent #65): the Storybook board is
 * the first host of @avuny/mobile-ui and carries the platform board
 * palette in .storybook/board.css (@variant light/dark,
 * --color-<role>). Scope, narrowed per 005 record 6528589743 and
 * coordinator delta 267: this guard covers only the 9 guarded
 * *-foreground token pairs below; each must clear WCAG AA (4.5:1)
 * in both schemes, read from the real board values so a palette
 * move cannot drift past. Issue #306 extends it to the component
 * usage pairs that bypass the foreground tokens: button link
 * `text-primary` on background/card, and the destructive label
 * (now the guarded `text-destructive-foreground` token, no longer
 * bypass `text-white`) — a source census below fails if either
 * bypass returns. Gate 8169822037 + independent check 8170128478:
 * the guard also measures every translucent filled state the
 * button/badge actually render (bg-<role>/<alpha> in source),
 * composited in gamma-encoded sRGB over background and card the
 * way a browser composites it — opaque-token pairs alone passed
 * while dark destructive/60 measured 2.73:1. Still no "every
 * text pair" claim beyond the
 * pairs named here. Mirrors the web-ui guard
 * (packages/web-ui/src/styles/board-contrast.test.ts, issue #35)
 * for the roles the mobile components use; success/warning/info
 * and sidebar roles have no mobile token yet, and the completeness
 * check below turns red if a foreground role lands unguarded.
 * Web-rendered board proof only — no native-capture claim (#65
 * native leg stays gated on decision 17).
 */
const css = readFileSync(
  join(__dirname, "..", "..", ".storybook", "board.css"),
  "utf8",
);

/** Comments and strings are not declarations the browser applies as
 *  tokens: mask both before any matching so a commented/string fake
 *  variant/token cannot be read as the effective value, and a brace
 *  or comment marker inside a string cannot truncate a block or
 *  swallow the declarations after it (gates 8150691848 / 8150949986
 *  and 8158338639, P1). One left-to-right scan, so a quote inside a
 *  comment starts no string and a comment marker inside a string
 *  starts no comment; backslash escapes inside strings are honoured.
 *  Masked text keeps the source length (newlines preserved). CSS
 *  escapes outside strings (e.g. an escaped identifier spelling
 *  --color-primary) fail closed rather than evade matching. */
function maskStringsAndComments(source: string): string {
  const out = [...source];
  const blank = (i: number) => {
    if (out[i] !== "\n") out[i] = " ";
  };
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    if (ch === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      if (end === -1) throw new Error("unterminated comment in board.css");
      for (let j = i; j < end + 2; j++) blank(j);
      i = end + 2;
    } else if (ch === '"' || ch === "'") {
      let j = i + 1;
      for (;;) {
        if (j >= source.length || source[j] === "\n")
          throw new Error("unterminated string in board.css");
        if (source[j] === "\\") j += 2;
        else if (source[j] === ch) break;
        else j++;
      }
      for (let k = i; k <= j; k++) blank(k);
      i = j + 1;
    } else if (ch === "\\") {
      throw new Error("CSS escape outside a string in board.css");
    } else if (ch === "*" && source[i + 1] === "/") {
      throw new Error("stray comment end in board.css");
    } else {
      i++;
    }
  }
  return out.join("");
}

interface VariantSpan {
  /** Index just past the opening brace, in masked (= source) offsets. */
  start: number;
  /** Index of the matching closing brace. */
  end: number;
  content: string;
}

function variantSpan(variant: "light" | "dark", source = css): VariantSpan {
  const text = maskStringsAndComments(source);
  const anchored = new RegExp(`@variant ${variant}\\s*\\{`, "g");
  const found = [...text.matchAll(anchored)];
  if (found.length === 0)
    throw new Error(`missing @variant ${variant} block in board.css`);
  if (found.length > 1)
    throw new Error(`duplicate @variant ${variant} blocks in board.css`);
  const open = text.indexOf("{", found[0]!.index);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") {
      depth--;
      if (depth === 0)
        return { start: open + 1, end: i, content: text.slice(open + 1, i) };
    }
  }
  throw new Error(`unterminated @variant ${variant} block`);
}

function variantBlock(variant: "light" | "dark", source = css): string {
  return variantSpan(variant, source).content;
}

/** Whole-file census (gate 8160716856, P1): extracting the two
 *  @variant blocks is not the effective cascade — a later rule
 *  outside those blocks (e.g. an unlayered `.dark { --color-primary:
 *  ... }`) wins over the extracted value while the guard still
 *  reads the good one. Fail closed instead: every --color-*
 *  declaration in the file must live inside the light or dark
 *  @variant scope, and no token may be declared twice within one
 *  scope (guarded or not), so the extracted blocks are the only
 *  declarations that can take effect. Masked text keeps source
 *  offsets, so match indices compare directly against span bounds;
 *  commented/string fakes are masked out before matching. */
function assertColorTokenCensus(source = css): void {
  const text = maskStringsAndComments(source);
  const spans = [variantSpan("light", source), variantSpan("dark", source)];
  const seen = new Map<string, number>();
  for (const match of text.matchAll(/--color-([a-z0-9_-]+)\s*:/g)) {
    const scope = spans.findIndex(
      (span) => match.index >= span.start && match.index < span.end,
    );
    if (scope === -1)
      throw new Error(
        `--color-${match[1]} declaration outside @variant light/dark scopes in board.css`,
      );
    const key = `${scope}:${match[1]}`;
    if (seen.has(key))
      throw new Error(
        `duplicate --color-${match[1]} declarations in board.css`,
      );
    seen.set(key, match.index);
  }
}

interface Oklch {
  l: number;
  c: number;
  h: number;
}

function tokenColor(source: string, name: string): Oklch {
  // Fail closed on duplicates: the cascade would apply the later
  // declaration, so reading the first could pass a failing palette.
  const matches = [
    ...maskStringsAndComments(source).matchAll(
      // Whitespace before the colon is valid CSS and the cascade
      // applies such a declaration (gate 8153176431, P1); a trailing
      // declaration may also omit the semicolon, including inside a
      // nested at-rule block where it ends at the closing brace
      // (gate 8155734481, P1). Match all three terminators or a
      // later effective value evades duplicate detection.
      new RegExp(`--color-${name}\\s*:\\s*([^;{}]+?)(?:;|(?=\\})|$)`, "gm"),
    ),
  ];
  if (matches.length === 0) throw new Error(`missing --color-${name}`);
  if (matches.length > 1)
    throw new Error(`duplicate --color-${name} declarations in board.css`);
  const value = matches[0]![1]!.trim();
  const inner = value.match(/^oklch\(([0-9.]+) ([0-9.]+) ([0-9.]+)\)$/);
  if (!inner) throw new Error(`--color-${name} is not literal oklch: ${value}`);
  return { l: Number(inner[1]), c: Number(inner[2]), h: Number(inner[3]) };
}

/** oklch -> linear sRGB -> WCAG relative luminance (carried maths). */
function luminance({ l, c, h }: Oklch): number {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const lp = l + 0.3963377774 * a + 0.2158037573 * b;
  const mp = l - 0.1055613458 * a - 0.0638541728 * b;
  const sp = l - 0.0894841775 * a - 1.291485548 * b;
  const l3 = lp ** 3;
  const m3 = mp ** 3;
  const s3 = sp ** 3;
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const r = clamp(4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3);
  const g = clamp(-1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3);
  const bl = clamp(-0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3);
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

function contrast(one: Oklch, two: Oklch): number {
  const a = luminance(one);
  const b = luminance(two);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

/** oklch -> gamma-encoded sRGB channels (browser compositing space). */
function srgb({ l, c, h }: Oklch): [number, number, number] {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const lp = l + 0.3963377774 * a + 0.2158037573 * b;
  const mp = l - 0.1055613458 * a - 0.0638541728 * b;
  const sp = l - 0.0894841775 * a - 1.291485548 * b;
  const l3 = lp ** 3;
  const m3 = mp ** 3;
  const s3 = sp ** 3;
  const linear = [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
  const encode = (n: number) => {
    const clamped = Math.min(1, Math.max(0, n));
    return clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * clamped ** (1 / 2.4) - 0.055;
  };
  return [encode(linear[0]!), encode(linear[1]!), encode(linear[2]!)];
}

function srgbLuminance(rgb: [number, number, number]): number {
  const decode = (n: number) =>
    n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  return (
    0.2126 * decode(rgb[0]) + 0.7152 * decode(rgb[1]) + 0.0722 * decode(rgb[2])
  );
}

/** Label contrast on a bg-<role>/<alpha> state composited over a backdrop. */
function compositedContrast(
  label: Oklch,
  fill: Oklch,
  alpha: number,
  backdrop: Oklch,
): number {
  const f = srgb(fill);
  const back = srgb(backdrop);
  const composited: [number, number, number] = [
    alpha * f[0] + (1 - alpha) * back[0],
    alpha * f[1] + (1 - alpha) * back[1],
    alpha * f[2] + (1 - alpha) * back[2],
  ];
  const a = luminance(label);
  const b = srgbLuminance(composited);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

function foregroundRoles(source: string): string[] {
  return [
    ...maskStringsAndComments(source).matchAll(
      /--color-([a-z0-9_-]*foreground)\s*:/g,
    ),
  ]
    .map((m) => m[1]!)
    .sort();
}

const PAIRS: Array<[string, string]> = [
  ["foreground", "background"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["secondary-foreground", "secondary"],
  ["muted-foreground", "muted"],
  ["muted-foreground", "background"],
  ["accent-foreground", "accent"],
  ["primary-foreground", "primary"],
  ["destructive-foreground", "destructive"],
];

const USAGE_PAIRS: Array<[string, string]> = [
  ["primary", "background"],
  ["primary", "card"],
  ["destructive-foreground", "destructive"],
];

describe("mobile-ui board host palette AA (issues #301, #306)", () => {
  it.each([
    ["light", variantBlock("light")],
    ["dark", variantBlock("dark")],
  ])("every guarded usage pair clears 4.5:1 in %s (#306)", (_mode, source) => {
    for (const [fg, bg] of USAGE_PAIRS) {
      const ratio = contrast(tokenColor(source, fg), tokenColor(source, bg));
      expect(ratio, `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("component census: no text-white bypass, destructive label is the guarded token (#306)", () => {
    for (const file of ["button.tsx", "badge.tsx"]) {
      const source = readFileSync(
        join(__dirname, "..", "components", file),
        "utf8",
      );
      expect(source, `${file} text-white bypass`).not.toMatch(/\btext-white\b/);
      expect(source, `${file} destructive label token`).toMatch(
        /destructive: 'text-destructive-foreground'/,
      );
    }
    const button = readFileSync(
      join(__dirname, "..", "components", "button.tsx"),
      "utf8",
    );
    // Scoped to the link variant mapping itself: a bare /\btext-primary\b/
    // also matches text-primary-foreground in the default variant, so the
    // link leg could regress to text-white with the guard still green
    // (gate finding 8168391583).
    expect(button, "link variant stays the guarded text-primary pair").toMatch(
      /link: cn\(\s*'text-primary group-active:underline'/,
    );
  });

  it("every rendered filled button/badge state clears 4.5:1 composited (#306 gate 8169822037)", () => {
    // Scan the actual class strings: every bg-<role>[/<alpha>] fill in
    // button/badge is measured with its variant label token, alpha
    // composited over background and card. A dark: prefix scopes the
    // state to dark; unprefixed states render in both schemes, so a
    // cure must hold in both (no dark: override is modelled — keep
    // states scheme-safe or scope them). bg-background/bg-input are
    // the outline surface (label foreground, already guarded opaque;
    // input itself is an alpha token), named unmeasured here.
    const labelFor: Record<string, string> = {
      primary: "primary-foreground",
      destructive: "destructive-foreground",
      secondary: "secondary-foreground",
      accent: "accent-foreground",
    };
    const schemes = {
      light: variantBlock("light"),
      dark: variantBlock("dark"),
    } as const;
    let measured = 0;
    for (const file of ["button.tsx", "badge.tsx"]) {
      const source = readFileSync(
        join(__dirname, "..", "components", file),
        "utf8",
      );
      for (const match of source.matchAll(
        /((?:[a-z-]+:)*)bg-(primary|destructive|secondary|accent)(?:\/(\d+))?\b/g,
      )) {
        const [, prefixes, role, alphaText] = match;
        const alpha = alphaText === undefined ? 1 : Number(alphaText) / 100;
        const applicable = prefixes!.includes("dark:")
          ? (["dark"] as const)
          : (["light", "dark"] as const);
        for (const scheme of applicable) {
          const block = schemes[scheme];
          for (const backdrop of ["background", "card"]) {
            const ratio = compositedContrast(
              tokenColor(block, labelFor[role!]!),
              tokenColor(block, role!),
              alpha,
              tokenColor(block, backdrop),
            );
            expect(
              ratio,
              `${file} ${match[0]} label on ${backdrop} (${scheme})`,
            ).toBeGreaterThanOrEqual(4.5);
            measured++;
          }
        }
      }
    }
    // Fail closed if the scan stops seeing the states it guards.
    expect(measured).toBeGreaterThanOrEqual(20);
  });

  it("native placeholder colour clears 4.5:1 composited, every mechanism (#332)", () => {
    // Issue #332: dark native Input placeholders rendered near-black
    // while the opaque muted-foreground token pair passed on paper.
    // The native class carried placeholder:text-muted-foreground/50
    // alongside an opaque placeholderTextColorClassName; whichever
    // mechanism Uniwind resolves on native, both must clear AA with
    // any alpha composited over the surface, in both schemes.
    // Gate 8175140684 + 8177185985 cures: (1) the census is
    // syntax-aware (TypeScript AST, below) and asserts the
    // executable native branch and placeholderTextColorClassName
    // independently by kind, with mutation pins — a comment or a
    // dead string literal carrying the expected utility beside a
    // dynamic native branch censuses zero mechanisms, not one;
    // (2) surfaces include the actual dark input surface
    // dark:bg-input/30 (input token colour at its own alpha x 30%),
    // composited over background and card, not background/card
    // alone. Rendered states enumerated: placeholder mechanisms
    // (web class, native class, placeholderTextColorClassName) x
    // schemes (light, dark) x surfaces (background, card, plus
    // dark input/30 over background and over card), every alpha
    // composited in gamma-encoded sRGB. Native rendered proof is
    // still the owed 032-harness leg; this guard is source+token
    // proof and claims no native capture.
    // Gate 8177185985 finding 2 cure: syntax-aware census via the
    // TypeScript AST. A mechanism counts only where it is
    // executable: a string literal in a Platform.select web/native
    // property (directly or as a cn() argument there), or the
    // first cn() argument of the actual JSX
    // placeholderTextColorClassName prop. Comments and dead string
    // literals are not AST positions of either kind, so neither
    // can spoof the census; a dynamic branch or a missing prop
    // censuses nothing for that mechanism and the exact tally
    // below fails closed.
    type Mechanism = { kind: string; role: string; alpha: number };
    const placeholderTokens = (text: string) =>
      [...text.matchAll(/(?:^|\s)placeholder:text-([a-z-]+?)(?:\/(\d+))?(?=\s|$)/g)].map(
        (m) => ({ role: m[1]!, alpha: m[2] === undefined ? 1 : Number(m[2]) / 100 }),
      );
    // Gate 8179236467 finding 2 cure: the census is scoped to
    // the actual <TextInput> element returned by the component
    // under test. A mechanism counts only on that element: a
    // Platform.select web/native literal inside its own
    // className expression, or its own
    // placeholderTextColorClassName prop. Detached
    // Platform.select calls, the prop on an unrelated JSX node,
    // and a dead helper returning a decoy <TextInput> census
    // nothing (mutation pins below).
    const censusOf = (source: string, file: string, component = "Input") => {
      const ast = ts.createSourceFile(
        file,
        source,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
      const mechanisms: Mechanism[] = [];
      const classStrings: string[] = [];
      const stringArgsOf = (node: ts.Node): string[] => {
        if (ts.isStringLiteral(node)) return [node.text];
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === "cn"
        )
          return node.arguments.flatMap((arg) =>
            ts.isStringLiteral(arg) ? [arg.text] : [],
          );
        return [];
      };
      let componentFn: ts.FunctionDeclaration | undefined;
      const findComponent = (node: ts.Node): void => {
        if (
          ts.isFunctionDeclaration(node) &&
          node.name?.text === component &&
          node.body
        )
          componentFn = node;
        ts.forEachChild(node, findComponent);
      };
      findComponent(ast);
      // <TextInput> elements in the component's own return
      // expression(s), without crossing a nested function
      // boundary (a callback or dead helper cannot supply the
      // rendered element).
      const returnedTextInputs: Array<
        ts.JsxSelfClosingElement | ts.JsxOpeningElement
      > = [];
      const collectReturned = (node: ts.Node): void => {
        if (
          ts.isArrowFunction(node) ||
          ts.isFunctionExpression(node) ||
          ts.isFunctionDeclaration(node)
        )
          return;
        if (
          (ts.isJsxSelfClosingElement(node) ||
            ts.isJsxOpeningElement(node)) &&
          node.tagName.getText(ast) === "TextInput"
        )
          returnedTextInputs.push(node);
        ts.forEachChild(node, collectReturned);
      };
      if (componentFn?.body) {
        for (const stmt of componentFn.body.statements) {
          if (ts.isReturnStatement(stmt) && stmt.expression)
            collectReturned(stmt.expression);
        }
      }
      for (const element of returnedTextInputs) {
        for (const attr of element.attributes.properties) {
          if (!ts.isJsxAttribute(attr) || !attr.initializer) continue;
          const name = attr.name.getText(ast);
          if (
            name === "className" &&
            ts.isJsxExpression(attr.initializer) &&
            attr.initializer.expression
          ) {
            const classExpr = attr.initializer.expression;
            classStrings.push(...stringArgsOf(classExpr));
            const visitClass = (node: ts.Node): void => {
              if (
                ts.isArrowFunction(node) ||
                ts.isFunctionExpression(node) ||
                ts.isJsxSelfClosingElement(node) ||
                ts.isJsxElement(node)
              )
                return;
              if (
                ts.isCallExpression(node) &&
                ts.isPropertyAccessExpression(node.expression) &&
                node.expression.expression.getText(ast) === "Platform" &&
                node.expression.name.text === "select" &&
                node.arguments[0] &&
                ts.isObjectLiteralExpression(node.arguments[0])
              ) {
                for (const prop of node.arguments[0].properties) {
                  if (!ts.isPropertyAssignment(prop)) continue;
                  const branch = prop.name.getText(ast);
                  for (const text of stringArgsOf(prop.initializer)) {
                    classStrings.push(text);
                    for (const token of placeholderTokens(text))
                      mechanisms.push({ kind: `platform-${branch}`, ...token });
                  }
                }
              }
              ts.forEachChild(node, visitClass);
            };
            visitClass(classExpr);
          }
          if (
            name === "placeholderTextColorClassName" &&
            ts.isJsxExpression(attr.initializer) &&
            attr.initializer.expression &&
            ts.isCallExpression(attr.initializer.expression) &&
            ts.isIdentifier(attr.initializer.expression.expression) &&
            attr.initializer.expression.expression.text === "cn"
          ) {
            const first = attr.initializer.expression.arguments[0];
            if (first && ts.isStringLiteral(first)) {
              const token = first.text.match(
                /^accent-([a-z-]+?)(?:\/(\d+))?$/,
              );
              if (token)
                mechanisms.push({
                  kind: "placeholderTextColorClassName",
                  role: token[1]!,
                  alpha: token[2] === undefined ? 1 : Number(token[2]) / 100,
                });
            }
          }
        }
      }
      return {
        mechanisms,
        classStrings,
        returnedTextInputs: returnedTextInputs.length,
      };
    };
    // Mutation pins: comment spoof (gate 8175140684) and
    // string-literal spoof (gate 8177185985 finding 2) must both
    // census zero; a component-shaped fixture with a dynamic
    // native branch, no prop and a dead spoof string censuses
    // only its real web mechanism; detached decoys (gate
    // 8179236467 finding 2) — mechanisms moved off the returned
    // <TextInput> onto a detached Platform.select, an unrelated
    // JSX node and a dead helper's decoy <TextInput> — census
    // zero, so removing the mechanisms from the real element
    // reds the exact-kind tally below.
    expect(
      censusOf(
        "Platform.select({ native: dynamicNativeClass }); // placeholder:text-muted-foreground\n/* placeholderTextColorClassName={cn('accent-muted-foreground' */",
        "mutation.tsx",
      ).mechanisms.length,
      "comment-spoof mutation censuses zero mechanisms",
    ).toBe(0);
    expect(
      censusOf(
        'const ignored = "native: \'placeholder:text-muted-foreground\' placeholderTextColorClassName={cn(\'text-muted-foreground\')}";',
        "mutation.tsx",
      ).mechanisms.length,
      "string-literal-spoof mutation censuses zero mechanisms",
    ).toBe(0);
    expect(
      censusOf(
        [
          'const ignored = "native: \'placeholder:text-muted-foreground\' placeholderTextColorClassName={cn(\'text-muted-foreground\')} dark:bg-input/30";',
          "function Input() { return <TextInput className={cn('bg-background', Platform.select({ web: 'placeholder:text-muted-foreground', native: dynamicNativeClass }))} />; }",
        ].join("\n"),
        "mutation.tsx",
      ).mechanisms.map((m) => m.kind),
      "dynamic native + dead spoof string censuses only the web mechanism",
    ).toEqual(["platform-web"]);
    expect(
      censusOf(
        [
          "const detached = Platform.select({ web: 'placeholder:text-muted-foreground', native: 'placeholder:text-muted-foreground' });",
          "function decoy() { return <TextInput className={cn(Platform.select({ web: 'placeholder:text-muted-foreground', native: 'placeholder:text-muted-foreground' }))} placeholderTextColorClassName={cn('accent-muted-foreground')} />; }",
          "function Input() { return <View placeholderTextColorClassName={cn('accent-muted-foreground')}><TextInput className={cn('bg-background dark:bg-input/30')} /></View>; }",
        ].join("\n"),
        "mutation.tsx",
      ).mechanisms.length,
      "detached-decoy mutation censuses zero mechanisms",
    ).toBe(0);
    // Root-cause pin (032 capture inspection, 1 Jan 2027, PR #179
    // head d1b8156): Uniwind's native TextInput extracts
    // accentColor from placeholderTextColorClassName, so a text-*
    // utility there resolves to no colour and the platform default
    // (near-black) placeholder renders in dark. The text-* form
    // must census zero prop mechanisms; only accent-* counts.
    expect(
      censusOf(
        "function Input() { return <TextInput className={cn('bg-background dark:bg-input/30')} placeholderTextColorClassName={cn('text-muted-foreground')} />; }",
        "mutation.tsx",
      ).mechanisms.length,
      "text-* placeholderTextColorClassName censuses zero mechanisms",
    ).toBe(0);
    const schemes = {
      light: variantBlock("light"),
      dark: variantBlock("dark"),
    } as const;
    // Dark input token carries its own alpha (oklch(1 0 0 / 12%));
    // dark:bg-input/30 applies a further 30% modifier.
    const inputDecl = maskStringsAndComments(schemes.dark).match(
      /--color-input\s*:\s*oklch\(([0-9.]+) ([0-9.]+) ([0-9.]+)(?: \/ ([0-9.]+)%)?\)/,
    );
    if (!inputDecl) throw new Error("missing dark --color-input oklch");
    const inputColor: Oklch = {
      l: Number(inputDecl[1]),
      c: Number(inputDecl[2]),
      h: Number(inputDecl[3]),
    };
    const inputAlpha = (inputDecl[4] ? Number(inputDecl[4]) / 100 : 1) * 0.3;
    const composite = (
      fg: [number, number, number],
      alpha: number,
      back: [number, number, number],
    ): [number, number, number] => [
      alpha * fg[0] + (1 - alpha) * back[0],
      alpha * fg[1] + (1 - alpha) * back[1],
      alpha * fg[2] + (1 - alpha) * back[2],
    ];
    let measured = 0;
    const expectedMechanisms: Record<string, number> = {
      "input.tsx": 3,
      "textarea.tsx": 2,
    };
    for (const file of ["input.tsx", "textarea.tsx"]) {
      const source = readFileSync(
        join(__dirname, "..", "components", file),
        "utf8",
      );
      const { mechanisms, classStrings, returnedTextInputs } = censusOf(
        source,
        file,
        file === "input.tsx" ? "Input" : "Textarea",
      );
      expect(
        returnedTextInputs,
        `${file} exactly one returned <TextInput> censused`,
      ).toBe(1);
      // The actual dark surface class must be present in an
      // executable class string to measure it.
      expect(
        classStrings.some((text) => text.split(/\s+/).includes("dark:bg-input/30")),
        `${file} dark:bg-input/30 surface in executable class string`,
      ).toBe(true);
      // Each mechanism asserted independently by kind, so a
      // missing native branch or prop cannot hide behind a tally.
      const kinds = mechanisms.map((m) => m.kind).sort();
      expect(kinds, `${file} placeholder mechanism kinds`).toEqual(
        file === "input.tsx"
          ? ["placeholderTextColorClassName", "platform-native", "platform-web"]
          : ["placeholderTextColorClassName", "platform-web"],
      );
      expect(
        mechanisms.length,
        `${file} placeholder mechanisms censused`,
      ).toBe(expectedMechanisms[file]);
      for (const mechanism of mechanisms) {
        const { role, alpha } = mechanism;
        for (const scheme of ["light", "dark"] as const) {
          const block = schemes[scheme];
          const surfaces: Array<[string, [number, number, number]]> = [
            ["background", srgb(tokenColor(block, "background"))],
            ["card", srgb(tokenColor(block, "card"))],
          ];
          if (scheme === "dark") {
            for (const backdrop of ["background", "card"] as const) {
              surfaces.push([
                `dark:bg-input/30 over ${backdrop}`,
                composite(
                  srgb(inputColor),
                  inputAlpha,
                  srgb(tokenColor(block, backdrop)),
                ),
              ]);
            }
          }
          for (const [surfaceName, back] of surfaces) {
            const fg = composite(srgb(tokenColor(block, role!)), alpha, back);
            const a = srgbLuminance(fg);
            const b = srgbLuminance(back);
            const [hi, lo] = a > b ? [a, b] : [b, a];
            const ratio = (hi + 0.05) / (lo + 0.05);
            expect(
              ratio,
              `${file} ${mechanism.kind} text-${role} on ${surfaceName} (${scheme})`,
            ).toBeGreaterThanOrEqual(4.5);
            measured++;
          }
        }
      }
    }
    // Fail closed, exact tally re-derived: 5 mechanisms x
    // (light 2 surfaces + dark 4 surfaces) = 30 measurements.
    expect(measured).toBe(30);
  });

  it.each([
    ["light", variantBlock("light")],
    ["dark", variantBlock("dark")],
  ])("every guarded foreground token pair clears 4.5:1 in %s", (_mode, source) => {
    for (const [fg, bg] of PAIRS) {
      const ratio = contrast(tokenColor(source, fg), tokenColor(source, bg));
      expect(ratio, `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each([
    ["light", variantBlock("light")],
    ["dark", variantBlock("dark")],
  ])("every foreground role is guarded in %s", (_mode, source) => {
    const onDisk = foregroundRoles(source);
    const guarded = [...new Set(PAIRS.map(([fg]) => fg))].sort();
    expect(onDisk).toEqual(guarded);
  });
  it("census: no --color-* declaration lives outside the variant scopes", () => {
    expect(() => assertColorTokenCensus()).not.toThrow();
  });

  it("census: rejects a later out-of-block cascade override", () => {
    const bypassed = `${css}\n.dark { --color-primary: oklch(1 0 0); }\n`;
    expect(() => assertColorTokenCensus(bypassed)).toThrow(
      /--color-primary declaration outside @variant/,
    );
  });

  it("census: rejects out-of-block declarations before the variants and in @theme", () => {
    for (const bypassed of [
      `:root { --color-primary : oklch(1 0 0); }\n${css}`,
      `${css}\n@theme { --color-primary: oklch(1 0 0); }\n`,
      `${css}\n@media (prefers-color-scheme: dark) { :root { --color-background: oklch(1 0 0) } }\n`,
    ]) {
      expect(() => assertColorTokenCensus(bypassed)).toThrow(
        /declaration outside @variant/,
      );
    }
  });

  it("census: rejects a duplicate unguarded token inside one scope", () => {
    const source = [
      "@variant light { --color-border: oklch(0 0 0); }",
      "@variant dark { --color-border: oklch(0 0 0); --color-border: oklch(1 0 0); }",
    ].join("\n");
    expect(() => assertColorTokenCensus(source)).toThrow(
      /duplicate --color-border/,
    );
  });

  it("census: ignores commented and string fakes outside the scopes", () => {
    const source = [
      "/* .dark { --color-primary: oklch(1 0 0); } */",
      '@variant light { --note: "--color-primary: oklch(1 0 0);"; }',
      "@variant dark { --color-primary: oklch(0 0 0); }",
    ].join("\n");
    expect(() => assertColorTokenCensus(source)).not.toThrow();
  });

  it("rejects a later duplicate token declaration instead of reading the first", () => {
    const block = variantBlock("dark");
    const bypassed = `${block}\n--color-primary: oklch(1 0 0);`;
    expect(() => tokenColor(bypassed, "primary")).toThrow(
      /duplicate --color-primary/,
    );
  });

  it("ignores a commented fake variant before the real block", () => {
    const source = [
      "/* @variant dark { --color-primary: oklch(1 0 0); } */",
      "@variant dark { --color-primary: oklch(0 0 0); }",
    ].join("\n");
    expect(tokenColor(variantBlock("dark", source), "primary").l).toBe(0);
  });

  it("rejects duplicate variant blocks", () => {
    const source =
      "@variant dark { --color-primary: oklch(0 0 0); }" +
      "@variant dark { --color-primary: oklch(1 0 0); }";
    expect(() => variantBlock("dark", source)).toThrow(/duplicate @variant/);
  });

  it("rejects a whitespace-before-colon duplicate token declaration", () => {
    const block = variantBlock("dark");
    const bypassed = `${block}\n--color-primary : oklch(1 0 0);`;
    expect(() => tokenColor(bypassed, "primary")).toThrow(
      /duplicate --color-primary/,
    );
  });

  it("rejects a trailing duplicate token declaration without semicolon", () => {
    const block = variantBlock("dark");
    const bypassed = `${block}\n--color-primary: oklch(1 0 0)`;
    expect(() => tokenColor(bypassed, "primary")).toThrow(
      /duplicate --color-primary/,
    );
  });

  it("rejects a semicolon-less duplicate inside a nested at-rule block", () => {
    const source = [
      "@variant dark {",
      "  --color-primary: oklch(0.54 0.181 276);",
      "  @media (min-width: 1px) { --color-primary : oklch(1 0 0) }",
      "}",
    ].join("\n");
    expect(() => tokenColor(variantBlock("dark", source), "primary")).toThrow(
      /duplicate --color-primary/,
    );
  });

  it("completeness grammar includes whitespace-before-colon foreground roles", () => {
    expect(
      foregroundRoles("--color-surface-foreground : oklch(0 0 0);"),
    ).toEqual(["surface-foreground"]);
  });

  it("completeness grammar includes digit/underscore foreground roles", () => {
    expect(
      foregroundRoles(
        "--color-surface-2-foreground: oklch(0 0 0); --color-x_y-foreground: oklch(0 0 0);",
      ),
    ).toEqual(["surface-2-foreground", "x_y-foreground"]);
  });

  it("rejects a duplicate after a quoted closing brace", () => {
    const source = [
      "@variant dark {",
      "  --color-primary: oklch(0.54 0.181 276);",
      '  --note: "}";',
      "  --color-primary: oklch(1 0 0);",
      "}",
    ].join("\n");
    expect(() => tokenColor(variantBlock("dark", source), "primary")).toThrow(
      /duplicate --color-primary/,
    );
  });

  it("rejects a duplicate after single-quoted and escaped-quote braces", () => {
    for (const note of ["--note: '}';", '--note: "\\"}";']) {
      const source = `@variant dark { --color-primary: oklch(0 0 0); ${note} --color-primary: oklch(1 0 0); }`;
      expect(() =>
        tokenColor(variantBlock("dark", source), "primary"),
      ).toThrow(/duplicate --color-primary/);
    }
  });

  it("a comment marker inside a string does not swallow later declarations", () => {
    const source =
      '@variant dark { --color-primary: oklch(0 0 0); --note: "/*"; --color-primary: oklch(1 0 0); }';
    expect(() => tokenColor(variantBlock("dark", source), "primary")).toThrow(
      /duplicate --color-primary/,
    );
  });

  it("ignores a fake token inside a string", () => {
    const source =
      '@variant dark { --color-primary: oklch(0 0 0); --note: "--color-primary: oklch(1 0 0);"; }';
    expect(tokenColor(variantBlock("dark", source), "primary").l).toBe(0);
  });

  it("fails closed on an unterminated string and on identifier escapes", () => {
    expect(() =>
      variantBlock("dark", '@variant dark { --note: "}; }'),
    ).toThrow(/unterminated string/);
    expect(() =>
      tokenColor("--color-prim\\61 ry: oklch(1 0 0);", "primary"),
    ).toThrow(/CSS escape/);
  });
});
