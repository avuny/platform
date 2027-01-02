#!/usr/bin/env node
// Route-registry generator, plan/dry-run mode only (Q13 slice of the
// app-shell-first programme, PR #346 §7.2 Q13 + §5.2; lane #129).
//
// It scans this api's module tree (src/modules/<kebab-module>/ with
// hono-routes/*.route.ts, the shape products/erp/api/AGENTS.md
// already mandates) and prints the planned registry/mount map:
// one entry per module (name + mount export), every locally declared
// route identity (method + path + operationId), and any external
// route factories a module mounts (e.g. @avuny/auth/hono factories,
// whose routes are not local *.route.ts files and are therefore
// listed, never invented). The plan is diffed against the existing
// hand-written registry in src/modules/index.ts (keep / would-add /
// would-remove / mount-mismatch) so drift is visible before any
// write path exists.
//
// There is deliberately NO write/apply path: Q13's apply merges only
// after the Q14 generator-protocol design (PR #346 §5.2) is
// approved, so --apply/--write are refusals, not hidden features.
// Every refusal exits 2 with a named reason and zero writes
// (§5.2): duplicate identities (module, mount export, operationId,
// method+path, case-fold collisions), path escapes (symlink
// traversal, `..`/non-kebab route paths), and route/module
// identities that cannot be read statically. A successful plan
// also writes nothing; re-running it is byte-identical
// (deterministic sort, no timestamps).
//
// External factories are listed with their mount point only; the
// mount point must be the root (delegated: the factory carries its
// own prefix, unscanned) or inside the owning module's prefix.
// Local routes likewise must sit inside their owning module's
// prefix (§4.3). The one exception is a structured override in
// route-registry.overrides.json at the api root (khni decision 7,
// #420): each entry is exactly { kind, module, target, value,
// reason } — kind "local-route" (target "<method> <operationId>",
// value the exact allowed path) or "external-mount" (target the
// exact factory, value the exact allowed mount path) — with a
// non-empty reason. An applied override is echoed in its plan
// entry (text and JSON); a missing/empty/whitespace reason, a
// malformed, duplicate, unneeded or unmatched (wrong target or
// value) override refuses fail-closed, never silently ignored,
// and an out-of-prefix route/mount with no matching override
// still refuses. A route file may register only the route it declares:
// `app.openapi(<declared createRoute const>, handler)` and
// `app.use("<that route's exact path>", middleware)` as plain
// statements in a register<Name>Route(app, ...) function. Every
// other registration form in a route file — direct or aliased
// app/router .get/.post/.openapi/..., computed members,
// destructured or bare handler methods, an imported route passed
// to app.openapi, a second registration of one declaration —
// refuses fail-closed, so no live endpoint can sit beside the
// declared createRoute and escape the inventory (gate B1). The
// declared identity itself must be unshadowed: any destructured
// or nested binding of its name (object/array destructuring,
// destructured parameters, nested blocks) refuses, so
// app.openapi(<ident>, ...) can only mean the parsed declaration
// (gate 8265007369 F-01). Likewise the mount name a module
// re-exports must be the exact runtime symbol its hono-routes
// index exports, with every app reference inside that export's
// body; a missing, type-only, renamed or unrelated-helper export
// refuses (gate 8265007369 F-02). Export alone is not
// registration (gate 8266430219 F-01): each *.route.ts declares
// exactly one createRoute (F-02 there), its single exported
// register<Name>Route(app, ...) registers that declaration via
// one plain top-level app.openapi statement, and the exact
// exported module mount identity-imports that register function
// from the route file and calls it exactly once as a plain
// top-level statement. An orphan declaration, a removed
// import/call, conditional/nested/aliased/type-only wiring, or
// a return/throw/await/yield in the mount/register control flow
// before the delegation/registration refuses fail-closed, so
// the plan inventories current registrations, not declarations.
// External factory mounts are classified truthfully (gate
// 8267354533 F-01): a plain top-level app.route statement with
// no preceding exit is inventoried conditional:false; a plain
// statement inside a plain top-level `if (<condition>) { ... }`
// block with no else, no preceding exit before the if, no exit
// inside the block before the mount and a condition that is not
// a literal-false form is inventoried conditional:true with the
// condition text (whitespace normalised) in JSON and text, so a
// deps-gated factory is never reported as unconditionally live.
// Every other nesting (else, try/catch/finally, loop, callback,
// switch, ternary/&&, unbraced conditional, deeper nesting,
// literal-false condition, preceding exit) refuses exit 2.
// Residual limit, named: condition truth is not evaluated
// beyond literal-false forms -- a non-literal condition that
// happens never to hold at runtime still inventories as
// conditional with its condition visible, never as live.
// Mount syntax the scanner cannot prove —
// optional chaining, computed members, aliases, comment-separated
// or Unicode-escaped identifiers — refuses fail-closed instead of
// being silently omitted from the inventory.
// --check additionally exits 1 when the plan drifts from the
// registry (§4.3 drift failure); plain plan mode exits 0.
//
// Usage: node scripts/route-registry-plan.mjs [--dry-run] [--json]
//        [--check] [--root <api-dir>]  (default: this package)
import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PARAM = /^:[a-z][a-zA-Z0-9]*$/;
const METHODS = new Set(["get", "post", "put", "patch", "delete", "head", "options"]);
const MOUNT_EXPORT = /^mount[A-Z][A-Za-z0-9]*Routes$/;

class Refusal extends Error {}

const refuse = (reason) => {
  throw new Refusal(reason);
};

/**
 * Blank comments and string/template contents to spaces, preserving
 * length and newlines, so declaration detection (export, createRoute,
 * app.route, moduleMounts) can never be satisfied by text inside a
 * string or comment. Values are read from the original source at
 * the same offsets.
 */
function maskNonCode(source) {
  const chars = [...source];
  // Template interpolations are masked as string content, so a
  // declaration inside an executable ${...} would be invisible:
  // refuse that shape instead of guessing (fail closed, §5.2).
  // The check runs only where a template actually opens an
  // interpolation, so `${...}` text inside a comment or an
  // ordinary string is not executable and never refuses, and it
  // scans the complete balanced interpolation, so a nested
  // object brace cannot hide a mount behind it.
  const DECLARATION =
    /(?<![\p{ID_Continue}$#.])(?:app|register[A-Z][A-Za-z0-9]*Route|export|createRoute|moduleMounts)\b(?!\s*:)|\.\s*(?:route|get|post|put|patch|delete|head|options|all|use|on|basePath|openapi)(?![\p{ID_Continue}$])/u;
  const skipString = (start) => {
    const q = chars[start];
    let j = start + 1;
    while (j < chars.length && chars[j] !== q && chars[j] !== "\n") {
      if (chars[j] === "\\") j += 1;
      j += 1;
    }
    return j + 1;
  };
  const skipTemplate = (start) => {
    let j = start + 1;
    while (j < chars.length) {
      if (chars[j] === "\\") {
        j += 2;
        continue;
      }
      if (chars[j] === "`") return j + 1;
      if (chars[j] === "$" && chars[j + 1] === "{") {
        j = scanInterpolation(j) + 1;
        continue;
      }
      j += 1;
    }
    return j;
  };
  // Index of the '}' matching the '${' at `start`; refuses when
  // the interpolation holds declaration-shaped code.
  const scanInterpolation = (start) => {
    let depth = 1;
    let j = start + 2;
    while (j < chars.length) {
      const c = chars[j];
      const n = chars[j + 1];
      if (c === '"' || c === "'") {
        j = skipString(j);
        continue;
      }
      if (c === "`") {
        j = skipTemplate(j);
        continue;
      }
      if (c === "/" && n === "/") {
        while (j < chars.length && chars[j] !== "\n") j += 1;
        continue;
      }
      if (c === "/" && n === "*") {
        j += 2;
        while (
          j < chars.length &&
          !(chars[j] === "*" && chars[j + 1] === "/")
        ) {
          j += 1;
        }
        j += 2;
        continue;
      }
      if (c === "/") {
        // A regex here may contain '}' (`${/}/.test(x), ...}`):
        // skip it when the previous significant token cannot end
        // an operand; after an operand the '/' is division.
        let k = j - 1;
        while (k > start && /\s/.test(chars[k])) k -= 1;
        const prevText = chars.slice(start + 2, j).join("");
        const prevWord = prevText.match(
          /([\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*)\s*$/u,
        )?.[1];
        const operandEnd =
          k > start &&
          (/[)\]]/.test(chars[k]) ||
            chars[k] === '"' ||
            chars[k] === "'" ||
            chars[k] === "`" ||
            (/[\p{ID_Continue}$]/u.test(chars[k]) &&
              ![
                "return", "typeof", "case", "in", "instanceof", "new",
                "delete", "void", "yield", "await", "throw", "else",
                "do", "default", "extends", "of",
              ].includes(prevWord)));
        if (!operandEnd) {
          let inClass = false;
          j += 1;
          while (j < chars.length && chars[j] !== "\n") {
            if (chars[j] === "\\") {
        j += 2;
        continue;
      }
            if (chars[j] === "[") inClass = true;
            else if (chars[j] === "]") inClass = false;
            else if (chars[j] === "/" && !inClass) {
              j += 1;
              break;
            }
            j += 1;
          }
          while (
            j < chars.length &&
            /[\p{ID_Continue}$]/u.test(chars[j])
          ) {
            j += 1;
          }
          continue;
        }
        j += 1;
        continue;
      }
      if (c === "{") depth += 1;
      else if (c === "}") {
        depth -= 1;
        if (depth === 0) {
          const inner = chars.slice(start + 2, j).join("");
          const innerMasked = maskNonCode(inner);
          refuseEscapedDeclaration(innerMasked, "template interpolation", [
            "app",
            "route",
            "createRoute",
            "export",
            "moduleMounts",
          ]);
          if (
            DECLARATION.test(innerMasked) ||
            /\[\s*(["'`])route\1\s*\]/.test(inner) ||
            /(?<![\p{ID_Continue}$#.])route\s*(?:\(|\.)/u.test(innerMasked)
          ) {
            refuse(
              "unparseable source refused: declaration-shaped template interpolation " +
                "cannot be inventoried statically",
            );
          }
          return j;
        }
      }
      j += 1;
    }
    refuse(
      "unparseable source refused: unterminated template interpolation " +
        "cannot be inventoried statically",
    );
  };
  let quote = null;
  // Index of the closing delimiter of the most recently masked
  // string/template/regex literal. The literal is blank in chars,
  // so without this a following '/' would look back past it to an
  // operator (e.g. the '>' of a cast) and admit regex mode over a
  // division: `<any>"4" / 2; app.route(...)` must stay visible.
  let lastLiteralEnd = -1;
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const next = chars[i + 1];
    if (quote) {
      if (ch === "\\") {
        chars[i] = " ";
        if (next !== undefined && next !== "\n") chars[i + 1] = " ";
        i += 1;
        continue;
      }
      if (quote === "`" && ch === "$" && next === "{") {
        const end = scanInterpolation(i);
        for (let j = i; j <= end; j += 1) {
          if (chars[j] !== "\n") chars[j] = " ";
        }
        i = end;
        continue;
      }
      if (ch === quote) {
        quote = null;
        lastLiteralEnd = i;
      }
      if (ch !== "\n") chars[i] = " ";
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      chars[i] = " ";
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < chars.length && chars[i] !== "\n") {
        chars[i] = " ";
        i += 1;
      }
      i -= 1;
      continue;
    }
    if (ch === "/" && next !== "/" && next !== "*") {
      // Regex literal in expression position: blank it so its text
      // can never be mistaken for a declaration. A '/' after an
      // identifier, number, string or closing bracket is division.
      let prev = i - 1;
      while (prev >= 0 && /\s/.test(chars[prev])) prev -= 1;
      const prevCh = prev >= 0 ? chars[prev] : "";
      // Last significant word on masked text (comments/strings are
      // already blank), so `else /*c*/ /re/` still reads as else.
      // A word after '.' or '#' is a property/private name, never
      // a keyword: `x.await / 2` and `this.#if() / 2` divide.
      // Match the complete Unicode identifier first, so `αif` is
      // one identifier, not the keyword `if` with a prefix.
      const masked = chars.slice(0, i).join("");
      const wordBefore = (text) => {
        const m = text.match(
          /([\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*)\s*$/u,
        );
        if (!m) return null;
        let k = m.index - 1;
        while (k >= 0 && /\s/.test(text[k])) k -= 1;
        return k >= 0 && (text[k] === "." || text[k] === "#") ? null : m[1];
      };
      const prevWord = wordBefore(masked);
      // Postfix ++/-- ends an operand, so a following '/' divides:
      // `count ++ / 2; app.route(...)` must stay visible. The pair
      // itself must be adjacent (maximal munch: `a + +/re/` is two
      // prefix pluses on a regex), but whitespace/comments between
      // operand and pair are fine, and the operand end may be a
      // unicode identifier, including a trailing combining mark
      // (é + U+0301 is one identifier, so `é\u0301++ / 2` divides).
      let operand = prev - 2;
      while (operand >= 0 && /\s/.test(chars[operand])) operand -= 1;
      const postfix =
        (prevCh === "+" || prevCh === "-") &&
        chars[prev - 1] === prevCh &&
        /[\p{ID_Continue}$)\]]/u.test(chars[operand] ?? "");
      // A regex may start a statement after a control-flow head:
      // `if (ok) /re/.test(x);` — the ')' closing an if/while/for/
      // with condition is not an operand end, unlike `foo() / 2`
      // or `helpers.if(true) / 2`. `for await (...)` heads count.
      let controlFlow = false;
      if (prevCh === ")") {
        let depth = 0;
        for (let j = prev; j >= 0; j -= 1) {
          if (chars[j] === ")") depth += 1;
          else if (chars[j] === "(") {
            depth -= 1;
            if (depth === 0) {
              const before = masked.slice(0, j);
              const head = wordBefore(before);
              controlFlow =
                ["if", "while", "for", "with"].includes(head) ||
                (head === "await" &&
                  wordBefore(before.replace(/await\s*$/, "")) === "for");
              break;
            }
          }
        }
      }
      // A masked literal immediately before the '/' (only blanked
      // comment/whitespace between) is an operand end: division,
      // never a regex start, whatever precedes the literal.
      const literalOperand =
        lastLiteralEnd >= 0 &&
        chars.slice(lastLiteralEnd + 1, i).every((c) => /\s/.test(c));
      // '}' before '/' is ambiguous without brace context (block
      // then regex statement vs object/function/class operand
      // division): refuse rather than guess either way.
      if (prevCh === "}") {
        refuse(
          "unparseable source refused: ambiguous '/' after '}' " +
            "cannot be classified statically",
        );
      }
      // Postfix non-null assertion ends an operand (`x! / 2`,
      // `"4"! / 2` divide); prefix `!/re/` does not. Decide by
      // what precedes the '!'.
      let bangOperand = false;
      if (prevCh === "!") {
        // A run of '!' is postfix only when what precedes the
        // whole run is an operand (`x!! / 2`, `class {}! / 2`
        // divide; `!!/re/` is prefix negation twice).
        let before = prev - 1;
        while (before >= 0 && (/\s/.test(chars[before]) || chars[before] === "!")) {
          before -= 1;
        }
        // The complete word before '!' decides: after a keyword
        // (`return !/re/`, `case !/re/:`, `await !/re/`) the '!'
        // is prefix negation, not a non-null assertion, even
        // though the keyword ends in an identifier character. A
        // property/private name (`x.return! / 2`) is an operand.
        const bangWord = wordBefore(masked.slice(0, before + 1));
        bangOperand =
          (/[\p{ID_Continue}$)\]}]/u.test(chars[before] ?? "") &&
            ![
              "return", "typeof", "case", "in", "instanceof", "new",
              "delete", "void", "yield", "await", "throw", "else",
              "do", "default", "extends", "of",
            ].includes(bangWord)) ||
          (lastLiteralEnd >= 0 &&
            chars
              .slice(lastLiteralEnd + 1, prev)
              .every((c) => /\s/.test(c) || c === "!"));
      }
      // `of` is a contextual keyword: only a for-of head admits a
      // regex after it; a bare identifier `of / 2` divides. The
      // enclosing '(' must belong to a loop head — `for (...)` or
      // `for await (...)` — never to a method call that happens
      // to be named `for` (`helpers.for(of / 2)` divides), which
      // wordBefore already excludes as a property name.
      let ofAdmitsRegex = false;
      if (prevWord === "of") {
        // Bracket stack, so a destructuring default with calls
        // (`for (const {a = f()} of /re/)`) still finds its head,
        // while an unmatched block brace ends the search.
        const stack = [];
        const matching = { "(": ")", "[": "]", "{": "}" };
        for (let j = masked.length - 1; j >= 0; j -= 1) {
          const c = masked[j];
          if (c === ")" || c === "]" || c === "}") {
            stack.push(c);
            continue;
          }
          if (c === "(" || c === "[" || c === "{") {
            if (stack.length > 0) {
              if (stack[stack.length - 1] === matching[c]) {
                stack.pop();
                continue;
              }
              break;
            }
            if (c !== "(") break;
            const before = masked.slice(0, j);
            const head = wordBefore(before);
            ofAdmitsRegex =
              head === "for" ||
              (head === "await" &&
                wordBefore(before.replace(/await\s*$/, "")) === "for");
            if (ofAdmitsRegex) {
              // An earlier top-level `of` in this head that was
              // itself the keyword makes this `of` the RHS
              // identifier (`for (const x of of / 2)` divides);
              // a binding `of` (`for (const of of /re/)`,
              // `for (of of /re/)`) does not.
              const frame = masked.slice(
                j + 1,
                masked.trimEnd().length - 2,
              );
              let frameDepth = 0;
              for (let k = 0; k < frame.length; k += 1) {
                const c = frame[k];
                if ("([{".includes(c)) frameDepth += 1;
                else if (")]}".includes(c)) frameDepth -= 1;
                else if (
                  frameDepth === 0 &&
                  frame.startsWith("of", k) &&
                  !/[\p{ID_Continue}$]/u.test(frame[k - 1] ?? "") &&
                  !/[\p{ID_Continue}$]/u.test(frame[k + 2] ?? "")
                ) {
                  const prevFrame = frame.slice(0, k);
                  const prevFrameWord = wordBefore(prevFrame);
                  const prevFrameCh = prevFrame.trimEnd().slice(-1);
                  if (
                    prevFrameCh !== "" &&
                    !"([{,:=".includes(prevFrameCh) &&
                    !["const", "let", "var"].includes(prevFrameWord)
                  ) {
                    ofAdmitsRegex = false;
                  }
                  break;
                }
              }
            }
            break;
          } else if (stack.length === 0 && c === ";") {
            break;
          }
        }
      }
      const spreadAdmitsRegex = /\.\.\.\s*$/.test(masked);
      const regexAllowed =
        !postfix &&
        !literalOperand &&
        !bangOperand &&
        (spreadAdmitsRegex ||
          ofAdmitsRegex ||
        (prevCh === "" ||
          controlFlow ||
          "=(:,[!&|?{};+-*%<>^~".includes(prevCh) ||
          (prevWord &&
            ["return", "typeof", "case", "in", "new", "delete", "void", "else", "do", "yield", "await", "throw", "default", "instanceof", "extends"].includes(prevWord))));
      if (regexAllowed) {
        let inClass = false;
        chars[i] = " ";
        i += 1;
        while (i < chars.length && chars[i] !== "\n") {
          const c = chars[i];
          chars[i] = " ";
          if (c === "\\") {
            if (i + 1 < chars.length) chars[i + 1] = " ";
            i += 2;
            continue;
          }
          if (c === "[") inClass = true;
          else if (c === "]") inClass = false;
          else if (c === "/" && !inClass) {
            lastLiteralEnd = i;
            break;
          }
          i += 1;
        }
        continue;
      }
    }
    if (ch === "/" && next === "*") {
      chars[i] = " ";
      chars[i + 1] = " ";
      i += 2;
      while (i < chars.length && !(chars[i] === "*" && chars[i + 1] === "/")) {
        if (chars[i] !== "\n") chars[i] = " ";
        i += 1;
      }
      if (i < chars.length) {
        chars[i] = " ";
        if (i + 1 < chars.length) chars[i + 1] = " ";
        i += 1;
      }
      continue;
    }
  }
  return chars.join("");
}

