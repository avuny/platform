#!/usr/bin/env node
// Placeholder guard (#160 slice A, extended #84 acceptance item 6): a
// lint/typecheck/test/build script that only prints "placeholder" (or
// no-ops) must be explicitly allowlisted with a reason, so a new
// false-green script cannot land silently. Allowlisted entries are empty
// scaffolds with no source to check yet; when a package gains source, its
// real scripts replace the placeholder and the allowlist entry must be
// removed (stale entries fail too). Allowlisted debt is printed by name,
// never just counted. Two gaps closed by #84: an unlabelled no-op
// (echo/printf/true/exit 0/node -e console.log, chained or not) fails even
// for an allowlisted package — it reads as proof and proves nothing, the
// label is what makes a placeholder honest — and a non-fixture package
// with no test script at all fails, instead of being silently absent from
// the root test run. A blank/whitespace-only script is an unlabelled
// no-op too. Shell shapes that can skip or mask real work fail closed
// (gate 035 on #380): an unquoted `||` (a no-op can short-circuit the
// runner, or mask its failure), a background `&`, and a trailing no-op
// after `;`/newline (which replaces the runner's exit status) are all
// rejected; unquoted newlines split segments and an unquoted `#`
// comment is stripped before classification, so neither hides a no-op.
// Second gate round on #380 closed five more false-greens: a
// comment-only script (no segments left) is an unlabelled no-op, a
// non-final `exit 0`/`exit` (which skips everything after it) fails,
// the whole status-discarding suffix after `;`/newline must not be
// all no-ops (`vitest run; echo a && echo b`), a no-op with a
// redirection (`true >/dev/null`) is still a no-op, and a pipe
// (`vitest run | true`, status is the last command's) plus unquoted
// subshell/command substitution fail closed outside the supported
// grammar. A status-preserving redirection (`2>&1`, `>&2`) is not
// backgrounding and stays allowed.
// Third gate round on #380 (8254948013, khni decision 5E on #420:
// no meaningful test execution must not appear healthy) closed four
// more: `&>file`/`&>>file` is Bash-only syntax that backgrounds the
// runner under POSIX `/bin/sh` (pnpm's default script shell), so it
// fails closed; a non-final `exec` replaces the shell and skips the
// runner; negation (`! vitest run`) and shell control flow
// (`if`/`for`/`while`/`case`/`{ ...; }` and kin) are unsupported
// grammar and fail closed rather than being read as proof; and
// inline-interpreter wrappers (`node -e`, `sh -c`, `python -c`, ...)
// plus known trivially succeeding commands (`pwd`, `sleep 0`,
// `test 1 = 1`, shell builtins and info utilities) are no-ops, so a
// script made only of them needs the placeholder label + allowlist
// like any other placeholder — real code belongs in a file a
// reviewer can read (`node --test x.test.mjs`), not an inline string.
// Command names are anchored to a whole token, so a runner named
// `true-tests` is not the `true` builtin.
// Fourth gate round on #380 (8255670002) closed the info-command
// false-green: a version/help-only invocation of any tool
// (`pnpm --version`, `vitest --help`) and `git status` succeed
// without checking anything, standalone or as a `;` suffix masking
// a failing runner, so both are no-op segments.
// Fifth gate round on #380 (8257168751) closed three more: a `#`
// comment immediately after a control operator (`true;# comment`)
// is still a comment, so it cannot hide the trailing no-op;
// command/parameter substitution stays shell-active inside double
// quotes (`"$(printf true)"`, `"${x:-true}"`) and a bare expansion
// in command position (`$UNSET`) runs nothing, so all fail closed
// like unquoted substitution; and zero-argument `exec`/`nice`
// (kin: `ionice`, `prlimit`, assignment-only segments) succeed
// without running anything, so they are no-op segments — while
// `exec vitest run` / `nice vitest run` stay real via PREFIX.
// Sixth gate round on #380 (8257886464) closed the empty-run
// false-greens: a runner invocation that succeeds having run zero
// tests is a no-op segment — bare `node --test` (no target, or only
// targets that prove nothing: missing file, empty directory, glob
// matching nothing), Vitest/Jest `--passWithNoTests` (either
// spelling), list/collect-only runner forms, and a package manager
// `run` with no script name (`npm run` only lists scripts), kin
// included. `node --test <existing test file>` stays real.
// Seventh gate round on #380 (8262334905) closed two residuals of
// the sixth: package-manager global options before the subcommand
// (`npm --silent run`, `pnpm --filter <pkg> run`) no longer hide a
// bare `run`, and a Node test target must contain something that
// can run — an empty, whitespace-only, comment-only or
// declaration-only file (or a directory/glob matching only such
// files) executes zero tests and proves nothing.
// Eighth gate round on #380 (8263808658) closed the import-only
// residual of the seventh: a Node test target is meaningful only
// if it registers a test — a `test`/`it`/`describe`/`suite` call
// (`.only`/`.concurrent` allowed, `.skip`/`.todo` register zero
// running tests) outside comments and string literals. Imports,
// requires, assertions or other calls alone execute zero test
// cases under `node --test`, exit 0, and prove nothing. An
// aliased registration (`import { test as t }`) is not recognised
// and fails closed; rename the import, not the guard.
// Ninth gate round on #380 (8265883778) closed the unexecuted-
// registration residual of the eighth: a registration call inside
// an uninvoked helper, a false branch, a loop, or any other nested
// or guarded position registers nothing when the file runs, and a
// destructured/parameter/imported local binding shadows the
// runner's name the same way a plain declaration does. Only an
// unguarded top-level registration statement counts as proof (a
// `describe`/`suite` counts only with a direct inner `test`/`it`);
// conditional or helper-mediated registration fails closed —
// register at top level, not behind a helper or a branch.
// Tenth gate round on #380 (8267294914) closed the semicolonless
// early-exit residual of the ninth: a top-level `return` (CommonJS)
// or `process.exit(0)` separated from a later registration only by
// a newline (ASI) still makes that registration unreachable, so the
// exit scan no longer depends on a terminating semicolon or on the
// exit starting its statement (`const x = process.exit(0)` kin,
// member-access spellings included). A guarded conditional exit
// (`if (false) process.exit(0)`) does not poison a later
// registration.
// Eleventh gate round on #380 (8268836634) closed two more: an
// optional-chained early exit (`process?.exit(0);`, kin at the
// property, computed and call boundaries) still exits before any
// later registration, so the exit scan covers optional chaining;
// and a leading shell redirection (`>/dev/null echo ok`,
// `2>/dev/null echo ok`) is part of the command grammar, not a
// different command — redirections interleaved with assignments
// and wrappers are PREFIX, so the underlying command is what
// classifies (a real runner behind a leading redirection stays
// real). Remaining limit, stated plainly: an unrecognised command name is
// treated as real work (a custom runner binary is indistinguishable
// from a trivial one by name alone), and a file-based script's
// contents are trusted as reviewable code. This guard enforces the
// enumerated false-green shapes; it is not a shell analyser.
import { existsSync, globSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
const root = process.cwd();
const ALLOW = {
  "@avuny/lint-config": "config-only package; real test script runs boundaries.test.mjs",
  "@avuny/sync": "empty scaffold, no source yet",
  "@avuny/sync-contracts": "docs-only scaffold, spec/plan/progress in docs/, no source yet",
  "@avuny/sync-client": "docs-only scaffold, spec/plan/progress in docs/, no source yet",
  "@avuny/sync-server": "docs-only scaffold, spec/plan/progress in docs/, no source yet",
  "@avuny/tsconfig": "config-only package, no source to check",
  "@avuny/erp-admin": "empty scaffold, gated on #36/decision 4",
  "@avuny/workout-admin": "empty scaffold, no source yet",
  "@avuny/workout-api": "empty scaffold, no source yet",
  "@avuny/workout-mobile": "empty scaffold, no source yet",
  "@avuny/workout-contracts": "empty scaffold, no source yet",
  "@avuny/workout-db": "empty scaffold, no source yet",
  "@avuny/workout-domain": "empty scaffold, no source yet",
  "@avuny/workout-web": "empty scaffold, no source yet",
};
const skip = new Set(["node_modules", ".git", ".turbo", "dist"]);
const pkgs = [];
(function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) {
  if (skip.has(e.name)) continue;
  const p = join(d, e.name);
  if (e.isDirectory()) walk(p); else if (e.name === "package.json") pkgs.push(p);
}})(root);
const errors = []; const seen = new Set();
// Simple redirections trailing a no-op (`true >/dev/null`,
// `exit 0 2>&1`) do not make it real work. `&>file` is deliberately
// absent: under POSIX sh it backgrounds the command (see header).
const REDIRECT = String.raw`(?:\s+(?:\d*>>?|<<<?)\s*(?:&\d+|\S+))*`;
// Wrappers and prefixes that do not change what runs: assignments,
// `env`, `command`/`builtin`/`exec`, `time`, `nice`, `timeout <dur>`,
// `stdbuf`, `cross-env`, package-runner shims (`npx`, `pnpm exec`).
// A redirection token anywhere in the prefix grammar — leading
// (`>/dev/null echo ok`), interleaved with assignments, or between
// a wrapper and its command (`command >/dev/null echo ok`) — does
// not change what runs; the command after it classifies.
const REDIRECT_TOKEN = String.raw`(?:\d*[<>]&[0-9-]+|\d*(?:>>?|<<<?|<>|<|>\|)\s*(?:"[^"]*"|'[^']*'|[^\s;&|]+))`;
const PREFIX = String.raw`(?:(?:${REDIRECT_TOKEN}|[A-Za-z_]\w*=\S+|env(?:\s+(?:-\S+|\S+=\S+))*|command|builtin|exec|time|nice(?:\s+(?:-n\s+\S+|-\d+))?|timeout(?:\s+-\S+(?:\s+\S+)?)*\s+\S+|stdbuf(?:\s+-\S+)+|cross-env(?:\s+\S+=\S+)*|(?:npx|pnpx|bunx)(?:\s+-\S+)*|(?:pnpm|yarn|npm)\s+(?:exec|dlx|x))\s+)*`;
const EXIT_SEGMENT = new RegExp(
  String.raw`^${PREFIX}(?:exit(?:\s+0)?|return\s+0)${REDIRECT}$`,
);
// Optional path prefix (`/bin/true`, `./node_modules/.bin/true`); the
// command name itself must be a whole token, so `true-tests` and
// `echo-foo` are not the `true`/`echo` builtins.
const CMD = String.raw`(?:\S*/)?`;
// Known commands that succeed (or print) without checking anything:
// shell builtins, info/print utilities, and the named trivial forms.
const TRIVIAL = [
  "true", "false", "echo", "printf", "pwd", "sleep", "test", "\\[",
  "ls", "dir", "vdir", "cat", "head", "tail", "wc", "stat", "file",
  "whoami", "who", "users", "hostname", "hostid", "id", "groups",
  "logname", "uname", "arch", "nproc", "date", "uptime", "tty",
  "env", "printenv", "basename", "dirname", "realpath", "readlink",
  "pathchk", "seq", "expr", "factor", "numfmt", "cksum", "sum",
  "md5sum", "sha1sum", "sha224sum", "sha256sum", "sha384sum",
  "sha512sum", "b2sum", "comm", "join", "paste", "cut", "expand",
  "unexpand", "fold", "fmt", "nl", "od", "pr", "ptx", "shuf",
  "sort", "tac", "tr", "uniq", "df", "du", "sync", "stty", "link",
  "break", "continue",
  "ps", "top", "pgrep", "pidof", "free", "vmstat", "lscpu", "lsns",
  "mount", "findmnt", "lsblk", "ip", "ss", "netstat", "getent",
  "locale", "rev", "strings", "base64", "namei", "w", "last",
  "pinky", "toe", "alias", "bg", "bind", "builtin", "caller", "cd", "command",
  "compgen", "complete", "compopt", "declare", "dirs", "disown",
  "enable", "export", "fc", "fg", "getopts", "hash", "help",
  "history", "jobs", "let", "local", "logout", "mapfile", "popd",
  "pushd", "readonly", "readarray", "set", "shift", "shopt",
  "suspend", "times", "type", "typeset", "ulimit", "umask",
  "unalias", "unset", "wait", "which", "whereis", "whatis",
].join("|");
// Inline-interpreter wrappers: the code is a string no reviewer
// reads as a file, and `node -e "process.exit(0)"` / `sh -c 'exit 0'`
// are the canonical false-green. Any inline form is a no-op here,
// including the labelled-placeholder `node -e "console.log(...)"`,
// which then needs the allowlist like every placeholder.
const INLINE = String.raw`(?:(?:node|bun|deno|tsx|ts-node)\s+(?:-e|--eval|-p|--print|eval)\b.*|(?:sh|bash|dash|zsh|ksh|ash)\s+-c\b.*|(?:python3?|perl|ruby|php|lua|Rscript|osascript)\s+-(?:c|e|E|r)\b.*|(?:pwsh|powershell)\s+-(?:c|Command)\b.*|cmd\s+/c\b.*)`;
// Info-only invocations: every argument is a version/help flag or
// word, so the tool prints and exits 0 without checking anything
// (`pnpm --version`, `npm -v`, `git --version`, `vitest --help`).
// A real subcommand among the arguments (`vitest run --help`)
// keeps the segment real. `git status` (any flags) is the same
// shape: it reports the tree and succeeds either way.
const INFO_ONLY = String.raw`(?:\S+(?:\s+(?:--version|-v|--help|-h|version|help))+|${CMD}git\s+status(?:\s.*)?)`;
// Empty-run invocations: the runner succeeds having run zero tests.
// `--passWithNoTests` (Vitest/Jest, both spellings, not `=false`)
// makes an empty run green by design; list/collect-only forms print
// test names without running them; a package-manager `run` with no
// script name only lists scripts (`npm run`, kin `pnpm`/`yarn`/
// `bun`, `run-script`), and a bare package manager prints help or
// installs — neither checks anything.
// Package-manager global options may sit before the subcommand
// (`npm --silent run`, `pnpm --filter <pkg> run`, `yarn --cwd . run`)
// and must not hide a bare `run`. Known boolean globals consume no
// value, so `npm --silent test` stays a real test run; any other
// option may consume one value token (never `run` itself), so an
// unrecognised layout fails closed instead of reading as proof.
const MANAGER_FLAG = String.raw`\s+(?:--?(?:silent|workspace-root|recursive|if-present|ignore-scripts|parallel|stream|s|w|r)(?=\s|$)|-(?!--?(?:silent|workspace-root|recursive|if-present|ignore-scripts|parallel|stream|s|w|r)(?=\s|$))\S+(?:=\S+|\s+(?!(?:run|run-script)(?:\s|$))[^-\s]\S*)?)`;
const EMPTY_RUN = String.raw`(?:${CMD}(?:vitest|jest)(?:\s.*)?\s--pass(?:WithNoTests|-with-no-tests)(?:=(?:true|1))?(?:\s.*)?|${CMD}(?:vitest\s+list|jest(?:\s.*)?\s--listTests|pytest(?:\s.*)?\s--collect-only|mocha(?:\s.*)?\s--dry-run)(?:\s.*)?|${CMD}(?:npm|pnpm|yarn|bun)(?:${MANAGER_FLAG})*(?:\s+(?:run|run-script))?(?:${MANAGER_FLAG})*${REDIRECT})`;
// Zero-argument wrappers (`exec`, `nice`, `ionice`, `prlimit` with
// only flags/redirections) run nothing; in front of a command they
// are PREFIX and the command decides. They cannot sit in TRIVIAL:
// regex backtracking would read `exec vitest run` as trivial `exec`
// with arguments.
const NOOP_SEGMENT = new RegExp(
  String.raw`^${PREFIX}(?:${CMD}(?:${TRIVIAL})(?:\s.*|>>?.*)?|:(?:\s.*)?|${INLINE}|${INFO_ONLY}|${EMPTY_RUN}|(?:exit(?:\s+0)?|return\s+0)${REDIRECT}|(?:\d*>>?\s*\S+\s*)+|(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)\s*)+|(?:exec|nice|ionice|prlimit)(?:\s+-\S+(?:\s+\S+)?)*${REDIRECT})$`,
);
// A non-final `exec` replaces the shell process: everything after it
// never runs (`exec true; vitest run`).
const EXEC_SEGMENT = new RegExp(
  String.raw`^(?:(?:${REDIRECT_TOKEN}|[A-Za-z_]\w*=\S+|command|builtin)\s+)*exec(?:\s|$)`,
);
// Split on &&, ||, ;, & and newlines only outside quotes, keeping the
// operator before each segment, so printed text such as
// `echo "placeholder; done"` stays one segment (CodeRabbit on #380).
// An unquoted `#` at a word boundary starts a shell comment: the rest
// of the line is dropped, so `true # comment` classifies as `true`.
const splitSegments = (v) => {
  const parts = [];
  let current = "";
  let operator = null;
  let quote = null;
  const push = () => {
    const text = current.trim();
    if (text) parts.push({ operator, text });
    current = "";
  };
  for (let i = 0; i < v.length; i += 1) {
    const ch = v[i];
    if (quote) {
      current += ch;
      if (ch === "\\" && quote === '"' && i + 1 < v.length) current += v[++i];
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === "\\" && i + 1 < v.length) {
      current += ch + v[++i];
    } else if (ch === "#" && (i === 0 || /[\s;&|()<>]/.test(v[i - 1]))) {
      while (i < v.length && v[i] !== "\n") i += 1;
      i -= 1;
    } else if (ch === "&" && v[i - 1] === ">" && /[0-9-]/.test(v[i + 1] ?? "")) {
      current += ch; // fd duplication (`2>&1`, `>&2`), not background.
      // `&>file` falls through to the operator branch: Bash-only
      // syntax that backgrounds the command under POSIX sh.
    } else if (ch === ";" || ch === "\n" || v.startsWith("&&", i) ||
               v.startsWith("||", i) || ch === "&" || ch === "|") {
      push();
      operator = v.startsWith("&&", i) ? "&&"
        : v.startsWith("||", i) ? "||"
        : ch === "&" ? "&" : ch === "|" ? "|" : ";";
      if (operator === "&&" || operator === "||") i += 1;
    } else current += ch;
  }
  push();
  return parts;
};
// Bare `node --test` discovers nothing in an empty package and
// exits 0 with 0 tests, so it proves nothing unless a target is
// named and present: an existing test file, a non-empty directory,
// or a glob matching something, resolved from the package directory.
// Flags (with values) are not targets.
const NODE_TEST = new RegExp(
  String.raw`^${PREFIX}${CMD}node\s+(?:-\S+(?:=\S+)?\s+)*--test(?:\s+(.*))?$`,
);
const VALUE_FLAGS = new Set([
  "--test-reporter", "--test-reporter-destination", "--test-name-pattern",
  "--test-skip-pattern", "--test-concurrency", "--test-timeout",
  "--test-shard", "--experimental-test-coverage", "--conditions",
  "--import", "--require", "--loader", "--max-old-space-size",
]);
// A named target proves nothing unless it registers a test: an
// empty, comment-only, declaration-only, import-only or
// assert-only file executes zero test cases under `node --test`
// and exits 0. Meaningful means a `test`/`it`/`describe`/`suite`
// registration call (`.only`/`.concurrent` allowed; `.skip` and
// `.todo` register zero running tests) in the source with
// comments and string literals stripped, so neither can hide a
// fake registration. A member call (`/x/.test(y)`), a declaration
// (`function test(`) and an aliased import are not registrations
// and fail closed. A registered test's body stays trusted as
// reviewable code (see header limit).
const REGISTRATION =
  /(?<![\w$.])(test|it|describe|suite)\s*(?:(?:\?\.\s*|\.\s*)(?:only|concurrent)\s*)?(?:\?\.)?\s*\(/g;
const REG_NAMES = new Set(["test", "it", "describe", "suite"]);
// A registration proves something only where it actually runs when
// the file loads: unguarded at top level. Nested (helper, branch,
// loop, block, callback, argument) or guarded (`if (false) test()`,
// `false && test()`, a ternary, an arrow body) registrations are
// not proof and fail closed, as does one after a top-level
// `return`/`process.exit`. A `describe`/`suite` additionally needs
// a direct inner `test`/`it`, or it registers an empty suite.
const depthsAt = (src, idx) => {
  let brace = 0, paren = 0, bracket = 0;
  for (let i = 0; i < idx; i += 1) {
    const ch = src[i];
    if (ch === "{") brace += 1; else if (ch === "}") brace -= 1;
    else if (ch === "(") paren += 1; else if (ch === ")") paren -= 1;
    else if (ch === "[") bracket += 1; else if (ch === "]") bracket -= 1;
  }
  return { brace, paren, bracket };
};
const GUARD = /\b(?:if|else|for|while|do|switch|catch|function)\b|=>|&&|\|\||\?(?!\.)/;
const fileProvesNothing = (p) => {
  try {
    const raw = readFileSync(p, "utf8");
    // Bindings of a registration name from `node:test` are the real
    // registration; the same name bound from anywhere else (import,
    // require, destructuring, declaration, reassignment) shadows it.
    // Checked on the raw source, before string literals are stripped.
    const realBound = new Set(); const bindingShadow = new Set();
    const noteBinding = (imported, bound, source) => {
      if (!REG_NAMES.has(bound)) return;
      if (source === "node:test" && imported === bound) realBound.add(bound);
      else bindingShadow.add(bound);
    };
    for (const m of raw.matchAll(
      /import\s+(?:\{([^}]*)\}|(\w+))\s+from\s*["']([^"']+)["']/g)) {
      if (m[1] != null)
        for (const e of m[1].split(",")) {
          const parts = e.trim().split(/\s+as\s+/);
          if (parts[0]) noteBinding(parts[0], parts.at(-1), m[3]);
        }
      else noteBinding(m[2] === "test" ? "test" : "default", m[2], m[3]);
    }
    for (const m of raw.matchAll(
      /\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\(\s*["']([^"']+)["']\s*\)/g))
      for (const e of m[1].split(",")) {
        const parts = e.trim().split(/\s*:\s*/);
        if (parts[0]) noteBinding(parts[0], parts.at(-1).split("=")[0].trim(), m[2]);
      }
    for (const m of raw.matchAll(
      /\b(?:const|let|var)\s+(test|it|describe|suite)\s*=\s*require\(\s*["']([^"']+)["']\s*\)(?:\s*\.\s*(\w+))?/g))
      noteBinding(m[3] ?? m[1], m[1], m[2]);
    const src = raw
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|\s)\/\/.*$/gm, "$1")
      .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, '""');
    const shadowed = new Set(
      [...bindingShadow].filter((n) => !realBound.has(n)));
    for (const m of src.matchAll(
      /\b(?:function|class)\s+(test|it|describe|suite)\b|\b(?:const|let|var)\s+(test|it|describe|suite)\s*=/g))
      if (!realBound.has(m[1] ?? m[2])) shadowed.add(m[1] ?? m[2]);
    // Destructured bindings: `const { test } = { test() {} }`,
    // `const { x: test } = ...`, `const [test] = ...` shadow too
    // (`{ test: t }` binds `t`, not `test`, and does not).
    for (const m of src.matchAll(
      /\b(?:const|let|var)\s*[\[{]([^\]}]*)[\]}]\s*=/g))
      for (const name of REG_NAMES)
        if (new RegExp(
          `(?:^|[,{])\\s*${name}\\s*(?:[,}=]|$)|:\\s*${name}\\s*(?:[,}]|$)`,
        ).test(m[1]) && !realBound.has(name)) shadowed.add(name);
    // Reassignment replaces the imported registration.
    for (const m of src.matchAll(
      /(?<![\w$.])(test|it|describe|suite)\s*=(?![=>])/g))
      if (!/\b(?:const|let|var)\s*$/.test(src.slice(0, m.index)))
        shadowed.add(m[1]);
    // Top-level statement boundaries (`;` and closing `}`), used to
    // tell whether a registration sits in a guarded segment. Newlines
    // are deliberately not boundaries here: `if (false)\ntest(...)`
    // must keep its guard.
    const boundaries = [0];
    {
      let brace = 0, paren = 0, bracket = 0;
      for (let i = 0; i < src.length; i += 1) {
        const ch = src[i];
        if (ch === "{") brace += 1;
        else if (ch === "}") { brace -= 1; if (brace === 0 && paren === 0) boundaries.push(i + 1); }
        else if (ch === "(") paren += 1; else if (ch === ")") paren -= 1;
        else if (ch === "[") bracket += 1; else if (ch === "]") bracket -= 1;
        else if (ch === ";" && brace === 0 && paren === 0 && bracket === 0)
          boundaries.push(i + 1);
      }
    }
    const segmentBefore = (idx) => {
      let start = 0;
      for (const b of boundaries) if (b <= idx) start = b;
      return src.slice(start, idx);
    };
    // First unguarded top-level exit: a registration after it never
    // runs. Semicolonless ASI forms count (`return\ntest(...)`,
    // `process.exit(0)\ntest(...)`), as do exits that do not start
    // their statement (`const x = process.exit(0)`) and member-access
    // spellings (`process . exit (0)`, `.call`/`.apply`, computed
    // `process["exit"](0)`, optional-chained `process?.exit(0)` /
    // `process.exit?.(0)` / `process?.["exit"](0)` — strings are stripped above, so any
    // computed call on `process` fails closed). A guarded exit
    // (`if (...)`/`else`/`&&`/`||`/ternary/arrow immediately before
    // it) is conditional and does not poison a later registration.
    const exitGuarded = (idx) => {
      const before = src.slice(0, idx).replace(/\s+$/, "");
      if (/(?:&&|\|\||\?|=>|\belse|\bdo)$/.test(before)) return true;
      // Ternary colon guards; a label colon (`x: process.exit(0)`)
      // executes unconditionally and does not.
      if (before.endsWith(":") && segmentBefore(idx).includes("?"))
        return true;
      if (!before.endsWith(")")) return false;
      let depth = 0;
      for (let i = before.length - 1; i >= 0; i -= 1) {
        if (before[i] === ")") depth += 1;
        else if (before[i] === "(" && (depth -= 1) === 0)
          return /\b(?:if|for|while|switch|catch)\s*$/
            .test(before.slice(0, i));
      }
      return false;
    };
    let exitAt = Infinity;
    for (const m of src.matchAll(
      /(?<![\w$.])(?:return\b|process\s*(?:(?:\?\.\s*|\.\s*)(?:exit|abort)|\s*(?:\?\.)?\s*\[[^\]]*\])(?:\s*(?:\?\.\s*|\.\s*)(?:call|apply))?\s*(?:\?\.)?\s*\()/g)) {
      if (depthsAt(src, m.index).brace !== 0) continue;
      if (exitGuarded(m.index)) continue;
      exitAt = Math.min(exitAt, m.index);
    }
    for (const m of src.matchAll(REGISTRATION)) {
      if (shadowed.has(m[1]) || m.index > exitAt) continue;
      if (/\bfunction\s*$/.test(src.slice(0, m.index))) continue;
      const d = depthsAt(src, m.index);
      if (d.brace !== 0 || d.paren !== 0 || d.bracket !== 0) continue;
      if (GUARD.test(segmentBefore(m.index))) continue;
      if (m[1] === "test" || m[1] === "it") return false;
      // describe/suite: needs a direct inner test/it in its callback.
      let paren = 0, end = src.length;
      for (let i = m.index; i < src.length; i += 1) {
        if (src[i] === "(") paren += 1;
        else if (src[i] === ")" && (paren -= 1) === 0) { end = i; break; }
      }
      const body = src.slice(m.index, end);
      for (const inner of body.matchAll(REGISTRATION)) {
        if (inner[1] !== "test" && inner[1] !== "it") continue;
        if (shadowed.has(inner[1])) continue;
        if (depthsAt(body, inner.index).brace !== 1) continue;
        const segStart = Math.max(
          body.lastIndexOf(";", inner.index), body.lastIndexOf("{", inner.index));
        if (!GUARD.test(body.slice(segStart + 1, inner.index))) return false;
      }
    }
    return true;
  } catch { return true; }
};
// `node --test <dir>` only discovers test-pattern files, so a
// directory proves something only if a meaningful test-pattern
// file lives under it.
const TEST_FILE = /(?:\.test|-test|^test-)\.[cm]?[jt]s$/;
const dirProvesNothing = (d, inTestDir = false) => {
  try {
    return !readdirSync(d, { withFileTypes: true }).some((e) => {
      if (skip.has(e.name)) return false;
      const p = join(d, e.name);
      if (e.isDirectory())
        return !dirProvesNothing(p, inTestDir || e.name === "test" || e.name === "tests");
      return e.isFile() && (inTestDir || TEST_FILE.test(e.name)) &&
        !fileProvesNothing(p);
    });
  } catch { return true; }
};
const nodeTestProvesNothing = (text, pkgDir) => {
  const m = NODE_TEST.exec(text.replace(/(?:\s+\d*>>?\s*\S+)+$/, ""));
  if (!m) return false;
  const tokens = (m[1] ?? "").split(/\s+/).filter(Boolean)
    .map((t) => t.replace(/^["']|["']$/g, ""));
  const targets = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t === "--") { targets.push(...tokens.slice(i + 1)); break; }
    if (t.startsWith("-")) {
      if (!t.includes("=") && VALUE_FLAGS.has(t)) i += 1;
    } else targets.push(t);
  }
  if (targets.length === 0) return true;
  return targets.every((t) => {
    if (/[*?[\]]/.test(t)) {
      try {
        return globSync(t, { cwd: pkgDir }).every((m) => {
          const p = join(pkgDir, m);
          return !existsSync(p) || statSync(p).isDirectory()
            ? dirProvesNothing(p)
            : fileProvesNothing(p);
        });
      } catch { return true; }
    }
    const p = join(pkgDir, t);
    if (!existsSync(p)) return true;
    return statSync(p).isDirectory() ? dirProvesNothing(p) : fileProvesNothing(p);
  });
};
const isNoopSegment = (text, pkgDir) =>
  NOOP_SEGMENT.test(text) || nodeTestProvesNothing(text, pkgDir);
const isNoop = (parts, pkgDir) =>
  parts.length > 0 && parts.every((p) => isNoopSegment(p.text, pkgDir));
// Subshell / command or parameter substitution is outside the
// supported grammar and fails closed: `(true)`, `$(true)`, backticks
// and `${x:-true}` can hide a no-op from segment classification, and
// double quotes do not inert them. Single-quoted text and quoted
// parentheses (the usual `node -e "console.log('...')"` placeholder)
// are unaffected.
const hasUnquotedSubshell = (v) => {
  let quote = null;
  for (let i = 0; i < v.length; i += 1) {
    const ch = v[i];
    if (quote) {
      if (ch === "\\" && quote === '"') i += 1;
      else if (ch === quote) quote = null;
      // Double quotes do not inert substitution: "$(printf true)",
      // "`printf true`" and "${x:-true}" all expand before running.
      else if (quote === '"' &&
               (ch === "`" || v.startsWith("$(", i) || v.startsWith("${", i)))
        return true;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "\\") i += 1;
    else if (ch === "#" && (i === 0 || /[\s;&|()<>]/.test(v[i - 1]))) {
      while (i < v.length && v[i] !== "\n") i += 1;
    } else if (ch === "(" || ch === "`" || v.startsWith("${", i)) return true;
  }
  return false;
};
// Shapes that can skip or mask a real runner, whatever else the script
// contains: `||` short-circuits/masks, `&` backgrounds, `|` hands the
// exit status to the last pipeline command, a non-final `exit 0`
// skips everything after it, and an all-no-op suffix after
// `;`/newline replaces the runner's exit status. A no-op after `&&`
// is safe: it only runs when the runner already succeeded.
const maskingShape = (v, parts, pkgDir) => {
  if (hasUnquotedSubshell(v))
    return "subshell/command or parameter substitution is outside the supported grammar";
  // A bare expansion in command position (`$UNSET`, `"$@"`) expands
  // to nothing or to an unreviewable command name; fail closed.
  if (parts.some((p) =>
    new RegExp(String.raw`^(?:(?:${REDIRECT_TOKEN}|[A-Za-z_]\w*=\S+|command|builtin|exec|env|nice|time)\s+)*"?\$[A-Za-z_@*#?$!0-9-]`).test(p.text)))
    return "a shell expansion in command position is outside the supported grammar";
  if (parts.some((p) => p.operator === "||")) return "|| can skip or mask the real command";
  if (parts.some((p) => p.operator === "&")) return "& backgrounds the real command";
  if (parts.some((p) => p.operator === "|"))
    return "| hands the exit status to the last pipeline command";
  if (parts.slice(0, -1).some((p) => EXIT_SEGMENT.test(p.text)))
    return "a non-final exit 0 skips everything after it";
  if (parts.slice(0, -1).some((p) => EXEC_SEGMENT.test(p.text)))
    return "a non-final exec replaces the shell and skips everything after it";
  // Negation inverts the runner's status; control-flow keywords and
  // brace groups can skip it entirely. Both are unsupported grammar:
  // fail closed instead of reading them as proof. Only a segment's
  // first token counts, so quoted text (`echo "if only"`) is safe.
  // `eval`/`trap` hide code in a string the same way inline
  // interpreters do, and a trap can rewrite the exit status.
  const CONTROL = new RegExp(
    String.raw`^(?:(?:${REDIRECT_TOKEN}|[A-Za-z_]\w*=\S+)\s+)*(?:!|if|then|elif|else|fi|for|while|until|do|done|case|esac|select|function|coproc|eval|trap|\{|\}|\[\[)(?:\s|$)`,
  );
  if (parts.some((p) => CONTROL.test(p.text)))
    return "shell negation/control flow/eval/trap is outside the supported grammar and can skip or invert the real command";
  if (!isNoop(parts, pkgDir))
    for (let i = 1; i < parts.length; i += 1)
      if (parts[i].operator === ";" &&
          parts.slice(i).every((p) => isNoopSegment(p.text, pkgDir)))
        return "a trailing no-op chain after ; replaces the real command's exit status";
  return null;
};
for (const f of pkgs) {
  const pkg = JSON.parse(readFileSync(f, "utf8"));
  const rel = relative(root, f);
  if (!pkg.scripts?.test && !rel.startsWith("scripts/fixtures/"))
    errors.push(`${rel} (${pkg.name}): no test script — silently absent from the root test run; add a real test script or a labelled placeholder with an allowlist entry`);
  for (const k of ["build", "lint", "typecheck", "test"]) {
    const v = pkg.scripts?.[k];
    if (v == null) continue;
    if (!v.trim()) {
      // An empty test script outside fixtures already reported as missing.
      if (!(k === "test" && v === "" && !rel.startsWith("scripts/fixtures/")))
        errors.push(`${rel} (${pkg.name}): blank ${k} script runs nothing and reads as proof: ${JSON.stringify(v)}`);
      continue;
    }
    const parts = splitSegments(v);
    if (parts.length === 0) {
      // Comment-only (or operator-only): the shell runs nothing, and a
      // label inside a comment is not a labelled placeholder.
      errors.push(`${rel} (${pkg.name}): comment-only ${k} script runs nothing and reads as proof: ${v}`);
      continue;
    }
    const masking = maskingShape(v, parts, dirname(f));
    if (masking) {
      errors.push(`${rel} (${pkg.name}): ${k} script can present as proof without running it (${masking}): ${v}`);
      continue;
    }
    if (!isNoop(parts, dirname(f))) continue;
    if (!/placeholder/.test(v))
      errors.push(`${rel} (${pkg.name}): unlabelled no-op ${k} script reads as proof and proves nothing: ${v}`);
    else if (ALLOW[pkg.name]) seen.add(pkg.name);
    else errors.push(`${rel} (${pkg.name}): placeholder ${k} script not allowlisted: ${v}`);
  }
}
for (const name of Object.keys(ALLOW))
  if (!seen.has(name)) errors.push(`stale allowlist entry ${name}: no placeholder script found, remove it`);
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
for (const name of [...seen].sort())
  // No canonical per-package owner is recorded in the repo yet, so the
  // debt line names that explicitly instead of inventing an owner
  // (gate 035 on #380, finding 4); coordinator allocates.
  console.log(`allowlisted-placeholder: ${name} — owner: unassigned (coordinator allocates) — ${ALLOW[name]}`);
console.log(`check-placeholders OK (${seen.size} allowlisted scaffold packages, no new placeholders)`);