/** Balanced {...} or [...] slice starting at `open` in masked code. */
function balancedSlice(masked, open, label) {
  const openCh = masked[open];
  const closeCh = openCh === "{" ? "}" : "]";
  let depth = 0;
  for (let i = open; i < masked.length; i += 1) {
    if (masked[i] === openCh) depth += 1;
    else if (masked[i] === closeCh) {
      depth -= 1;
      if (depth === 0) return [open, i + 1];
    }
  }
  refuse(`unparseable source refused: ${label} has an unbalanced ${openCh}`);
}

/**
 * End offset (exclusive) of the balanced (), {} or [] group
 * opening at `open` in masked code, or -1 when unbalanced.
 * Strings, comments and regexes are already blanked there, so
 * only code brackets count.
 */
/**
 * Brace depth at `to` relative to the block opening at `from`
 * (1 = directly inside that block). Masked code only, so braces
 * in strings/comments/regexes never count.
 */
function braceDepthAt(masked, from, to) {
  let depth = 0;
  for (let i = from; i < to; i += 1) {
    if (masked[i] === "{") depth += 1;
    else if (masked[i] === "}") depth -= 1;
  }
  return depth;
}

/**
 * Refuse a return/throw/await/yield in the control flow of the
 * block opening at `from`, before offset `to`: the statement at
 * `to` (a register delegation, app.openapi registration or
 * external app.route mount) is
 * then conditional or unreachable, so registration cannot be
 * proven unconditional (gate 8266430219 F-01). Exits inside a
 * nested function/arrow/method body do not leave the block and
 * stay legal (a middleware arrow returning early); a brace is a
 * function body when it follows `=>` or a parameter list whose
 * name is not a control-flow keyword. Preceding calls are still
 * assumed to return normally: no static scan proves that, and
 * the plan does not claim it.
 */
function refuseExitBefore(
  masked,
  label,
  from,
  to,
  what,
  consequence = "registration cannot be proven unconditional",
) {
  const stack = [];
  for (let i = from; i < to; i += 1) {
    const ch = masked[i];
    if (ch === "{") {
      const before = masked.slice(from, i).replace(/\s+$/, "");
      let fn = before.endsWith("=>");
      if (!fn && before.endsWith(")")) {
        let depth = 0;
        let open = -1;
        for (let j = before.length - 1; j >= 0; j -= 1) {
          if (before[j] === ")") depth += 1;
          else if (before[j] === "(") {
            depth -= 1;
            if (depth === 0) { open = j; break; }
          }
        }
        // Capture the whole identifier, private-name `#` and
        // unicode included: truncating `αif`/`#if` to the
        // keyword `if` would misread a nested function body as
        // a conditional block and its return as a mount exit.
        const name = open < 0
          ? null
          : before
              .slice(0, open)
              .match(
                /(?<![\p{ID_Continue}$#.])(#?[\p{ID_Start}$_][\p{ID_Continue}$]*)\s*$/u,
              )?.[1];
        fn = name !== null && name !== undefined &&
          !["if", "for", "while", "switch", "catch", "with"].includes(name);
      }
      if (!fn && /\)\s*:[^;{}]+$/.test(before)) {
        // `name(params): ReturnType {` is a function/method
        // signature, never a conditional: control-flow heads
        // take no return annotation. Without this a nested
        // annotated function body's return reads as a mount exit.
        const sig = before.match(
          /(?<![\p{ID_Continue}$#.])(#?[\p{ID_Start}$_][\p{ID_Continue}$]*)\s*\((?:[^()]|\([^()]*\))*\)\s*:[^;{}]+$/u,
        );
        fn = sig !== null &&
          !["if", "for", "while", "switch", "catch", "with"].includes(sig[1]);
      }
      stack.push(fn);
      continue;
    }
    if (ch === "}") {
      stack.pop();
      continue;
    }
    if (stack.some(Boolean)) continue;
    const exit = masked
      .slice(i, to)
      .match(/^(return|throw|await|yield)(?![\p{ID_Continue}$])/u);
    if (
      exit &&
      !/[\p{ID_Continue}$#.]$/u.test(masked.slice(Math.max(from, i - 1), i))
    ) {
      refuse(
        `unregistered route declaration refused: ${label} has ${exit[1]} ` +
          `before ${what}, so ${consequence}`,
      );
    }
  }
}

/**
 * Literal skippers for one `if (...)` condition, shared by the
 * comment stripper and the top-level operator scanner below.
 * Each returns the offset just past the literal starting at
 * `start`, or the text length when unterminated.
 */
function skipQuotedLiteral(text, start) {
  const quote = text[start];
  let i = start + 1;
  while (i < text.length && text[i] !== quote && text[i] !== "\n") {
    if (text[i] === "\\") i += 1;
    i += 1;
  }
  return Math.min(i + 1, text.length);
}

function skipTemplateLiteral(text, start) {
  let i = start + 1;
  while (i < text.length) {
    if (text[i] === "\\") {
      i += 2;
      continue;
    }
    if (text[i] === "`") return i + 1;
    if (text[i] === "$" && text[i + 1] === "{") {
      let depth = 1;
      i += 2;
      while (i < text.length && depth > 0) {
        const ch = text[i];
        if (ch === '"' || ch === "'") {
          i = skipQuotedLiteral(text, i);
          continue;
        }
        if (ch === "`") {
          i = skipTemplateLiteral(text, i);
          continue;
        }
        if (ch === "{") depth += 1;
        else if (ch === "}") depth -= 1;
        i += 1;
      }
      continue;
    }
    i += 1;
  }
  return text.length;
}

function skipRegexLiteral(text, start) {
  let i = start + 1;
  let inClass = false;
  while (i < text.length && text[i] !== "\n") {
    const ch = text[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "[") inClass = true;
    else if (ch === "]") inClass = false;
    else if (ch === "/" && !inClass) {
      i += 1;
      while (i < text.length && /[a-z]/i.test(text[i])) i += 1;
      return i;
    }
    i += 1;
  }
  return text.length;
}

/**
 * True when a `/` at `index` can open a regex literal rather
 * than divide: the previous significant token cannot end an
 * operand, or is a keyword after which an expression follows.
 * A postfix ++/-- ends an operand (`count++ / 2` divides).
 */
function regexAllowedAt(text, index, prevSignificant, prevWord) {
  if (
    prevWord !== null &&
    [
      "return", "typeof", "case", "in", "instanceof", "new",
      "delete", "void", "yield", "await", "else", "do", "of",
    ].includes(prevWord)
  ) {
    return true;
  }
  if (prevSignificant === null) return true;
  if (!"(:,=:[!&|?{;+-*%<>^~".includes(prevSignificant)) return false;
  if (prevSignificant === "+" || prevSignificant === "-") {
    let p = index - 1;
    while (p >= 0 && /\s/.test(text[p])) p -= 1;
    if (p >= 1 && text[p] === prevSignificant && text[p - 1] === prevSignificant) {
      let q = p - 2;
      while (q >= 0 && /\s/.test(text[q])) q -= 1;
      if (q >= 0 && /[\p{ID_Continue}$)\]]/u.test(text[q])) return false;
    }
  }
  return true;
}

/**
 * Condition text with comments removed (replaced by a space),
 * string/template/regex literals copied verbatim, so a comment
 * can neither hide a literal-false condition (comment, then false)
 * nor pollute the inventoried condition text.
 */
function stripConditionComments(condition) {
  let out = "";
  let prevSignificant = null;
  let prevWord = null;
  for (let i = 0; i < condition.length;) {
    const ch = condition[i];
    if (ch === '"' || ch === "'") {
      const end = skipQuotedLiteral(condition, i);
      out += condition.slice(i, end);
      i = end;
      prevSignificant = '"';
      prevWord = null;
      continue;
    }
    if (ch === "`") {
      const end = skipTemplateLiteral(condition, i);
      out += condition.slice(i, end);
      i = end;
      prevSignificant = "`";
      prevWord = null;
      continue;
    }
    if (ch === "/" && condition[i + 1] === "/") {
      while (i < condition.length && condition[i] !== "\n") i += 1;
      out += " ";
      continue;
    }
    if (ch === "/" && condition[i + 1] === "*") {
      const end = condition.indexOf("*/", i + 2);
      i = end === -1 ? condition.length : end + 2;
      out += " ";
      continue;
    }
    if (ch === "/" && regexAllowedAt(condition, i, prevSignificant, prevWord)) {
      const end = skipRegexLiteral(condition, i);
      out += condition.slice(i, end);
      i = end;
      prevSignificant = "a";
      prevWord = null;
      continue;
    }
    const word = condition
      .slice(i)
      .match(/^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*/u)?.[0];
    if (word) {
      out += word;
      i += word.length;
      prevWord =
        prevSignificant === "." || prevSignificant === "#" ? null : word;
      prevSignificant = "a";
      continue;
    }
    out += ch;
    i += 1;
    if (!/\s/.test(ch)) {
      prevSignificant = ch;
      prevWord = null;
    }
  }
  return out;
}

/**
 * Positions of the given operators at bracket depth zero in a
 * comment-stripped condition. String/template/regex literals
 * are skipped whole, so an operator inside one never splits;
 * a word operator (`in`, `as`) after `.`/`#` is a property
 * name, not an operator. A lone `?` never matches `??`/`?.`.
 */
function topLevelOperators(condition, operators) {
  const wanted = [...operators].sort((a, b) => b.length - a.length);
  const found = [];
  let depth = 0;
  let prevSignificant = null;
  let prevWord = null;
  for (let i = 0; i < condition.length;) {
    const ch = condition[i];
    if (ch === '"' || ch === "'") {
      i = skipQuotedLiteral(condition, i);
      prevSignificant = '"';
      prevWord = null;
      continue;
    }
    if (ch === "`") {
      i = skipTemplateLiteral(condition, i);
      prevSignificant = "`";
      prevWord = null;
      continue;
    }
    if (ch === "/" && regexAllowedAt(condition, i, prevSignificant, prevWord)) {
      i = skipRegexLiteral(condition, i);
      prevSignificant = "a";
      prevWord = null;
      continue;
    }
    const word = condition
      .slice(i)
      .match(/^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*/u)?.[0];
    if (word) {
      if (
        depth === 0 &&
        wanted.includes(word) &&
        prevSignificant !== "." &&
        prevSignificant !== "#"
      ) {
        found.push({ index: i, operator: word });
      }
      i += word.length;
      prevWord =
        prevSignificant === "." || prevSignificant === "#" ? null : word;
      prevSignificant = "a";
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") {
      depth -= 1;
      if (depth < 0) return [];
    } else if (depth === 0) {
      const operator = wanted.find(
        (candidate) =>
          condition.startsWith(candidate, i) &&
          !(
            candidate === "?" &&
            (condition[i + 1] === "?" || condition[i + 1] === ".")
          ),
      );
      if (operator) {
        found.push({ index: i, operator });
        i += operator.length;
        prevSignificant = operator[operator.length - 1];
        prevWord = null;
        continue;
      }
    }
    i += 1;
    if (!/\s/.test(ch)) {
      prevSignificant = ch;
      prevWord = null;
    }
  }
  return depth === 0 ? found : [];
}

function splitTopLevel(condition, operator) {
  const positions = topLevelOperators(condition, [operator]);
  if (positions.length === 0) return [condition];
  const parts = [];
  let from = 0;
  for (const { index } of positions) {
    parts.push(condition.slice(from, index));
    from = index + operator.length;
  }
  parts.push(condition.slice(from));
  return parts;
}

const NUMERIC_LITERAL =
  /^(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?$/;

/**
 * Constant truthiness of a condition, for literal forms only:
 * true, false, or null when not provably constant. Covers
 * literal atoms (false/0/null/undefined/NaN/""/''/`` and their
 * truthy counterparts), parentheses, `!`, `void`, `typeof`,
 * signed numeric literals, and comma/ternary/??/||/&&
 * combinations of those. Anything else -- a deps lookup, a
 * comparison, a call, a cast -- is null: condition truth is
 * not evaluated beyond literal forms (the named residual), and
 * an unknown condition inventories as conditional with its
 * text visible, never as unconditionally live.
 */
function constantConditionValue(raw) {
  let condition = raw.trim();
  if (condition === "") return null;
  while (
    condition.startsWith("(") &&
    balancedEnd(condition, 0) === condition.length
  ) {
    condition = condition.slice(1, -1).trim();
    if (condition === "") return null;
  }
  // A cast's type grammar (`as string extends string ? ...`)
  // is not runtime control flow; never read it as one.
  if (topLevelOperators(condition, ["as", "satisfies"]).length > 0) {
    return null;
  }
  const sequence = splitTopLevel(condition, ",");
  if (sequence.length > 1) {
    return constantConditionValue(sequence[sequence.length - 1]);
  }
  const questions = topLevelOperators(condition, ["?"]);
  if (questions.length > 0) {
    const question = questions[0].index;
    let nested = 0;
    let colon = -1;
    for (const mark of topLevelOperators(condition, ["?", ":"])) {
      if (mark.index <= question) continue;
      if (mark.operator === "?") nested += 1;
      else if (nested === 0) {
        colon = mark.index;
        break;
      } else nested -= 1;
    }
    if (colon === -1) return null;
    const test = constantConditionValue(condition.slice(0, question));
    const whenTrue = constantConditionValue(
      condition.slice(question + 1, colon),
    );
    const whenFalse = constantConditionValue(condition.slice(colon + 1));
    if (test === true) return whenTrue;
    if (test === false) return whenFalse;
    return whenTrue !== null && whenTrue === whenFalse ? whenTrue : null;
  }
  for (const operator of ["??", "||", "&&"]) {
    const parts = splitTopLevel(condition, operator);
    if (parts.length === 1) continue;
    const values = parts.map((part) => constantConditionValue(part));
    if (operator === "&&") {
      if (values.includes(false)) return false;
      return values.every((value) => value === true) ? true : null;
    }
    if (operator === "||") {
      if (values.includes(true)) return true;
      return values.every((value) => value === false) ? false : null;
    }
    // ??: truthiness alone cannot tell null/undefined (which
    // falls through) from false/0/"" (which does not), so only
    // a truthy first operand or an all-falsy chain is constant.
    if (values[0] === true) return true;
    return values.every((value) => value === false) ? false : null;
  }
  if (condition.startsWith("!") && condition[1] !== "=") {
    const value = constantConditionValue(condition.slice(1));
    return value === null ? null : !value;
  }
  const keyword = condition.match(/^(void|typeof)(?![\p{ID_Continue}$])/u);
  if (keyword) {
    const rest = condition.slice(keyword[1].length).trim();
    // Only a plain operand: `void 0 === undefined` and
    // `typeof deps === "string"` are comparisons, not the
    // keyword's own constant result.
    const operators = topLevelOperators(rest, [
      ",", "?", ":", "??", "||", "&&", "===", "!==", "==", "!=",
      "<=", ">=", "**", "<<", ">>>", ">>", "+", "-", "*", "/",
      "%", "<", ">", "&", "|", "^", "=", "in", "instanceof",
    ]);
    if (rest === "" || operators.length > 0) return null;
    return keyword[1] === "void" ? false : true;
  }
  if (
    (condition[0] === "+" || condition[0] === "-") &&
    NUMERIC_LITERAL.test(condition.slice(1).trim())
  ) {
    return Number(condition.slice(1).trim().replace(/[_n]/g, "")) !== 0;
  }
  if (
    topLevelOperators(condition, [
      "===", "!==", "==", "!=", "<=", ">=", "**", "<<", ">>>",
      ">>", "+", "-", "*", "/", "%", "<", ">", "&", "|", "^",
      "=", "in", "instanceof",
    ]).length > 0
  ) {
    return null;
  }
  if (["false", "null", "undefined", "NaN"].includes(condition)) {
    return false;
  }
  if (["true", "Infinity"].includes(condition)) return true;
  if (NUMERIC_LITERAL.test(condition)) {
    return Number(condition.replace(/[_n]/g, "")) !== 0;
  }
  if (
    (condition[0] === '"' || condition[0] === "'") &&
    skipQuotedLiteral(condition, 0) === condition.length
  ) {
    return condition.length > 2;
  }
  if (
    condition[0] === "`" &&
    skipTemplateLiteral(condition, 0) === condition.length &&
    !condition.includes("${")
  ) {
    return condition.length > 2;
  }
  if (
    (condition[0] === "[" || condition[0] === "{") &&
    balancedEnd(condition, 0) === condition.length
  ) {
    return true;
  }
  return null;
}

/**
 * Truthful classification of one external app.route mount
 * (gate 8267354533 F-01). Depth exactly 1 in the exported
 * mount body with no preceding exit is unconditional. Depth
 * exactly 2 inside a plain top-level `if (<condition>) { ... }`
 * block -- no else, condition not a literal-false form, no
 * exit before the if, in the condition, or inside the block
 * before the mount -- is conditional, inventoried with its
 * condition. Every other nesting (else, try/catch/finally,
 * loop, callback/arrow/function body, switch, deeper nesting)
 * refuses: it cannot be proven to execute, conditionally or
 * otherwise, from the condition text alone. Ternary/&& and
 * unbraced conditionals never reach here; the plain-statement
 * check on the app token refuses them first.
 */
function classifyExternalMount(
  source,
  masked,
  label,
  expectedMount,
  mountBodyOpen,
  mountEnd,
  callIndex,
) {
  const refuseNested = () =>
    refuse(
      `unparseable external mount refused: ${label} app.route call ` +
        `is only in a nested or conditional statement inside ` +
        `${expectedMount}, not as a plain top-level statement or ` +
        "a plain top-level if (condition) { ... } conditional " +
        "mount, so the external mount cannot be proven to execute " +
        "as inventoried (gate 8267354533 F-01)",
    );
  if (callIndex <= mountBodyOpen || callIndex >= mountEnd) refuseNested();
  const depth = braceDepthAt(masked, mountBodyOpen, callIndex);
  if (depth === 1) {
    refuseExitBefore(
      masked,
      label,
      mountBodyOpen,
      callIndex,
      `app.route(...) external mount in ${expectedMount}`,
    );
    return { conditional: false };
  }
  if (depth !== 2) refuseNested();
  const stack = [];
  for (let i = mountBodyOpen; i < callIndex; i += 1) {
    if (masked[i] === "{") stack.push(i);
    else if (masked[i] === "}") stack.pop();
  }
  const innerOpen = stack[stack.length - 1];
  // The enclosing block must be the braced body of a plain
  // top-level if: `if (<condition>) {` immediately before it,
  // the if itself a plain statement in the mount body (so an
  // else-if, a labelled if, or an unbraced outer conditional
  // `if (a) if (b) { ... }` all refuse), at brace depth 1.
  let condClose = innerOpen - 1;
  while (condClose > mountBodyOpen && /\s/.test(masked[condClose])) {
    condClose -= 1;
  }
  if (masked[condClose] !== ")") refuseNested();
  let parenDepth = 0;
  let condOpen = -1;
  for (let i = condClose; i >= mountBodyOpen; i -= 1) {
    if (masked[i] === ")") parenDepth += 1;
    else if (masked[i] === "(") {
      parenDepth -= 1;
      if (parenDepth === 0) {
        condOpen = i;
        break;
      }
    }
  }
  if (condOpen === -1) refuseNested();
  const head = masked
    .slice(mountBodyOpen, condOpen)
    .match(/(?<![\p{ID_Continue}$#.])if\s*$/u);
  if (!head) refuseNested();
  const ifStart = mountBodyOpen + head.index;
  if (braceDepthAt(masked, mountBodyOpen, ifStart) !== 1) refuseNested();
  let beforeIf = ifStart - 1;
  while (beforeIf > mountBodyOpen && /\s/.test(masked[beforeIf])) {
    beforeIf -= 1;
  }
  if (!["{", ";", "}"].includes(masked[beforeIf])) refuseNested();
  const condition = stripConditionComments(
    source.slice(condOpen + 1, condClose),
  )
    .replace(/\s+/g, " ")
    .trim();
  if (condition === "") refuseNested();
  if (constantConditionValue(condition) === false) {
    refuse(
      `unparseable external mount refused: ${label} app.route call ` +
        `is in a literal-false conditional if (${condition}) inside ` +
        `${expectedMount}, so the external mount is unreachable ` +
        "and cannot be inventoried as conditional or live " +
        "(gate 8267354533 F-01)",
    );
  }
  const consequence =
    "the conditional mount cannot be proven to execute " +
    "whenever its condition holds";
  refuseExitBefore(
    masked,
    label,
    mountBodyOpen,
    ifStart,
    `conditional app.route(...) external mount in ${expectedMount}`,
    consequence,
  );
  refuseExitBefore(
    masked,
    label,
    condOpen + 1,
    condClose,
    `conditional app.route(...) external mount in ${expectedMount}`,
    consequence,
  );
  refuseExitBefore(
    masked,
    label,
    innerOpen,
    callIndex,
    `app.route(...) external mount inside its conditional ` +
      `block in ${expectedMount}`,
    consequence,
  );
  for (const token of masked
    .slice(innerOpen, callIndex)
    .matchAll(/(?<![\p{ID_Continue}$#.])(break|continue)(?![\p{ID_Continue}$])/gu)) {
    if (braceDepthAt(masked, mountBodyOpen, innerOpen + token.index) === 2) {
      refuse(
        `unparseable external mount refused: ${label} has ${token[1]} ` +
          `before app.route(...) external mount inside its ` +
          `conditional block in ${expectedMount}, so ${consequence} ` +
          "(gate 8267354533 F-01)",
      );
    }
  }
  const blockEnd = balancedEnd(masked, innerOpen);
  if (blockEnd === -1 || blockEnd > mountEnd) refuseNested();
  const afterBlock = masked.slice(blockEnd).match(/^\s*(else)(?![\p{ID_Continue}$])/u);
  if (afterBlock) {
    refuse(
      `unparseable external mount refused: ${label} app.route call ` +
        `is only in a nested or conditional statement inside ` +
        `${expectedMount} whose if block has an else branch, not ` +
        "a plain top-level if (condition) { ... } conditional " +
        "mount without else, so the external mount cannot be " +
        "proven to execute as inventoried (gate 8267354533 F-01)",
    );
  }
  return { conditional: true, condition };
}

function balancedEnd(masked, open) {
  const pairs = { "(": ")", "{": "}", "[": "]" };
  if (!pairs[masked[open]]) return -1;
  const stack = [pairs[masked[open]]];
  for (let i = open + 1; i < masked.length; i += 1) {
    const ch = masked[i];
    if (pairs[ch]) stack.push(pairs[ch]);
    else if (ch === ")" || ch === "}" || ch === "]") {
      if (stack.pop() !== ch) return -1;
      if (stack.length === 0) return i + 1;
    }
  }
  return -1;
}

/**
 * Resolve `path` and refuse unless it stays inside `rootReal`.
 * Symlinks anywhere on the scanned path are refused outright
 * (§5.2 symlink traversal), even when they point back inside:
 * the plan must describe the tree that is actually there.
 */
function contained(rootReal, path, label) {
  // Every component below the root, no-follow: an intermediate
  // symlink is refused even when it resolves back inside.
  const relToRoot = relative(rootReal, path);
  let cursor = rootReal;
  for (const part of relToRoot.split(sep).filter(Boolean)) {
    cursor = join(cursor, part);
    if (lstatSync(cursor).isSymbolicLink()) {
      refuse(`symlink traversal refused: ${label}`);
    }
  }
  const real = realpathSync(path);
  const rel = relative(rootReal, real);
  if (rel.startsWith(`..${sep}`) || rel === ".." || resolve(real) === resolve(rootReal, "..")) {
    refuse(`path escape refused: ${label} resolves outside the api root`);
  }
  return real;
}

/** True when the path exists at all, dangling symlink included. */
function present(path) {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    if (error && error.code === "ENOENT") return false;
    throw error;
  }
}

function readContained(rootReal, path, label) {
  contained(rootReal, path, label);
  return readFileSync(path, "utf8");
}

/** Route/mount paths: absolute, kebab segments, :camelCase params only. */
function checkRoutePath(path, label) {
  if (typeof path !== "string" || !path.startsWith("/")) {
    refuse(`route path escape refused: ${label} path ${JSON.stringify(path)} is not absolute`);
  }
  if (path.includes("\\") || path.includes("//") || (path.length > 1 && path.endsWith("/"))) {
    refuse(`route path escape refused: ${label} path ${JSON.stringify(path)} is not normalised`);
  }
  for (const segment of path.split("/").slice(1)) {
    if (segment === "") continue; // the root mount "/"
    if (segment === ".." || segment === ".") {
      refuse(`route path escape refused: ${label} path ${JSON.stringify(path)} traverses`);
    }
    if (!KEBAB.test(segment) && !PARAM.test(segment)) {
      refuse(
        `route path refused: ${label} segment ${JSON.stringify(segment)} is not kebab-case or :camelCase`,
      );
    }
  }
}

/**
 * A Unicode-escaped identifier (`\u0061pp`, `app.\u0072oute`) is
 * the same identifier to the runtime but invisible to the plain
 * declaration scans, so a mount spelled that way would be silently
 * omitted. Masked source has strings/comments/regexes blanked, so
 * a remaining `\u` escape is identifier spelling: decode escapes
 * and refuse when decoding creates a declaration keyword the plain
 * scan did not see. Escapes forming no keyword stay harmless.
 */
function refuseEscapedDeclaration(masked, label, keywords) {
  // Any surviving backslash in masked code is identifier spelling
  // (strings/comments/regexes are blanked): refuse outright, so
  // escaped duplicate keys and unlisted keywords cannot slip past.
  if (masked.includes("\\")) {
    refuse(
      `unparseable source refused: ${label} uses a Unicode-escaped identifier, ` +
        "which cannot be inventoried statically",
    );
  }
  if (!masked.includes("\\u")) return;
  const decoded = masked.replace(
    /\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})/g,
    (_, braced, plain) => {
      const code = Number.parseInt(braced ?? plain, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : "�";
    },
  );
  for (const keyword of keywords) {
    const pattern = new RegExp(`(?<![\\p{ID_Continue}$#])${keyword}(?![\\p{ID_Continue}$])`, "gu");
    const seen = [...masked.matchAll(pattern)].length;
    const actual = [...decoded.matchAll(pattern)].length;
    if (actual > seen) {
      refuse(
        `unparseable source refused: ${label} spells ${keyword} with a ` +
          "Unicode-escaped identifier, which cannot be inventoried statically",
      );
    }
  }
}

const OVERRIDES_FILE = "route-registry.overrides.json";

/**
 * Load and validate route-registry.overrides.json (absent = no
 * overrides). Every entry must be exactly { kind, module, target,
 * value, reason } with a non-empty reason (khni decision 7, #420);
 * anything malformed refuses instead of being silently ignored.
 * Returned entries carry a `used` flag: an override that matches
 * no out-of-prefix route/mount (wrong target/value, stale, or
 * unneeded inside the owned prefix) refuses after the scan.
 */
function loadOverrides(rootReal, moduleNames) {
  const path = join(rootReal, OVERRIDES_FILE);
  if (!present(path)) return [];
  const label = OVERRIDES_FILE;
  if (!lstatSync(path).isFile()) {
    refuse(`route override refused: ${label} is not a regular file`);
  }
  const raw = readContained(rootReal, path, label);
  // JSON.parse silently keeps the last of duplicate keys, so a
  // reasonless first "reason" could hide behind a second one:
  // refuse any object with a repeated key, scanning raw text with
  // string/escape awareness.
  {
    const stack = [];
    let i = 0;
    const readString = () => {
      let out = "";
      i += 1;
      while (i < raw.length && raw[i] !== '"') {
        if (raw[i] === "\\") {
          out += raw.slice(i, i + 2);
          i += 2;
        } else {
          out += raw[i];
          i += 1;
        }
      }
      i += 1;
      try {
        return JSON.parse(`"${out}"`);
      } catch {
        return out;
      }
    };
    while (i < raw.length) {
      const ch = raw[i];
      if (ch === '"') {
        const text = readString();
        let j = i;
        while (j < raw.length && /\s/.test(raw[j])) j += 1;
        const top = stack[stack.length - 1];
        if (raw[j] === ":" && top instanceof Set) {
          if (top.has(text)) {
            refuse(
              `route override refused: ${label} repeats key ` +
                `${JSON.stringify(text)}, so an entry cannot hide behind ` +
                "a duplicate key",
            );
          }
          top.add(text);
        }
        continue;
      }
      if (ch === "{") stack.push(new Set());
      else if (ch === "[") stack.push(null);
      else if (ch === "}" || ch === "]") stack.pop();
      i += 1;
    }
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    if (error instanceof Refusal) throw error;
    refuse(`route override refused: ${label} is not valid JSON`);
  }
  if (
    parsed === null ||
    typeof parsed !== "object" ||
    Array.isArray(parsed) ||
    Object.keys(parsed).length !== 1 ||
    !Object.hasOwn(parsed, "overrides") ||
    !Array.isArray(parsed.overrides)
  ) {
    refuse(
      `route override refused: ${label} must be exactly ` +
        '{ "overrides": [ ... ] }',
    );
  }
  const seen = new Map();
  return parsed.overrides.map((entry, i) => {
    const at = `${label} entry #${i + 1}`;
    if (
      entry === null ||
      typeof entry !== "object" ||
      Array.isArray(entry) ||
      Object.keys(entry).length !== 5 ||
      !["kind", "module", "target", "value", "reason"].every((key) =>
        Object.hasOwn(entry, key),
      )
    ) {
      refuse(
        `route override refused: ${at} must have exactly kind, module, ` +
          "target, value and reason",
      );
    }
    const { kind, module, target, value, reason } = entry;
    for (const [field, fieldValue] of Object.entries(entry)) {
      if (
        typeof fieldValue !== "string" ||
        fieldValue.trim() === "" ||
        /[\u0000-\u001f\u007f]/.test(fieldValue)
      ) {
        refuse(
          `route override refused: ${at} ${field} must be a non-empty ` +
            "string without control characters" +
            (field === "reason"
              ? "; a reasonless override is never accepted"
              : ""),
        );
      }
    }
    // A reason of only invisible/format characters (ZWSP, word
    // joiner, tag characters, combining marks) is reasonless in
    // effect and invisible in the plan: require a letter or digit,
    // and refuse format/control/line-separator characters that
    // could spoof or reorder the echoed plan entry.
    if (
      !/[\p{L}\p{N}]/u.test(reason) ||
      /[\p{Cf}\p{Cc}\p{Zl}\p{Zp}]/u.test(reason)
    ) {
      refuse(
        `route override refused: ${at} reason must contain a letter or ` +
          "digit and no invisible format, control or line-separator " +
          "characters; a reasonless override is never accepted",
      );
    }
    if (kind !== "local-route" && kind !== "external-mount") {
      refuse(
        `route override refused: ${at} kind ${JSON.stringify(kind)} is ` +
          'not "local-route" or "external-mount"',
      );
    }
    if (!KEBAB.test(module) || !moduleNames.includes(module)) {
      refuse(
        `route override refused: ${at} module ${JSON.stringify(module)} ` +
          "is not a module in this tree",
      );
    }
    if (kind === "local-route") {
      const match = target.match(/^([a-z]+) ([a-z][a-zA-Z0-9]*)$/);
      if (!match || !METHODS.has(match[1])) {
        refuse(
          `route override refused: ${at} target ${JSON.stringify(target)} ` +
            'must be exactly "<method> <operationId>"',
        );
      }
    } else if (!/^[A-Za-z_$][\w$]*$/.test(target)) {
      refuse(
        `route override refused: ${at} target ${JSON.stringify(target)} ` +
          "must be exactly one factory identifier",
      );
    }
    checkRoutePath(value, at);
    const identity = `${kind} ${module} ${target}`.toLowerCase();
    if (seen.has(identity)) {
      refuse(
        `route override refused: ${at} duplicates entry #${seen.get(identity)} ` +
          `(${kind} ${module} ${JSON.stringify(target)}, case-folded)`,
      );
    }
    seen.set(identity, i + 1);
    return { kind, module, target, value, reason, used: false };
  });
}

/**
 * The override matching one exact out-of-prefix identity, or null.
 * Matching is exact on kind + module + target + value: a wrong
 * target or value never matches, and the unmatched entry then
 * refuses as unused after the scan.
 */
function matchOverride(overrides, kind, module, target, value) {
  const found = overrides.find(
    (o) =>
      o.kind === kind &&
      o.module === module &&
      o.target === target &&
      o.value === value,
  );
  if (found) found.used = true;
  return found ?? null;
}

function parseRoutes(source, label, moduleName, overrides) {
  const masked = maskNonCode(source);
  refuseEscapedDeclaration(masked, label, ["createRoute", "route"]);
  // Mounts belong in hono-routes/index.ts, the one file the
  // external-mount scan inventories; a `.route` mount spelled in a
  // route file would be invisible to the plan.
  if (/\.\s*route(?![\p{ID_Continue}$])/u.test(masked)) {
    refuse(
      `unparseable external mount refused: ${label} references .route ` +
        "in a route file, where a mount cannot be inventoried",
    );
  }
  if (/\bReflect\s*\.|\beval\s*\(|\bimport\s*\(/.test(masked)) {
    refuse(
      `unparseable source refused: ${label} uses Reflect/eval/dynamic import, ` +
        "so a route cannot be proven absent",
    );
  }
  const starts = [
    ...masked.matchAll(
      /(?<![\p{ID_Continue}$#.])createRoute(?![\p{ID_Continue}$])\s*\(/gu,
    ),
  ].map((m) => m.index);
  // The one ambient form allowed beside the named import is the
  // fixture declaration `declare const createRoute: <type>;`:
  // top-level, at most one, never beside a named import, and its
  // statement carries no initializer, second declarator or second
  // createRoute token. Anything else spelled with declare refuses.
  const declaredTokens = new Set();
  const declarations = [
    ...masked.matchAll(
      /(?<![\p{ID_Continue}$#.])declare\s+const\s+createRoute\s*:/gu,
    ),
  ];
  if (declarations.length > 1) {
    refuse(
      `unparseable route identity refused: ${label} references createRoute ` +
        "outside its named import, ambient declaration and canonical calls",
    );
  }
  if (declarations.length === 1) {
    const decl = declarations[0];
    const lineStart = masked.lastIndexOf("\n", decl.index - 1) + 1;
    let depth = 0;
    for (const ch of masked.slice(0, decl.index)) {
      if ("({[".includes(ch)) depth += 1;
      if (")}]".includes(ch)) depth -= 1;
    }
    let end = -1;
    let stmtDepth = 0;
    let bad = depth !== 0 || masked.slice(lineStart, decl.index).trim() !== "";
    for (let i = decl.index + decl[0].length; i < masked.length && !bad; i += 1) {
      const ch = masked[i];
      if ("({[".includes(ch)) stmtDepth += 1;
      else if (")}]".includes(ch)) stmtDepth -= 1;
      else if (stmtDepth === 0 && ch === ";") { end = i; break; }
      else if (stmtDepth === 0 && ch === ",") bad = true;
      else if (ch === "=" && masked[i + 1] !== ">") bad = true;
    }
    if (end === -1) bad = true;
    if (
      !bad &&
      /(?<![\p{ID_Continue}$])createRoute(?![\p{ID_Continue}$])/u.test(
        masked.slice(decl.index + decl[0].length, end),
      )
    ) bad = true;
    if (
      !bad &&
      /\bimport\b[^;{}]*\{[^}]*\bcreateRoute\b/.test(masked)
    ) bad = true;
    if (bad) {
      refuse(
        `unparseable route identity refused: ${label} references createRoute ` +
          "outside its named import, ambient declaration and canonical calls",
      );
    }
    declaredTokens.add(decl.index + decl[0].lastIndexOf("createRoute"));
  }
  // Every createRoute token must be the named import, that ambient
  // declaration, or a canonical call: an alias (`createRoute as cr`,
  // `const cr = createRoute`), optional call or member call could
  // declare an unscanned route.
  for (const token of masked.matchAll(
    /(?<![\p{ID_Continue}$])createRoute(?![\p{ID_Continue}$])/gu,
  )) {
    const before = masked.slice(Math.max(0, token.index - 200), token.index);
    const after = masked.slice(token.index + "createRoute".length);
    const inImport =
      /\bimport\b[^;{}]*\{[^}]*$/.test(before) && !/\bas\s*$/.test(before);
    const declared = declaredTokens.has(token.index);
    const canonicalCall = /^\s*\(/.test(after) && !/[.#]\s*$/.test(before);
    if (!inImport && !declared && !canonicalCall) {
      refuse(
        `unparseable route identity refused: ${label} references createRoute ` +
          "outside its named import, ambient declaration and canonical calls",
      );
    }
    if (inImport && /^\s+as\b/.test(after)) {
      refuse(
        `unparseable route identity refused: ${label} aliases the createRoute import`,
      );
    }
  }
  if (starts.length === 0) {
    refuse(`unparseable route identity refused: ${label} declares no createRoute`);
  }
  if (starts.length > 1) {
    refuse(
      `route shape refused: ${label} declares ${starts.length} createRoute ` +
        "declarations; exactly one createRoute declaration per *.route.ts " +
        "is the documented one-endpoint-per-file shape (gate 8266430219 F-02)",
    );
  }
  // Each declaration must bind a const identity, so a registration
  // can be tied to exactly the parsed createRoute (gate B1): a
  // bare, returned, default-exported or expression createRoute
  // could be registered under an identity the plan never sees.
  const declaredRoutes = starts.map((start) => {
    const before = masked.slice(Math.max(0, start - 200), start);
    const match = before.match(
      /(?:^|[;{}])\s*(export\s+)?const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*$/,
    );
    if (!match) {
      refuse(
        `unparseable route identity refused: ${label} createRoute is not ` +
          "bound to a const identity, so its registration cannot be proven",
      );
    }
    return { ident: match[2], exported: match[1] !== undefined, registrations: 0 };
  });
  if (new Set(declaredRoutes.map((d) => d.ident)).size !== declaredRoutes.length) {
    refuse(
      `unparseable route identity refused: ${label} declares one route ` +
        "identity more than once",
    );
  }
  const routes = starts.map((start, i) => {
    const open = masked.indexOf("{", start);
    if (open === -1) {
      refuse(`unparseable route identity refused: ${label} createRoute #${i + 1}`);
    }
    const paren = masked.indexOf("(", start);
    if (masked.slice(paren + 1, open).trim() !== "") {
      refuse(
        `unparseable route identity refused: ${label} createRoute #${i + 1} ` +
          "does not take one inline object literal",
      );
    }
    const [from, to] = balancedSlice(masked, open, label);
    const objectMasked = masked.slice(from, to);
    const object = source.slice(from, to);
    // One spread is admitted, by name and place only: the route
    // convention requires `...globalErrorResponses` last inside
    // `responses:` so 500 cannot be forgotten (tests/route-conventions
    // .mjs), and that spread sits inside the responses map, where it
    // cannot override the route identity fields this plan proves.
    // Every other spread - including that name at the top level, or
    // any other name inside responses - still refuses fail-closed.
    const responsesAt = objectMasked.search(/\bresponses\s*:\s*\{/);
    let responsesRange = null;
    if (responsesAt !== -1) {
      const openBrace = objectMasked.indexOf("{", responsesAt);
      responsesRange = balancedSlice(objectMasked, openBrace, label);
    }
    for (const spread of objectMasked.matchAll(/\.\.\./g)) {
      const admitted =
        responsesRange !== null &&
        spread.index > responsesRange[0] &&
        spread.index < responsesRange[1] &&
        /^\.\.\.globalErrorResponses(?![\w$])/.test(
          objectMasked.slice(spread.index),
        );
      if (!admitted) {
        refuse(
          `unparseable route identity refused: ${label} createRoute #${i + 1} ` +
            "uses a spread, so its identity is not statically provable",
        );
      }
    }
    const field = (name) => {
      const tokens = [
        ...objectMasked.matchAll(
          new RegExp(`(?<![\\p{ID_Continue}$])${name}(?![\\p{ID_Continue}$])`, "gu"),
        ),
      ];
      if (tokens.length !== 1) {
        refuse(
          `unparseable route identity refused: ${label} createRoute #${i + 1} ` +
            `mentions ${name} ${tokens.length} times, so its identity is not statically provable`,
        );
      }
      if (
        new RegExp(`\\[\\s*(["'\`])${name}\\1\\s*\\]\\s*:`).test(object)
      ) {
        refuse(
          `unparseable route identity refused: ${label} createRoute #${i + 1} ` +
            `uses a computed ${name} key`,
        );
      }
      const keys = [...objectMasked.matchAll(new RegExp(`\\b${name}\\s*:`, "g"))];
      if (keys.length !== 1) {
        refuse(
          `unparseable route identity refused: ${label} createRoute #${i + 1} ` +
            `needs exactly one static ${name}`,
        );
      }
      // The value must be one complete string literal: a following
      // operator (concatenation, computed value) is a refusal, not
      // a truncated identity.
      const match = object
        .slice(keys[0].index)
        .match(new RegExp(`^${name}\\s*:\\s*"([^"]*)"\\s*[,}]`));
      if (!match) {
        refuse(
          `unparseable route identity refused: ${label} createRoute #${i + 1} ` +
            `${name} is not one static string literal`,
        );
      }
      return match[1];
    };
    const method = field("method");
    const path = field("path");
    const operationId = field("operationId");
    if (!METHODS.has(method)) {
      refuse(`route method refused: ${label} method ${JSON.stringify(method)}`);
    }
    checkRoutePath(path, label);
    if (!/^[a-z][a-zA-Z0-9]*$/.test(operationId)) {
      refuse(
        `operationId refused: ${label} operationId ${JSON.stringify(operationId)} ` +
          "is not camelCase",
      );
    }
    let override = null;
    if (path !== `/${moduleName}` && !path.startsWith(`/${moduleName}/`)) {
      override = matchOverride(
        overrides,
        "local-route",
        moduleName,
        `${method} ${operationId}`,
        path,
      );
      if (!override) {
        refuse(
          `route ownership refused: ${label} declares ${method} ${JSON.stringify(path)} ` +
            `outside the ${moduleName} owned prefix and no matching override ` +
            `(exact target "${method} ${operationId}", value ${JSON.stringify(path)}, ` +
            `non-empty reason) is recorded in ${OVERRIDES_FILE}`,
        );
      }
    }
    const route = { method, path, operationId };
    if (override) {
      route.override = {
        target: override.target,
        value: override.value,
        reason: override.reason,
      };
    }
    return route;
  });
  refuseUninventoriedRegistration(source, masked, label, declaredRoutes, routes);
  const register = proveRegisterExport(masked, label, declaredRoutes[0], routes[0]);
  return { routes, register };
}

/**
 * Gate B1: a route file registers only its declared createRoute.
 * The accepted shapes, as plain statements inside a
 * register<Name>Route(app, ...) function, are exactly
 * `app.openapi(<declared const>, handler)` and
 * `app.use("<declared route path>", middleware)`. Every other
 * registration form refuses fail-closed: direct/aliased/renamed
 * receiver method calls (get/post/put/patch/delete/head/options/
 * all/on/basePath/openapi/use/route), optional chaining, computed
 * members, destructured or bare handler methods, passing `app`
 * anywhere else, an imported route identity, or registering one
 * declaration twice. Narrow non-registration member calls stay
 * legal in handler code: context/Map-style `.get`/`.delete` with
 * one non-path argument, `.head`/`.options` with at most one
 * non-path argument, Promise.all, and two-argument `.on` event
 * subscription whose first argument is not an HTTP method or path.
 */
function refuseUninventoriedRegistration(source, masked, label, declaredRoutes, routes) {
  const fail = (what) =>
    refuse(
      `unparseable route registration refused: ${label} ${what}, so a ` +
        "route registration cannot be proven inventoried",
    );
  const byIdent = new Map(
    declaredRoutes.map((d, i) => [d.ident, { ...d, path: routes[i].path, index: i }]),
  );
  const declaredPaths = new Set(routes.map((r) => r.path));
  // A declared identity must be declared exactly once: shadowing
  // it (`const route = importedRoute` inside the register
  // function, a parameter or import of the same name) would let
  // app.openapi(<ident>, ...) register a different route than
  // the parsed declaration while looking tied to it.
  for (const declared of declaredRoutes) {
    const ident = declared.ident;
    const declarations = [
      ...masked.matchAll(
        new RegExp(
          `(?<![\\p{ID_Continue}$#.])(?:const|let|var|function|class)\\s+${ident}(?![\\p{ID_Continue}$])`,
          "gu",
        ),
      ),
    ];
    const imported = new RegExp(
      `\\bimport\\b[^;{}]*\\{[^}]*\\b${ident}\\b[^}]*\\}`,
    ).test(masked);
    const parameter =
      new RegExp(`[(,]\\s*${ident}\\s*:`).test(masked) ||
      new RegExp(`(?<![\\p{ID_Continue}$#.])${ident}\\s*=>`, "u").test(masked) ||
      new RegExp(`\\bcatch\\s*\\(\\s*${ident}\\s*\\)`).test(masked) ||
      [...masked.matchAll(/\bfunction\s*[A-Za-z_$][A-Za-z0-9_$]*\s*\(([^)]*)\)/g)].some(
        (fn) =>
          fn[1]
            .split(",")
            .some((param) =>
              new RegExp(`^\\s*${ident}\\s*(?::|=|\\?|$)`).test(param),
            ),
      );
    // Destructured and nested bindings shadow the same way an
    // ordinary redeclaration does (gate 8265007369 F-01):
    // `const { getMeRoute } = otherRoutes` in a nested block,
    // `const [getMeRoute] = list`, a destructured parameter
    // `({ getMeRoute }: deps)`, an assignment pattern
    // `({ getMeRoute } = otherRoutes)` or a plain parameter of
    // a method/arrow/catch would let app.openapi(<ident>, ...)
    // register a different route object than the parsed
    // declaration. Conservatively refuse every binding pattern
    // that binds the identity, wherever it nests; a property
    // key (`{ getMeRoute: other }`) binds nothing and a member
    // reference (`.getMeRoute`) is not a binding.
    const boundInPattern = (pattern) => {
      for (const token of pattern.matchAll(
        new RegExp(
          `(?<![\\p{ID_Continue}$])${ident}(?![\\p{ID_Continue}$])`,
          "gu",
        ),
      )) {
        const before = pattern.slice(0, token.index).replace(/\s+$/, "");
        const after = pattern
          .slice(token.index + ident.length)
          .replace(/^\s+/, "");
        if (before.endsWith(".")) continue;
        if (after.startsWith(":")) continue;
        return true;
      }
      return false;
    };
    let destructured = false;
    for (const decl of masked.matchAll(/\b(?:const|let|var)\s*([{[])/g)) {
      const open = decl.index + decl[0].length - 1;
      const end = balancedEnd(masked, open);
      if (end > 0 && boundInPattern(masked.slice(open, end))) {
        destructured = true;
      }
    }
    for (let i = 0; i < masked.length && !destructured; i += 1) {
      if (masked[i] !== "{" && masked[i] !== "[") continue;
      const end = balancedEnd(masked, i);
      if (
        end > 0 &&
        /^\s*=(?![=>])/.test(masked.slice(end)) &&
        boundInPattern(masked.slice(i, end))
      ) {
        destructured = true;
      }
    }
    let parameterBinding = false;
    for (let i = 0; i < masked.length && !parameterBinding; i += 1) {
      if (masked[i] !== "(") continue;
      const end = balancedEnd(masked, i);
      if (end < 0) continue;
      // A parameter list is followed by a body or an arrow
      // (optionally via a return-type annotation); a call's
      // argument list is not. Control-flow parentheses bind
      // nothing except catch, whose binding is a parameter.
      if (
        !/^\s*(?::(?:[^{};=]|\{[^{}]*\})*?)?(?:=>|\{)/.test(
          masked.slice(end),
        )
      ) {
        continue;
      }
      const beforeWord = masked
        .slice(0, i)
        .match(/([A-Za-z_$][A-Za-z0-9_$]*)\s*$/)?.[1];
      if (["if", "while", "switch", "with", "for"].includes(beforeWord)) {
        continue;
      }
      const params = masked.slice(i + 1, end - 1);
      const parts = [];
      let depth = 0;
      let partStart = 0;
      for (let j = 0; j < params.length; j += 1) {
        if ("({[".includes(params[j])) depth += 1;
        else if (")}]".includes(params[j])) depth -= 1;
        else if (params[j] === "," && depth === 0) {
          parts.push(params.slice(partStart, j));
          partStart = j + 1;
        }
      }
      parts.push(params.slice(partStart));
      for (const part of parts) {
        const param = part.trim();
        if (param.startsWith("{") || param.startsWith("[")) {
          const patternEnd = balancedEnd(param, 0);
          if (
            patternEnd > 0 &&
            boundInPattern(param.slice(0, patternEnd))
          ) {
            parameterBinding = true;
          }
        } else if (
          new RegExp(
            `^(?:(?:public|private|protected|readonly|override)\\s+)*` +
              `(?:\\.\\.\\.)?${ident}\\s*(?::|=|\\?|$)`,
          ).test(param)
        ) {
          parameterBinding = true;
        }
      }
    }
    if (
      declarations.length !== 1 ||
      imported ||
      parameter ||
      destructured ||
      parameterBinding
    ) {
      fail(
        `declared route ${ident} is shadowed, imported or redeclared ` +
          "(including by a destructured or nested binding), so its " +
          "registration identity cannot be proven",
      );
    }
  }
  // A register function that takes a parameter names it app; a
  // renamed first parameter could register through the alias.
  for (const decl of masked.matchAll(
    /(?:function\s+|(?:const|let|var)\s+)(register[A-Z][A-Za-z0-9]*Route)\s*(?:=\s*(?:async\s*)?)?\(\s*([^)]*)/g,
  )) {
    const params = decl[2].trim();
    if (params !== "" && !/^app\s*:/.test(params)) {
      fail(
        `register function ${decl[1]} first parameter is not named app`,
      );
    }
  }
  if (/\bnew\s+(?:Hono|OpenAPIHono|[A-Za-z_$][A-Za-z0-9_$]*Hono)\b/.test(masked)) {
    fail("constructs a Hono app inside a route file");
  }
  // Destructured handler method (`const { get } = router`) and
  // computed-member calls (`router[k](...)`, `router["get"](...)`)
  // leave no plain member reference to inventory.
  if (
    /\{[^}]*\b(?:route|get|post|put|patch|delete|head|options|all|use|on|basePath|openapi)\b[^}]*\}\s*=/u.test(
      masked,
    )
  ) {
    fail("destructures a handler method");
  }
  if (/\]\s*(?:\?\s*\.\s*)?\(/.test(masked)) {
    fail("calls through a computed member");
  }
  if (
    /\[\s*(["'`])(?:route|get|post|put|patch|delete|head|options|all|use|on|basePath|openapi)\1\s*\]/.test(
      source,
    ) ||
    /\[\s*["'][^"']*["']\s*\+/.test(source)
  ) {
    fail("uses a computed handler-method member");
  }
  // Bare handler-method calls (`get("/admin", handler)` after a
  // destructure or import) register invisibly.
  for (const call of masked.matchAll(
    /(?<![\p{ID_Continue}$#.\]])(route|get|post|put|patch|delete|head|options|all|use|on|basePath|openapi)\s*\(/gu,
  )) {
    const before = masked.slice(Math.max(0, call.index - 40), call.index);
    if (!/\bfunction\s+$/.test(before)) {
      fail(`calls bare ${call[1]}(...) outside a declared registration`);
    }
  }
  // Member-method aliasing without a call (`const g = router.get`)
  // and .call/.apply/.bind on a handler method.
  if (
    /\.\s*(?:route|get|post|put|patch|delete|head|options|all|use|on|basePath|openapi)\s*\.\s*(?:call|apply|bind)\s*\(/u.test(
      masked,
    ) ||
    /(?:const|let|var)\s+[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*[A-Za-z_$][A-Za-z0-9_$]*\s*\.\s*(?:route|post|put|patch|all|use|on|basePath|openapi)(?![\p{ID_Continue}$])(?!\s*\()/u.test(
      masked,
    )
  ) {
    fail("aliases a handler method");
  }
  const argShape = (openParen) => {
    // Top-level argument count and first-argument source text.
    let depth = 0;
    let commas = 0;
    let firstEnd = -1;
    for (let i = openParen; i < masked.length; i += 1) {
      const ch = masked[i];
      if ("({[".includes(ch)) depth += 1;
      else if (")}]".includes(ch)) {
        depth -= 1;
        if (depth === 0) {
          if (firstEnd === -1) firstEnd = i;
          // Source, not masked: a lone string argument masks to spaces.
          const inner = source.slice(openParen + 1, i).trim();
          return {
            count: inner === "" ? 0 : commas + 1,
            first: source.slice(openParen + 1, firstEnd).trim(),
          };
        }
      } else if (ch === "," && depth === 1) {
        if (firstEnd === -1) firstEnd = i;
        commas += 1;
      }
    }
    fail("has an unbalanced registration call");
    return { count: 0, first: "" };
  };
  const staticString = (text) => {
    const match = text.match(/^"([^"]*)"$/) ?? text.match(/^'([^']*)'$/);
    return match ? match[1] : null;
  };
  const pathLike = (text) => {
    const value = staticString(text);
    return value !== null && value.startsWith("/");
  };
  const routerNamed = (receiver) =>
    receiver !== null && /^(?:app|router|server|hono)$/i.test(receiver);
  for (const call of masked.matchAll(
    /(\?\s*)?\.\s*(route|get|post|put|patch|delete|head|options|all|use|on|basePath|openapi)(?![\p{ID_Continue}$])\s*(\?\s*\.\s*)?\(/gu,
  )) {
    const method = call[2];
    const optional = call[1] !== undefined || call[3] !== undefined;
    const beforeDot = masked.slice(0, call.index);
    const receiver =
      beforeDot.match(/([A-Za-z_$][A-Za-z0-9_$]*)\s*$/)?.[1] ?? null;
    const openParen = call.index + call[0].length - 1;
    const { count, first } = argShape(openParen);
    if (receiver === "app" && (method === "openapi" || method === "use")) {
      if (optional) fail(`registers via optional-chained app.${method}`);
      // Plain statement only: a returned/assigned/chained
      // registration hands the app onward uninventoried.
      const appStart = beforeDot.length - receiver.length;
      const stmtBefore = masked.slice(0, appStart);
      if (!/(?:^|[;{}])\s*$/.test(stmtBefore)) {
        fail(`app.${method} registration is not a plain statement`);
      }
      if (method === "openapi") {
        const declared = byIdent.get(first);
        if (!declared || count < 2) {
          fail(
            `app.openapi(${first || "?"}, ...) does not register a ` +
              "createRoute declared in this file",
          );
        }
        declaredRoutes[declared.index].registrations += 1;
      } else {
        const value = staticString(first);
        if (value === null || !declaredPaths.has(value) || count < 2) {
          fail(
            `app.use(${first || "?"}, ...) is not middleware on a ` +
              "route path declared in this file",
          );
        }
      }
      continue;
    }
    if (method === "get" || method === "delete") {
      if (
        !routerNamed(receiver) &&
        (receiver === "c" || receiver === "context" || receiver === "ctx" ||
          (count === 1 && !pathLike(first)))
      ) {
        continue;
      }
      fail(`registers via ${receiver ?? "computed receiver"}.${method}(...)`);
    }
    if (method === "head" || method === "options") {
      if (!routerNamed(receiver) && count <= 1 && !pathLike(first)) continue;
      fail(`registers via ${receiver ?? "computed receiver"}.${method}(...)`);
    }
    if (method === "all") {
      if (receiver === "Promise" && count === 1) continue;
      fail(`registers via ${receiver ?? "computed receiver"}.all(...)`);
    }
    if (method === "on") {
      const value = staticString(first);
      if (
        !routerNamed(receiver) &&
        count === 2 &&
        value !== null &&
        !/^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(value) &&
        !value.startsWith("/")
      ) {
        continue;
      }
      fail(`registers via ${receiver ?? "computed receiver"}.on(...)`);
    }
    fail(`registers via ${receiver ?? "computed receiver"}.${method}(...)`);
  }
  // Every app token is the register parameter or the receiver of
  // a validated app.openapi/app.use statement above. Aliasing,
  // passing, returning or wrapping app registers invisibly.
  for (const token of masked.matchAll(
    /(?<![\p{ID_Continue}$#.])app(?![\p{ID_Continue}$])/gu,
  )) {
    const before = masked.slice(Math.max(0, token.index - 200), token.index);
    const after = masked.slice(token.index + "app".length);
    const isParam =
      /register[A-Z][A-Za-z0-9]*Route\s*(?:=\s*(?:async\s*)?)?\(\s*$/.test(
        before,
      ) && /^\s*:/.test(after);
    const isReceiver = /^\s*\.\s*(?:openapi|use)\s*\(/.test(after);
    if (!isParam && !isReceiver) {
      fail(
        "references app outside its register parameter and declared " +
          "app.openapi/app.use registrations",
      );
    }
  }
  for (const declared of declaredRoutes) {
    if (declared.registrations > 1) {
      fail(`registers declared route ${declared.ident} more than once`);
    }
    if (declared.registrations === 0) {
      refuse(
        `unregistered route declaration refused: ${label} declared ` +
          `route ${declared.ident} is not registered via app.openapi ` +
          "in this file; export alone is not registration " +
          "(gate 8266430219 F-01)",
      );
    }
  }
}

/**
 * Gate 8266430219 F-01 (route-file half): the single declared
 * route must be registered by the file's single exported
 * register<Name>Route(app, ...) function, as one plain
 * top-level app.openapi(<declared ident>, handler) statement in
 * its body. Accepted declarations mirror the mount proof: an
 * (optionally exported) function declaration or const/let/var
 * arrow/function expression, exported inline or by one identity
 * local export list. Async/generator, ambient, type-only,
 * aliased, re-exported, duplicated or unexported register
 * functions refuse, as does any other register<Name>Route token
 * in the file (a second register function, a recursive or
 * top-level call, an import of the name): none of those proves
 * the mount's delegation registers exactly this declaration
 * exactly once. Returns the register identity for the mount
 * cross-check.
 */
function proveRegisterExport(masked, label, declared, route) {
  const fail = (detail) =>
    refuse(
      `unregistered route declaration refused: ${label} declares ` +
        `${declared.ident} (${route.method} ${route.path} ` +
        `operationId=${route.operationId}) but ${detail}, so its ` +
        "registration cannot be proven reachable from the module " +
        "mount (gate 8266430219 F-01)",
    );
  const declarations = [
    ...masked.matchAll(
      /(?<![\p{ID_Continue}$#.])(export\s+)?(?:(async)\s+)?function\s*(\*)?\s*(register[A-Z][A-Za-z0-9]*Route)\s*\(|(?<![\p{ID_Continue}$#.])(export\s+)?(?:const|let|var)\s+(register[A-Z][A-Za-z0-9]*Route)\s*(?::[^=;]+)?=\s*(async\s*)?(?:function\s*(\*)?\s*\(|\()/gu,
    ),
  ];
  if (declarations.length === 0) {
    fail(
      "exports no register<Name>Route(app, ...) function registering " +
        "it via app.openapi (export alone is not registration)",
    );
  }
  if (declarations.length > 1) {
    fail(
      `declares ${declarations.length} register<Name>Route functions; ` +
        "exactly one register function per route file is provable",
    );
  }
  const declaration = declarations[0];
  const name = declaration[4] ?? declaration[6];
  if (declaration[2] || declaration[3] || declaration[7] || declaration[8]) {
    fail(
      `declares ${name} async or as a generator, so calling it does ` +
        "not prove the registration runs",
    );
  }
  let exports =
    declaration[1] !== undefined || declaration[5] !== undefined ? 1 : 0;
  for (const list of masked.matchAll(/\bexport\s*(type\s+)?\{/g)) {
    const open = list.index + list[0].length - 1;
    const end = balancedEnd(masked, open);
    if (end < 0) fail("has an unclosed export list");
    const specs = masked
      .slice(open + 1, end - 1)
      .split(",")
      .map((spec) => spec.trim())
      .filter(Boolean);
    const mentions = specs.filter((spec) =>
      new RegExp(
        `(?<![\\p{ID_Continue}$])${name}(?![\\p{ID_Continue}$])`,
        "u",
      ).test(spec),
    );
    if (mentions.length === 0) continue;
    const reExport = /^\s*from\b/.test(masked.slice(end));
    if (
      list[1] !== undefined ||
      reExport ||
      mentions.length !== 1 ||
      mentions[0] !== name
    ) {
      fail(
        `exports ${name} only as a type, alias or re-export, not as ` +
          "the declared runtime symbol",
      );
    }
    exports += 1;
  }
  if (exports === 0) {
    fail(`does not export ${name} as a runtime symbol`);
  }
  if (exports > 1) {
    fail(`exports ${name} more than once`);
  }
  // Token invariant: the declaration name and the identity
  // export specifier are the only register<Name>Route tokens in
  // the file, so no second register function, shadow, import or
  // extra call can register (or fail to register) invisibly.
  const tokens = [
    ...masked.matchAll(
      /(?<![\p{ID_Continue}$#])register[A-Z][A-Za-z0-9]*Route(?![\p{ID_Continue}$])/gu,
    ),
  ];
  // Inline export: the declaration token only. Identity export
  // list: the declaration token plus the specifier token.
  const inlineExport =
    declaration[1] !== undefined || declaration[5] !== undefined;
  if (
    tokens.length !== (inlineExport ? 1 : 2) ||
    tokens.some((t) => t[0] !== name)
  ) {
    fail(
      "references a register<Name>Route identity outside the single " +
        `${name} declaration and its identity export, so an extra ` +
        "registration cannot be proven absent",
    );
  }
  const paramsOpen = declaration.index + declaration[0].length - 1;
  const paramsEnd = balancedEnd(masked, paramsOpen);
  if (paramsEnd < 0) fail(`declares ${name} without a provable body`);
  const params = masked.slice(paramsOpen + 1, paramsEnd - 1).trim();
  if (!/^app\s*:/.test(params)) {
    fail(`declares ${name} whose first parameter is not app`);
  }
  const body = masked
    .slice(paramsEnd)
    .match(/^\s*(?::(?:[^{};]|\{[^{}]*\})*?)?(?:=>\s*)?\{/);
  if (!body) {
    fail(`declares ${name} without a provable block body`);
  }
  const bodyOpen = paramsEnd + body[0].length - 1;
  const bodyEnd = balancedEnd(masked, bodyOpen);
  if (bodyEnd < 0) fail(`declares ${name} without a provable block body`);
  for (const token of masked.matchAll(
    /(?<![\p{ID_Continue}$#.])app(?![\p{ID_Continue}$])/gu,
  )) {
    if (token.index < declaration.index || token.index >= bodyEnd) {
      fail(`references app outside the exported ${name} body`);
    }
  }
  const openapi = masked.match(
    /(?<![\p{ID_Continue}$#.])app\s*\.\s*openapi\s*\(/u,
  );
  if (!openapi) {
    fail(`never registers it via app.openapi inside ${name}`);
  }
  if (openapi.index <= bodyOpen || openapi.index >= bodyEnd) {
    fail(
      `registers it via app.openapi outside the exported ${name} body`,
    );
  }
  if (braceDepthAt(masked, bodyOpen, openapi.index) !== 1) {
    fail(
      `registers it via app.openapi only in a nested or conditional ` +
        `statement inside ${name}, not as a plain top-level statement`,
    );
  }
  refuseExitBefore(
    masked,
    label,
    bodyOpen,
    openapi.index,
    `app.openapi(${declared.ident}, ...) in ${name}`,
  );
  return { name, ident: declared.ident };
}

function parseMountExport(source, label) {
  const clean = maskNonCode(source);
  refuseEscapedDeclaration(clean, label, ["export"]);
  if (/\bexport\s+default\b/.test(clean) || /\bexport\s*\*/.test(clean)) {
    refuse(
      `unparseable mount export refused: ${label} uses a default or star export, ` +
        "so a second mount cannot be proven absent",
    );
  }
  // The mount name may only arrive via the exact identity
  // re-export from the scanned hono-routes index. Every other
  // mount<Name>Routes token in masked code -- a local export
  // alias of a generically named import (`import { attachRoutes }
  // ...; export { attachRoutes as mountAuthModuleRoutes }`), an
  // undeclared local identity export, any declaration,
  // destructuring, generator, enum or namespace form, an import
  // binding, a CJS assignment -- binds a mount whose body the
  // route scan never inventories, so it refuses fail-closed
  // (§5.2). Export lists are brace-matched on masked code
  // (comments and strings are blanked there, so a `}` inside a
  // comment cannot truncate the list and comment-glued `as`
  // still splits); the module string is read from the original
  // source at the masked offsets. String-named specifiers are
  // invisible in masked code, so any quote inside an export
  // list refuses outright.
  const identityMounts = [];
  const typeTokenRanges = [];
  for (const match of clean.matchAll(/\bexport\s*(type\s+)?\{/g)) {
    const open = match.index + match[0].length - 1;
    let depth = 0;
    let close = -1;
    for (let i = open; i < clean.length; i += 1) {
      if (clean[i] === "{") depth += 1;
      if (clean[i] === "}") {
        depth -= 1;
        if (depth === 0) { close = i; break; }
      }
    }
    if (close < 0) {
      refuse(`unparseable mount export refused: ${label} has an unclosed export list`);
    }
    const inner = clean.slice(open + 1, close);
    if (/["']/.test(source.slice(open + 1, close))) {
      refuse(
        `unparseable mount export refused: ${label} uses a string-named ` +
          "export specifier, so a mount export cannot be proven absent",
      );
    }
    const specs = inner.split(",").map((x) => x.trim()).filter(Boolean);
    for (const spec of specs) {
      const sides = spec.split(/\bas\b/).map((x) => x.trim());
      if (sides.includes("default") && !match[1]) {
        refuse(
          `unparseable mount export refused: ${label} uses a default or star export, ` +
            "so a second mount cannot be proven absent",
        );
      }
    }
    if (match[1]) {
      typeTokenRanges.push([open, close]);
      continue; // type-only list: erased, no runtime mount
    }
    // Per-specifier type exports are erased too; record their
    // range so a type-only mount specifier reads as missing,
    // not as a bound mount. A value named `type`
    // (`export { type as mountXRoutes }`) is not type-only.
    let offset = open + 1;
    for (const part of inner.split(",")) {
      if (/^\s*type\s+(?!as\b)/.test(part)) {
        typeTokenRanges.push([offset, offset + part.length]);
      }
      offset += part.length + 1;
    }
    const after = clean.slice(close + 1);
    const from = after.match(/^\s*from\b/);
    if (!from) continue; // local export list: token invariant below
    // Masked code blanks the module string to spaces, so walk
    // the original source past whitespace/comments to its quote.
    let quoteAt = close + 1 + from[0].length;
    for (;;) {
      while (quoteAt < source.length && /\s/.test(source[quoteAt])) quoteAt += 1;
      if (source.startsWith("//", quoteAt)) {
        const nl = source.indexOf("\n", quoteAt);
        quoteAt = nl < 0 ? source.length : nl + 1;
        continue;
      }
      if (source.startsWith("/*", quoteAt)) {
        const end = source.indexOf("*/", quoteAt + 2);
        quoteAt = end < 0 ? source.length : end + 2;
        continue;
      }
      break;
    }
    const quote = source[quoteAt];
    if (quote !== '"' && quote !== "'") {
      refuse(
        `unparseable mount export refused: ${label} re-export source ` +
          "cannot be read statically",
      );
    }
    const endQuote = source.indexOf(quote, quoteAt + 1);
    const modulePath = endQuote < 0 ? "" : source.slice(quoteAt + 1, endQuote);
    if (!/^\.\/hono-routes(\/index)?(\.js)?$/.test(modulePath)) {
      refuse(
        `unparseable mount export refused: ${label} re-exports values from ` +
          `${JSON.stringify(modulePath)}, outside the scanned hono-routes index`,
      );
    }
    const claimsMount = specs.some((spec) => {
      if (/^type\s+(?!as\b)/.test(spec)) return false;
      const sides = spec.split(/\bas\b/).map((x) => x.trim());
      return MOUNT_EXPORT.test(sides[sides.length - 1]);
    });
    const identity =
      specs.length === 1 && MOUNT_EXPORT.test(specs[0]);
    if (claimsMount && !identity) {
      refuse(
        `unparseable mount export refused: ${label} re-export is not ` +
          "exactly the identity mount specifier",
      );
    }
    if (identity) identityMounts.push(specs[0]);
  }
  const mountTokens = [...clean.matchAll(/\bmount[A-Z][A-Za-z0-9]*Routes\b/g)];
  const runtimeTokens = mountTokens.filter(
    (token) => !typeTokenRanges.some(([a, b]) => token.index > a && token.index < b),
  );
  if (identityMounts.length === 0) {
    if (runtimeTokens.length > 0) {
      refuse(
        `unparseable mount export refused: ${label} binds the mount name ` +
          "by local export, import or declaration instead of the identity " +
          "re-export from the scanned hono-routes index",
      );
    }
    refuse(`missing mount export refused: ${label} exports no mount<Name>Routes function`);
  }
  if (new Set(identityMounts).size > 1) {
    refuse(
      `duplicate mount identity refused: ${label} exports ${[...new Set(identityMounts)].sort().join(", ")}`,
    );
  }
  if (runtimeTokens.length !== identityMounts.length) {
    refuse(
      `unparseable mount export refused: ${label} binds the mount name ` +
        "by local export, import or declaration instead of the identity " +
        "re-export from the scanned hono-routes index",
    );
  }
  if (identityMounts.length > 1) {
    refuse(
      `duplicate mount identity refused: ${label} exports ${identityMounts[0]} more than once`,
    );
  }
  return identityMounts[0];
}

/**
 * Gate 8265007369 F-02: the mount name the module index
 * re-exports must be the exact runtime symbol this route index
 * exports, declared here with a block body the scan can bound.
 * Accepted shapes are an (optionally exported) function
 * declaration or a const/let/var bound to an arrow/function
 * expression, exported either inline or by one identity local
 * export list. A missing, renamed, type-only, aliased,
 * re-exported-from-elsewhere or ambient declaration refuses:
 * none of those proves the scanned app.route calls are the
 * body the registry will call. Returns the [start, end) span
 * of the declaration, signature included.
 */
function proveMountExport(masked, label, expectedMount) {
  const fail = (detail) =>
    refuse(
      `mount export identity refused: ${label} ${detail}, so the ` +
        "module re-export cannot be proven to mount the scanned " +
        "registrations",
    );
  const declarations = [
    ...masked.matchAll(
      new RegExp(
        `(?<![\\p{ID_Continue}$#.])(export\\s+)?(?:async\\s+)?function\\s+` +
          `${expectedMount}\\s*\\(|` +
          `(?<![\\p{ID_Continue}$#.])(export\\s+)?(?:const|let|var)\\s+` +
          `${expectedMount}\\s*(?::[^=;]+)?=\\s*(?:async\\s*)?` +
          `(?:function\\s*\\(|\\()`,
        "gu",
      ),
    ),
  ];
  if (declarations.length === 0) {
    fail(
      `does not declare ${expectedMount} as a runtime function ` +
        "(missing, renamed or type-only mount export)",
    );
  }
  if (declarations.length > 1) {
    fail(`declares ${expectedMount} ${declarations.length} times`);
  }
  const declaration = declarations[0];
  let exports =
    declaration[1] !== undefined || declaration[2] !== undefined ? 1 : 0;
  for (const list of masked.matchAll(/\bexport\s*(type\s+)?\{/g)) {
    const open = list.index + list[0].length - 1;
    const end = balancedEnd(masked, open);
    if (end < 0) fail("has an unclosed export list");
    const specs = masked
      .slice(open + 1, end - 1)
      .split(",")
      .map((spec) => spec.trim())
      .filter(Boolean);
    const mentions = specs.filter((spec) =>
      new RegExp(
        `(?<![\\p{ID_Continue}$])${expectedMount}(?![\\p{ID_Continue}$])`,
        "u",
      ).test(spec),
    );
    if (mentions.length === 0) continue;
    const reExport = /^\s*from\b/.test(masked.slice(end));
    if (
      list[1] !== undefined ||
      reExport ||
      mentions.length !== 1 ||
      mentions[0] !== expectedMount
    ) {
      fail(
        `exports ${expectedMount} only as a type, alias or ` +
          "re-export, not as the declared runtime symbol",
      );
    }
    exports += 1;
  }
  if (exports === 0) {
    fail(
      `does not export ${expectedMount} as a runtime symbol ` +
        "(missing, renamed or type-only mount export)",
    );
  }
  if (exports > 1) {
    fail(`exports ${expectedMount} more than once`);
  }
  const paramsOpen = declaration.index + declaration[0].length - 1;
  const paramsEnd = balancedEnd(masked, paramsOpen);
  const body = masked
    .slice(paramsEnd)
    .match(/^\s*(?::(?:[^{};]|\{[^{}]*\})*?)?(?:=>\s*)?\{/);
  if (paramsEnd < 0 || !body) {
    fail(`declares ${expectedMount} without a provable block body`);
  }
  const bodyOpen = paramsEnd + body[0].length - 1;
  const bodyEnd = balancedEnd(masked, bodyOpen);
  if (bodyEnd < 0) {
    fail(`declares ${expectedMount} without a provable block body`);
  }
  return [declaration.index, bodyEnd, bodyOpen];
}

/**
 * Read the module string at/after offset `at` in the original
 * source (masked code blanks it), skipping whitespace/comments.
 * Returns { path, end } or null when no static string is there.
 */
function readModuleString(source, at) {
  let quoteAt = at;
  for (;;) {
    while (quoteAt < source.length && /\s/.test(source[quoteAt])) quoteAt += 1;
    if (source.startsWith("//", quoteAt)) {
      const nl = source.indexOf("\n", quoteAt);
      quoteAt = nl < 0 ? source.length : nl + 1;
      continue;
    }
    if (source.startsWith("/*", quoteAt)) {
      const end = source.indexOf("*/", quoteAt + 2);
      quoteAt = end < 0 ? source.length : end + 2;
      continue;
    }
    break;
  }
  const quote = source[quoteAt];
  if (quote !== '"' && quote !== "'") return null;
  const endQuote = source.indexOf(quote, quoteAt + 1);
  if (endQuote < 0) return null;
  return { path: source.slice(quoteAt + 1, endQuote), end: endQuote + 1 };
}

/**
 * Gate 8266430219 F-01 (mount-import half): a register function
 * may enter the mount index only as an identity named import
 * from a local route file in the same hono-routes directory,
 * `import { register<Name>Route } from "./<route>.route.js"`.
 * Aliased, type-only, default, namespace, combined, side-effect
 * or non-local register imports refuse, as does importing any
 * other identity from a route file: none of those proves the
 * delegation call registers the scanned declaration. Imports
 * that touch neither a register identity nor a route file
 * (external factories, types, deps) are not this scan's concern.
 * Returns the register-name -> route-file-stem map plus the
 * masked offsets of the import specifiers, for the call proof.
 */
function parseRegisterImports(source, masked, label) {
  const fail = (detail) =>
    refuse(
      `unregistered route declaration refused: ${label} ${detail}, so ` +
        "a local route registration cannot be proven reachable from " +
        "the module mount (gate 8266430219 F-01)",
    );
  const imports = new Map();
  const specifierIndices = new Set();
  const routeIsh = (path) =>
    /(?:^|\/)[A-Za-z0-9-]+\.route(?:\.[a-z]+)?$/.test(path);
  for (const match of masked.matchAll(
    /(?<![\p{ID_Continue}$#.])import(?![\p{ID_Continue}$])/gu,
  )) {
    let i = match.index + "import".length;
    while (i < masked.length && /\s/.test(masked[i])) i += 1;
    if (masked[i] === "." || masked[i] === "(") continue; // import.meta / dynamic (refused elsewhere)
    if (source[i] === '"' || source[i] === "'") {
      const mod = readModuleString(source, i);
      if (mod && routeIsh(mod.path)) {
        fail(
          `side-effect-imports route file ${JSON.stringify(mod.path)}; ` +
            "only an identity register import plus call is provable",
        );
      }
      continue;
    }
    let depth = 0;
    let fromAt = -1;
    let stmtEnd = masked.length;
    for (let j = i; j < masked.length; j += 1) {
      const ch = masked[j];
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
      else if (ch === ";" && depth === 0) { stmtEnd = j; break; }
      else if (
        depth === 0 &&
        masked.startsWith("from", j) &&
        !/[\p{ID_Continue}$]$/u.test(masked.slice(Math.max(i, j - 1), j)) &&
        !/^[\p{ID_Continue}$]/u.test(masked.slice(j + 4, j + 5))
      ) { fromAt = j; break; }
    }
    const clause = masked.slice(i, fromAt >= 0 ? fromAt : stmtEnd);
    const registerInClause =
      /register[A-Z][A-Za-z0-9]*Route/.test(clause);
    if (fromAt < 0) {
      if (registerInClause) {
        fail(
          "binds a register<Name>Route identity without an identity " +
            "import from a local *.route.ts file",
        );
      }
      continue;
    }
    const mod = readModuleString(source, fromAt + "from".length);
    if (!mod) {
      if (registerInClause) {
        fail("imports a register<Name>Route identity from a source that cannot be read statically");
      }
      continue;
    }
    if (!routeIsh(mod.path) && !registerInClause) continue;
    const trimmed = clause.trim();
    if (/^type\s*(?:\{|\*)/.test(trimmed)) {
      fail(
        `imports a register function type-only from ${JSON.stringify(mod.path)}; ` +
          "a type import registers nothing",
      );
    }
    if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
      fail(
        `imports from ${JSON.stringify(mod.path)} in a default, namespace ` +
          "or combined form; only identity named register imports from " +
          "a local *.route.ts file are provable",
      );
    }
    const local = mod.path.match(
      /^\.\/([a-z0-9]+(?:-[a-z0-9]+)*)\.route(?:\.js)?$/,
    );
    const innerAt = clause.indexOf("{") + 1;
    const inner = clause.slice(innerAt, clause.lastIndexOf("}"));
    let offset = 0;
    for (const part of inner.split(",")) {
      const spec = part.trim();
      const partAt = offset;
      offset += part.length + 1;
      if (spec === "") continue;
      if (/^type\s+(?!as\b)/.test(spec)) {
        fail(
          `imports ${spec} type-only from ${JSON.stringify(mod.path)}; ` +
            "a type import registers nothing",
        );
      }
      if (/\bas\b/.test(spec) || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(spec)) {
        fail(
          `imports ${JSON.stringify(spec)} from ${JSON.stringify(mod.path)} ` +
            "aliased or string-named; only the identity register " +
            "specifier is provable",
        );
      }
      if (!/^register[A-Z][A-Za-z0-9]*Route$/.test(spec)) {
        fail(
          `imports ${spec} from route file ${JSON.stringify(mod.path)}; ` +
            "only the register<Name>Route identity may be imported " +
            "from a local route file",
        );
      }
      if (!local) {
        fail(
          `imports ${spec} from ${JSON.stringify(mod.path)}, not a local ` +
            "./<route>.route.js file in the same hono-routes directory",
        );
      }
      if (imports.has(spec)) {
        fail(`imports ${spec} more than once`);
      }
      imports.set(spec, local[1]);
      specifierIndices.add(i + innerAt + partAt + part.indexOf(spec));
    }
  }
  return { imports, specifierIndices };
}

function parseExternalMounts(
  source,
  label,
  moduleName,
  overrides,
  expectedMount,
) {
  const masked = maskNonCode(source);
  refuseEscapedDeclaration(masked, label, ["app", "route", expectedMount]);
  // F-02 containment: every app reference -- the mount
  // parameter, each app.route receiver and each register*Route
  // delegation argument -- must sit inside the exported mount
  // declaration. An app.route in an unrelated helper beside an
  // empty or renamed export is not what the registry calls.
  const [mountStart, mountEnd, mountBodyOpen] = proveMountExport(
    masked,
    label,
    expectedMount,
  );
  for (const token of masked.matchAll(
    /(?<![\\p{ID_Continue}$#.])app(?![\\p{ID_Continue}$])/gu,
  )) {
    if (token.index < mountStart || token.index >= mountEnd) {
      refuse(
        `mount export identity refused: ${label} references app ` +
          `outside the exported ${expectedMount} body, so the ` +
          "module re-export cannot be proven to mount the scanned " +
          "registrations",
      );
    }
  }
  if (
    /(?<![\p{ID_Continue}$#.])app\s*(?:\?\s*)?\.\s*(?:get|post|put|patch|delete|head|options|all|use|on|basePath|openapi)(?![\p{ID_Continue}$])/u.test(
      masked,
    ) ||
    /(?<![\p{ID_Continue}$])createRoute(?![\p{ID_Continue}$])/u.test(masked) ||
    /\bReflect\s*\.|\beval\s*\(|\bimport\s*\(/.test(masked)
  ) {
    refuse(
      `unparseable external mount refused: ${label} registers routes outside ` +
        "canonical app.route factory mounts, so a mount cannot be proven absent",
    );
  }
  // A handler-method member on ANY receiver refuses, not only on
  // the literal app: an aliased (`const router = app; router.get`)
  // or renamed mount parameter registers routes the inventory
  // cannot see, so it is never silently omitted.
  if (
    /\.\s*(?:get|post|put|patch|delete|head|options|all|use|on|basePath|openapi)(?![\p{ID_Continue}$])/u.test(
      masked,
    )
  ) {
    refuse(
      `unparseable external mount refused: ${label} registers routes outside ` +
        "canonical app.route factory mounts, so a mount cannot be proven absent",
    );
  }
  // Detection is wider than the canonical form it inventories:
  // whitespace/comment separation (comments mask to spaces),
  // optional chaining (`app?.route(`, `app.route?.(`) and any
  // receiver are all detected, then refused below unless the
  // source is exactly the canonical app.route("...", factory()
  // shape (whitespace separation alone still inventories). A mount
  // spelled any other way refuses; it is never silently omitted.
  const calls = [
    ...masked.matchAll(
      /(?<![\p{ID_Continue}$#.])((?:[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*))\s*(?:\?\s*)?\.\s*route(?![\p{ID_Continue}$])\s*(?:\?\s*\.\s*)?\(/gu,
    ),
  ];
  // A `.route` reference that is not one of those calls — an alias
  // (`const r = app.route`), `.call`/`.bind`, Reflect — could mount
  // invisibly, so it refuses rather than passing uninventoried.
  const routeRefs = [...masked.matchAll(/\.\s*route(?![\p{ID_Continue}$])/gu)];
  if (routeRefs.length > calls.length) {
    refuse(
      `unparseable external mount refused: ${label} references .route ` +
        "outside a canonical app.route call, so a mount cannot be proven absent",
    );
  }
  // Computed members: `app[...]` in any spelling, and any
  // `["route"]` literal member (escapes decoded), can mount
  // invisibly and refuse. The masked text proves the bracket is
  // code, not string/comment content.
  if (/(?<![\p{ID_Continue}$#.])app\s*(?:\?\s*\.\s*)?\[/u.test(masked)) {
    refuse(
      `unparseable external mount refused: ${label} uses a computed ` +
        "member on app, so a mount cannot be proven absent",
    );
  }
  const decodeLiteral = (raw) =>
    raw
      .replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, h) =>
        String.fromCodePoint(Number.parseInt(h, 16)),
      )
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) =>
        String.fromCharCode(Number.parseInt(h, 16)),
      )
      .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) =>
        String.fromCharCode(Number.parseInt(h, 16)),
      )
      .replace(/\\(.)/g, "$1");
  for (let i = 0; i < masked.length; i += 1) {
    if (masked[i] !== "[") continue;
    // Parse a static string-literal member key at this bracket:
    // one literal, or literals joined by +, escapes decoded.
    let j = i + 1;
    let key = "";
    let staticKey = true;
    const skipSpace = () => {
      for (;;) {
        while (j < source.length && /\s/.test(source[j])) j += 1;
        if (source.startsWith("//", j)) {
          while (j < source.length && source[j] !== "\n") j += 1;
          continue;
        }
        if (source.startsWith("/*", j)) {
          const end = source.indexOf("*/", j + 2);
          j = end === -1 ? source.length : end + 2;
          continue;
        }
        return;
      }
    };
    for (;;) {
      skipSpace();
      const quote = source[j];
      if (quote !== '"' && quote !== "'" && quote !== "`") {
        staticKey = false;
        break;
      }
      let raw = "";
      j += 1;
      while (j < source.length && source[j] !== quote) {
        if (source[j] === "\\") {
          raw += source.slice(j, j + 2);
          j += 2;
          continue;
        }
        raw += source[j];
        j += 1;
      }
      if (j >= source.length) {
        staticKey = false;
        break;
      }
      j += 1; // closing quote
      if (quote === "`" && raw.includes("${")) {
        // Interpolated template key: refuse when its static parts
        // could assemble "route" around the interpolation.
        const parts = raw.split(/\$\{[^}]*\}/).map(decodeLiteral);
        let rest = "route";
        let couldBeRoute = parts.some((part) => part !== "");
        for (const part of parts) {
          const at = rest.indexOf(part);
          if (part !== "" && at === -1) couldBeRoute = false;
          else if (part !== "") rest = rest.slice(at + part.length);
        }
        if (couldBeRoute) {
          refuse(
            `unparseable external mount refused: ${label} uses a computed ` +
              "template member that could spell route, so a mount cannot be proven absent",
          );
        }
        staticKey = false;
        break;
      }
      key += decodeLiteral(raw);
      skipSpace();
      if (source[j] === "+") {
        j += 1;
        continue;
      }
      break;
    }
    if (
      staticKey &&
      source[j] === "]" &&
      [
        "route", "get", "post", "put", "patch", "delete", "head",
        "options", "all", "use", "on", "basePath", "openapi",
      ].includes(key)
    ) {
      refuse(
        `unparseable external mount refused: ${label} uses a computed ` +
          `["${key}"] member, so a mount cannot be proven absent`,
      );
    }
  }
  // Destructuring the mount method off app (`const { route } = app`)
  // leaves no `.route` reference to catch above.
  if (/\{[^}]*\broute\b[^}]*\}\s*=\s*app(?![\p{ID_Continue}$])/u.test(masked)) {
    refuse(
      `unparseable external mount refused: ${label} destructures route ` +
        "from app, so a mount cannot be proven absent",
    );
  }
  // Every app token must be the one parameter declaration, a
  // canonical app.route receiver, or the register*Route(app, ...)
  // delegation argument. Any other reference — alias assignment
  // (`const router = app`), destructuring (`const { get } = app`),
  // passing app to an arbitrary helper, returning or wrapping it —
  // can register routes invisibly and refuses fail-closed. Exactly
  // one app parameter is required, so a renamed mount parameter
  // cannot evade the inventory either.
  // Bare handler-method calls and computed-member invocations
  // (`get("/admin", h)`, `router[k]("/admin", h)`) register
  // invisibly; canonical index shape has neither.
  if (
    /(?<![\p{ID_Continue}$#.\]])(?:get|post|put|patch|delete|head|options|all|use|on|basePath|openapi)\s*\(/u.test(masked) ||
    /\]\s*(?:\?\s*\.\s*)?\(/.test(masked)
  ) {
    refuse(
      `unparseable external mount refused: ${label} registers routes outside ` +
        "canonical app.route factory mounts, so a mount cannot be proven absent",
    );
  }
  // Delegation targets must be identity named imports from a
  // scanned route file (masked-source proof, so a comment or
  // string cannot fake the import); a locally defined
  // register*Route helper body is not inventoried.
  const registerImports = parseRegisterImports(source, masked, label);
  const importedRegisters = registerImports.imports;
  {
    let appParams = 0;
    for (const token of masked.matchAll(
      /(?<![\p{ID_Continue}$#.])app(?![\p{ID_Continue}$])/gu,
    )) {
      const before = masked.slice(Math.max(0, token.index - 200), token.index);
      const after = masked.slice(token.index + "app".length);
      const isParam = /(?:\(|,)\s*$/.test(before) && /^\s*:/.test(after);
      const isMountReceiver =
        /^\s*\.\s*route(?![\p{ID_Continue}$])\s*\(/u.test(after);
      const delegationCallee = before.match(
        /(?<![\p{ID_Continue}$#.])(register[A-Z][A-Za-z0-9]*Route)\s*\(\s*$/u,
      )?.[1];
      const isDelegation =
        delegationCallee !== undefined &&
        importedRegisters.has(delegationCallee) &&
        /^\s*[,)]/.test(after);
      // Statement position: a mount/delegation whose value is
      // returned, assigned, chained or comma-joined escapes the
      // inventory (`return app.route(...)` hands back the app).
      const stmtBefore = isMountReceiver
        ? before
        : isDelegation
          ? before.slice(0, before.lastIndexOf(delegationCallee))
          : null;
      if (
        stmtBefore !== null &&
        !/(?:^|[;{}])\s*$/.test(stmtBefore)
      ) {
        refuse(
          `unparseable external mount refused: ${label} mount or ` +
            "delegation is not a plain statement, so a mount cannot " +
            "be proven absent",
        );
      }
      if (isParam) appParams += 1;
      if (!isParam && !isMountReceiver && !isDelegation) {
        refuse(
          `unparseable external mount refused: ${label} references app ` +
            "outside its parameter declaration, canonical app.route mounts " +
            "and register*Route(app, ...) delegation, so a mount cannot " +
            "be proven absent",
        );
      }
    }
    if (appParams > 1) {
      refuse(
        `unparseable external mount refused: ${label} declares ` +
          `${appParams} app parameters, at most one mount parameter ` +
          "named app is statically provable",
      );
    }
    // A mount function that takes a parameter must name it app:
    // a renamed first parameter (`mountXRoutes(router: ...)`)
    // could register through the alias invisibly. An empty
    // parameter list (local-routes-only module) stays valid.
    for (const decl of masked.matchAll(
      /(?:function\s+|(?:const|let|var)\s+)mount[A-Za-z_$][\w$]*Routes\s*(?:=\s*(?:async\s*)?)?\(\s*([^)]*)/g,
    )) {
      const params = decl[1].trim();
      if (params !== "" && !/^app\s*:/.test(params)) {
        refuse(
          `unparseable external mount refused: ${label} mount function ` +
            "first parameter is not named app, so a mount cannot be " +
            "proven absent",
        );
      }
    }
    // Destructuring a handler method from any source
    // (`const { get } = router`) leaves no member reference.
    if (
      /\{[^}]*\b(?:route|get|post|put|patch|delete|head|options|all|use|on|basePath|openapi)\b[^}]*\}\s*=/u.test(
        masked,
      )
    ) {
      refuse(
        `unparseable external mount refused: ${label} destructures a ` +
          "handler method, so a mount cannot be proven absent",
      );
    }
  }
  const mounts = [];
  for (const call of calls) {
    if (call[1] !== "app") {
      refuse(
        `unparseable external mount refused: ${label} mounts via ${call[1]}.route, ` +
          "only app.route mounts are statically provable",
      );
    }
    // Gate 8267354533 F-01: an external factory mount is
    // classified truthfully, never counted live by shape alone.
    // A plain top-level statement inside the exact exported
    // mount body with no return/throw/await/yield before it is
    // unconditional; a plain statement inside a plain top-level
    // if (condition) { ... } block (no else, condition not
    // literal-false, no exit before the if or inside the block
    // before the mount) is conditional and inventoried with its
    // condition, as the real auth tree's deps-gated factories
    // require. A braced conditional satisfies the plain-
    // statement shape check above, so without this classification
    // a mount that never executes (if (false) { app.route(...) },
    // or a mount after an unconditional return) was inventoried
    // as live, and a deps-gated mount was indistinguishable
    // from an unconditional one.
    const classification = classifyExternalMount(
      source,
      masked,
      label,
      expectedMount,
      mountBodyOpen,
      mountEnd,
      call.index,
    );
    const match = source
      .slice(call.index)
      .match(/^app\s*\.\s*route\s*\(\s*"([^"]*)"\s*,\s*([A-Za-z_$][\w$]*)\s*\(/);
    if (!match) {
      refuse(
        `unparseable external mount refused: ${label} app.route call ` +
          "has no static mount path and factory identity",
      );
    }
    checkRoutePath(match[1], label);
    const mountPath = match[1];
    let ownership =
      mountPath === "/"
        ? "delegated-root"
        : mountPath === `/${moduleName}` ||
            mountPath.startsWith(`/${moduleName}/`)
          ? "owned-prefix"
          : null;
    let override = null;
    if (!ownership) {
      override = matchOverride(
        overrides,
        "external-mount",
        moduleName,
        match[2],
        mountPath,
      );
      if (!override) {
        refuse(
          `external mount ownership refused: ${label} mounts ${match[2]} at ` +
            `${JSON.stringify(mountPath)}, outside the ${moduleName} owned prefix ` +
            "and no matching override (exact target " +
            `${JSON.stringify(match[2])}, value ${JSON.stringify(mountPath)}, ` +
            `non-empty reason) is recorded in ${OVERRIDES_FILE}`,
        );
      }
      ownership = "override";
    }
    const mount = {
      mountPath,
      factory: match[2],
      ownership,
      conditional: classification.conditional,
    };
    if (classification.conditional) {
      mount.condition = classification.condition;
    }
    if (override) {
      mount.override = {
        target: override.target,
        value: override.value,
        reason: override.reason,
      };
    }
    mounts.push(mount);
  }
  // Gate 8266430219 F-01 (mount-call half): every imported
  // register function is called exactly once, as a plain
  // top-level statement `register<Name>Route(app, ...)` inside
  // the exact exported mount body, with no return/throw/await/
  // yield in the mount control flow before it; and no other
  // register<Name>Route token appears in the index (a call
  // without the import, a shadow declaration, a member call or
  // a re-export registers nothing the plan can prove). Removing
  // the import or the call therefore refuses instead of leaving
  // an orphan declaration inventoried as registered.
  const failWiring = (detail) =>
    refuse(
      `unregistered route declaration refused: ${label} ${detail}, so ` +
        "a local route registration cannot be proven reachable from " +
        `the exported ${expectedMount} mount (gate 8266430219 F-01)`,
    );
  const delegationCalls = new Map();
  for (const token of masked.matchAll(
    /(?<![\p{ID_Continue}$#])register[A-Z][A-Za-z0-9]*Route(?![\p{ID_Continue}$])/gu,
  )) {
    if (registerImports.specifierIndices.has(token.index)) continue;
    const name = token[0];
    if (!importedRegisters.has(name)) {
      failWiring(
        `references ${name} without an identity import from a local ` +
          "*.route.ts file",
      );
    }
    const before = masked.slice(0, token.index);
    if (
      /[.\p{ID_Continue}$]\s*$/u.test(before) ||
      !/(?:^|[;{}])\s*$/.test(before)
    ) {
      failWiring(
        `calls ${name} other than as a plain top-level statement ` +
          `inside ${expectedMount}`,
      );
    }
    if (!/^\s*\(\s*app\s*[,)]/.test(masked.slice(token.index + name.length))) {
      failWiring(`does not call ${name}(app, ...) with app first`);
    }
    if (
      token.index <= mountBodyOpen ||
      token.index >= mountEnd ||
      braceDepthAt(masked, mountBodyOpen, token.index) !== 1
    ) {
      failWiring(
        `calls ${name} only in a nested or conditional statement ` +
          `inside ${expectedMount}, not as a plain top-level statement`,
      );
    }
    refuseExitBefore(
      masked,
      label,
      mountBodyOpen,
      token.index,
      `${name}(app, ...) delegation in ${expectedMount}`,
    );
    delegationCalls.set(name, (delegationCalls.get(name) ?? 0) + 1);
  }
  for (const [name, stem] of importedRegisters) {
    const count = delegationCalls.get(name) ?? 0;
    if (count === 0) {
      failWiring(
        `imports ${name} from ./${stem}.route.js but never calls it ` +
          `in ${expectedMount}; the declared route is unregistered`,
      );
    }
    if (count > 1) {
      failWiring(
        `calls ${name}(app, ...) ${count} times in ${expectedMount}; ` +
          "exactly one delegation call per route file is provable",
      );
    }
  }
  const delegations = [...importedRegisters]
    .map(([register, file]) => ({ register, file }))
    .sort((a, b) => a.file.localeCompare(b.file));
  return { mounts, delegations };
}

function parseRegistry(source, label) {
  const masked = maskNonCode(source);
  refuseEscapedDeclaration(masked, label, ["moduleMounts"]);
  const registryTokens = [
    ...masked.matchAll(
      /(?<![\p{ID_Continue}$])moduleMounts(?![\p{ID_Continue}$])/gu,
    ),
  ];
  if (registryTokens.length !== 1) {
    refuse(
      `unparseable registry refused: ${label} mentions moduleMounts ` +
        `${registryTokens.length} times, so registry mutation cannot be proven absent`,
    );
  }
  const decl = masked.match(/\bmoduleMounts\b[^=]*=/);
  if (!decl) {
    refuse(`unparseable registry refused: ${label} declares no moduleMounts array`);
  }
  const open = masked.indexOf("[", decl.index);
  if (open === -1) {
    refuse(`unparseable registry refused: ${label} moduleMounts is not an array`);
  }
  const [from, to] = balancedSlice(masked, open, label);
  const arrayMasked = masked.slice(from, to);
  const array = source.slice(from, to);
  const entries = [];
  let depth = 0;
  let entryStart = -1;
  for (let i = 0; i < arrayMasked.length; i += 1) {
    const ch = arrayMasked[i];
    if (ch === "{" || ch === "[") {
      if (depth === 1 && ch === "{") entryStart = i;
      depth += 1;
    } else if (ch === "}" || ch === "]") {
      depth -= 1;
      if (depth === 1 && ch === "}" && entryStart !== -1) {
        entries.push([entryStart, i + 1]);
        entryStart = -1;
      }
    }
  }
  // Anything at array top level that is not an entry object, a
  // comma or whitespace (a spread, a variable, a call) is refused
  // rather than silently dropped.
  const residue = [...arrayMasked]
    .map((ch, i) => (entries.some(([a, b]) => i >= a && i < b) ? " " : ch))
    .join("")
    .replace(/[\[\],\s]/g, "");
  if (residue !== "") {
    refuse(
      `unparseable registry refused: ${label} moduleMounts contains ` +
        "an entry that is not a static { name, mount } object",
    );
  }
  return entries.map(([a, b], i) => {
    const entryMasked = arrayMasked.slice(a, b);
    const entry = array.slice(a, b);
    if (entryMasked.includes("...")) {
      refuse(`unparseable registry refused: ${label} entry #${i + 1} uses a spread`);
    }
    const keys = [...entryMasked.matchAll(/\b([A-Za-z_$][\w$]*)\s*:/g)].map((m) => m[1]);
    if (keys.sort().join(",") !== "mount,name") {
      refuse(
        `unparseable registry refused: ${label} entry #${i + 1} ` +
          "must have exactly static name and mount keys",
      );
    }
    const name = entry.match(/\bname\s*:\s*"([^"]+)"\s*[,}]/);
    const mount = entry.match(/\bmount\s*:\s*([A-Za-z_$][\w$]*)\s*[,}]/);
    if (!name || !mount) {
      refuse(
        `unparseable registry refused: ${label} entry #${i + 1} ` +
          "name must be one static string and mount one identifier",
      );
    }
    return { name: name[1], mount: mount[1] };
  });
}

export function planRouteRegistry(apiRoot) {
  if (!present(apiRoot)) refuse(`api root not found: ${apiRoot}`);
  const rootReal = realpathSync(apiRoot);
  const modulesDir = join(rootReal, "src", "modules");
  if (!present(modulesDir)) {
    refuse(`module tree not found: ${join("src", "modules")} under ${apiRoot}`);
  }
  contained(rootReal, modulesDir, "src/modules");

  const moduleEntries = readdirSync(modulesDir, { withFileTypes: true });
  for (const entry of moduleEntries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink() && entry.name !== "index.ts" && !entry.name.endsWith(".test.ts")) {
      refuse(
        `stray module tree entry refused: src/modules/${entry.name} ` +
          "is neither a module directory nor the registry index.ts",
      );
    }
  }
  const moduleNames = moduleEntries
    .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
    .map((entry) => entry.name)
    .sort();
  if (moduleNames.length === 0) refuse("module tree is empty: src/modules has no modules");

  const seenFolded = new Map();
  for (const name of moduleNames) {
    const folded = name.toLowerCase();
    if (seenFolded.has(folded)) {
      refuse(
        `duplicate module identity refused: ${seenFolded.get(folded)} and ${name} ` +
          "collide under case-folding",
      );
    }
    seenFolded.set(folded, name);
  }
  for (const name of moduleNames) {
    if (!KEBAB.test(name)) {
      refuse(`module name refused: ${name} is not kebab-case`);
    }
  }

  const overrides = loadOverrides(rootReal, moduleNames);

  const modules = [];
  const operationIds = new Map();
  const methodPaths = new Map();
  const mountExports = new Map();
  const externalFactories = new Map();

  for (const name of moduleNames) {
    const moduleDir = join(modulesDir, name);
    contained(rootReal, moduleDir, `src/modules/${name}`);
    const indexPath = join(moduleDir, "index.ts");
    if (!present(indexPath)) {
      refuse(`missing module entry refused: src/modules/${name}/index.ts`);
    }
    const mount = parseMountExport(
      readContained(rootReal, indexPath, `src/modules/${name}/index.ts`),
      `src/modules/${name}/index.ts`,
    );
    if (mountExports.has(mount.toLowerCase())) {
      refuse(
        `duplicate mount identity refused: ${mount} collides under ` +
          `case-folding with the mount exported by ${mountExports.get(mount.toLowerCase())}`,
      );
    }
    mountExports.set(mount.toLowerCase(), name);

    const routesDir = join(moduleDir, "hono-routes");
    const routes = [];
    let externalMounts = [];
    let delegations = [];
    if (!present(routesDir)) {
      refuse(
        `missing route tree refused: src/modules/${name}/hono-routes ` +
          "is required by the module shape",
      );
    }
    {
      contained(rootReal, routesDir, `src/modules/${name}/hono-routes`);
      const routeIndex = join(routesDir, "index.ts");
      if (!present(routeIndex)) {
        refuse(`missing route tree refused: src/modules/${name}/hono-routes/index.ts`);
      }
      {
        const parsedMounts = parseExternalMounts(
          readContained(rootReal, routeIndex, `src/modules/${name}/hono-routes/index.ts`),
          `src/modules/${name}/hono-routes/index.ts`,
          name,
          overrides,
          mount,
        );
        externalMounts = parsedMounts.mounts;
        delegations = parsedMounts.delegations;
        for (const external of externalMounts) {
          if (externalFactories.has(external.factory.toLowerCase())) {
            refuse(
              `duplicate external mount identity refused: ${external.factory} collides ` +
                `under case-folding with a factory mounted by ${externalFactories.get(external.factory.toLowerCase())}`,
            );
          }
          externalFactories.set(external.factory.toLowerCase(), name);
        }
      }
      const routeEntries = readdirSync(routesDir, { withFileTypes: true });
      for (const entry of routeEntries) {
        if (
          !entry.isDirectory() &&
          entry.name !== "index.ts" &&
          !entry.name.endsWith(".route.ts") &&
          !entry.name.endsWith(".test.ts") &&
          /\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/.test(entry.name)
        ) {
          refuse(
            `stray route tree entry refused: src/modules/${name}/hono-routes/${entry.name} ` +
              "is code the inventory does not scan",
          );
        }
        if (
          entry.isDirectory() ||
          (entry.isSymbolicLink() && !entry.name.endsWith(".route.ts"))
        ) {
          refuse(
            `nested route tree entry refused: src/modules/${name}/hono-routes/${entry.name} ` +
              "would be invisible to the inventory",
          );
        }
      }
      const wiredRoutes = [];
      const routeFiles = routeEntries
        .filter((entry) => entry.name.endsWith(".route.ts"))
        .map((entry) => entry.name)
        .sort();
      const foldedFiles = new Map();
      for (const file of routeFiles) {
        const folded = file.toLowerCase();
        if (foldedFiles.has(folded)) {
          refuse(
            `duplicate route file identity refused: ${foldedFiles.get(folded)} and ${file} ` +
              `in src/modules/${name}/hono-routes collide under case-folding`,
          );
        }
        foldedFiles.set(folded, file);
        const label = `src/modules/${name}/hono-routes/${file}`;
        if (!KEBAB.test(file.slice(0, -".route.ts".length))) {
          refuse(
            `route filename refused: ${label} is not a kebab-case ` +
              "<verb-resource>.route.ts filename",
          );
        }
        const parsed = parseRoutes(readContained(rootReal, join(routesDir, file), label), label, name, overrides);
        wiredRoutes.push({
          stem: file.slice(0, -".route.ts".length),
          label,
          register: parsed.register.name,
          ident: parsed.register.ident,
          route: parsed.routes[0],
        });
        for (const route of parsed.routes) {
          if (operationIds.has(route.operationId.toLowerCase())) {
            refuse(
              `duplicate operationId refused: ${route.operationId} in ` +
                `${operationIds.get(route.operationId.toLowerCase())} and ${label} (case-folded)`,
            );
          }
          operationIds.set(route.operationId.toLowerCase(), label);
          const methodPath =
            `${route.method} ` +
            route.path.replace(/:[a-z][a-zA-Z0-9]*/g, ":param");
          if (methodPaths.has(methodPath)) {
            refuse(
              `duplicate route identity refused: ${methodPath} in ${methodPaths.get(methodPath)} and ${label}`,
            );
          }
          methodPaths.set(methodPath, label);
          routes.push({ ...route, file: label });
        }
      }
      // Gate 8266430219 F-01 cross-check: each local route file's
      // exported register function is exactly the identity the
      // exported mount imports from that file and calls once
      // (both halves proved above), and each delegation names a
      // route file in this module exporting that register
      // identity. Anything else is an unregistered declaration
      // or a delegation to a registration the scan never saw.
      for (const wired of wiredRoutes) {
        const delegation = delegations.find((d) => d.file === wired.stem);
        if (!delegation || delegation.register !== wired.register) {
          refuse(
            `unregistered route declaration refused: ${wired.label} ` +
              `declares ${wired.ident} (${wired.route.method} ` +
              `${wired.route.path} operationId=${wired.route.operationId}) ` +
              `via ${wired.register}, but ${mount} in ` +
              `src/modules/${name}/hono-routes/index.ts does not ` +
              `identity-import and call ${wired.register}(app, ...) ` +
              `from ./${wired.stem}.route.js; export alone is not ` +
              "registration (gate 8266430219 F-01)",
          );
        }
      }
      for (const delegation of delegations) {
        const wired = wiredRoutes.find((w) => w.stem === delegation.file);
        if (!wired || wired.register !== delegation.register) {
          refuse(
            `unregistered route declaration refused: ` +
              `src/modules/${name}/hono-routes/index.ts imports and ` +
              `calls ${delegation.register} from ` +
              `./${delegation.file}.route.js, but that route file does ` +
              `not export ${delegation.register} registering its ` +
              "declared route (gate 8266430219 F-01)",
          );
        }
      }
    }
    routes.sort((a, b) =>
      `${a.path} ${a.method}`.localeCompare(`${b.path} ${b.method}`),
    );
    externalMounts.sort((a, b) => a.factory.localeCompare(b.factory));
    modules.push({ name, mount, routes, externalMounts });
  }

  // An override that matched nothing is a wrong target/value, a
  // stale entry, or an unneeded exception inside the owned
  // prefix: refuse rather than silently ignoring it.
  for (const override of overrides) {
    if (!override.used) {
      refuse(
        `route override refused: ${OVERRIDES_FILE} ${override.kind} override ` +
          `for module ${override.module} target ${JSON.stringify(override.target)} ` +
          `value ${JSON.stringify(override.value)} matches no out-of-prefix ` +
          "route or mount, so it is never silently ignored",
      );
    }
  }

  // Diff the plan against the existing hand-written registry.
  const registryPath = join(modulesDir, "index.ts");
  if (!present(registryPath)) {
    refuse("missing registry refused: src/modules/index.ts");
  }
  const existing = parseRegistry(
    readContained(rootReal, registryPath, "src/modules/index.ts"),
    "src/modules/index.ts",
  );
  const existingByName = new Map();
  for (const entry of existing) {
    if (existingByName.has(entry.name.toLowerCase())) {
      refuse(
        `duplicate registry identity refused: ${entry.name} collides under ` +
          "case-folding in src/modules/index.ts",
      );
    }
    existingByName.set(entry.name.toLowerCase(), entry);
  }
  const plannedNames = new Set(modules.map((m) => m.name.toLowerCase()));
  const actions = [];
  for (const mod of modules) {
    const current = existingByName.get(mod.name.toLowerCase());
    if (!current) actions.push({ action: "would-add", name: mod.name, mount: mod.mount });
    else if (current.mount !== mod.mount) {
      actions.push({
        action: "mount-mismatch",
        name: mod.name,
        mount: mod.mount,
        existingMount: current.mount,
      });
    } else actions.push({ action: "keep", name: mod.name, mount: mod.mount });
  }
  for (const entry of existing) {
    if (!plannedNames.has(entry.name.toLowerCase())) {
      actions.push({ action: "would-remove", name: entry.name, mount: entry.mount });
    }
  }
  actions.sort((a, b) => a.name.localeCompare(b.name));

  return {
    mode: "plan",
    writes: 0,
    modules,
    registry: actions,
    inSync: actions.every((a) => a.action === "keep"),
  };
}

function renderText(plan) {
  const lines = [
    "route-registry plan (dry-run, zero writes; apply awaits Q14 protocol design)",
  ];
  for (const mod of plan.modules) {
    lines.push(`module ${mod.name} mount=${mod.mount}`);
    for (const route of mod.routes) {
      const override = route.override
        ? ` override target=${JSON.stringify(route.override.target)} ` +
          `value=${JSON.stringify(route.override.value)} ` +
          `reason=${JSON.stringify(route.override.reason)}`
        : "";
      lines.push(`  ${route.method.toUpperCase()} ${route.path} operationId=${route.operationId} (${route.file})${override}`);
    }
    for (const external of mod.externalMounts) {
      const override = external.override
        ? ` override target=${JSON.stringify(external.override.target)} ` +
          `value=${JSON.stringify(external.override.value)} ` +
          `reason=${JSON.stringify(external.override.reason)};`
        : "";
      const conditional = external.conditional
        ? `conditional=true condition=${JSON.stringify(external.condition)};`
        : "conditional=false;";
      lines.push(
        `  external ${external.factory} mounted at ${external.mountPath} (${external.ownership};${override} ${conditional} factory routes not local *.route.ts, listed, not scanned)`,
      );
    }
  }
  lines.push("registry src/modules/index.ts:");
  for (const action of plan.registry) {
    const extra = action.existingMount ? ` (existing mount=${action.existingMount})` : "";
    lines.push(`  ${action.action} ${action.name} mount=${action.mount}${extra}`);
  }
  lines.push(plan.inSync ? "plan: in sync, no registry change planned" : "plan: registry drift above; no writes made");
  return `${lines.join("\n")}\n`;
}

function main(argv) {
  let root = join(dirname(fileURLToPath(import.meta.url)), "..");
  let json = false;
  let check = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run" || arg === "--plan") continue;
    else if (arg === "--json") json = true;
    else if (arg === "--check") check = true;
    else if (arg === "--root") {
      i += 1;
      if (!argv[i]) refuse("--root needs a directory argument");
      root = resolve(argv[i]);
    } else if (arg === "--apply" || arg === "--write") {
      refuse(
        `${arg} refused: this generator is plan/dry-run only until the Q14 ` +
          "generator-protocol design (PR #346 §5.2) is approved",
      );
    } else {
      refuse(`unknown argument refused: ${arg}`);
    }
  }
  const plan = planRouteRegistry(root);
  process.stdout.write(json ? `${JSON.stringify(plan, null, 2)}\n` : renderText(plan));
  if (check && !plan.inSync) {
    process.stderr.write("drift: registry plan is not in sync (--check)\n");
    process.exit(1);
  }
}

const invokedAsScript =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedAsScript) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    if (error instanceof Refusal) {
      process.stderr.write(`refused: ${error.message}\n`);
      process.exit(2);
    }
    throw error;
  }
}
