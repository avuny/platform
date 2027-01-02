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
// real). Twelfth gate round on #380 (8270354573) closed three more
// false-greens: an early exit is exempt only where its guard is
// proven not to execute (`if (false) process.exit(0)`), so an
// always-true or unknown branch, loop, ternary or short-circuit
// exit — in a block or bare — poisons a later registration; a
// template literal's interpolations are executable code, so an
// exit inside `${...}` counts while template text stays inert;
// and value-taking Node options before `--test`
// (`node --require ./setup.cjs --test x.test.mjs`) are consumed as
// flag values, so the zero-registration target is still analysed.
// Thirteenth gate round on #380 (8272373043) closed three more:
// a registration whose options object skips/todos it
// (`test("x", { skip: true }, fn)`, unknown conditions included)
// or that has no handler registers zero running tests; an exit
// inside a function that is invoked at load (IIFE, called helper,
// callback handed to a non-registration call, method/getter that
// is referenced) exits before later registrations, where only a
// proven-uninvoked body (bound name never referenced, test body)
// is exempt; and a same-package script alias
// (`test: "pnpm run test:unit"`) resolves recursively to its leaf
// script, cycles and unresolved aliases failing closed, with
// `test:*` (and kin) script bodies checked in their own right.
// Fifteenth gate round on #380 (8274704847, dual 025+005 concurring)
// closed two more: shell quoting/escaping in the command word
// (`'true'`, `t\ru\e`, `t''rue`, `'vitest' --passWithNoTests`, a
// quoted alias manager) no longer hides the command — every segment
// is shell-word-normalised (quotes/escapes resolved, word boundaries
// kept) before classification; and a file-backed runner
// (`node scripts/no-op.mjs` whose file only exits 0) is no longer
// trusted by name — the entry file is inspected and must prove
// meaningful work (a registration, a spawned recognised runner whose
// status propagates, a relative import that proves either; shell
// entries must contain a non-no-op command, other interpreters a
// recognised test framework), kin included (bun/deno/tsx, sh-family,
// python/perl/ruby/php/lua, a directly executed script file). A
// missing entry file fails closed like a missing `node --test`
// target. Sixteenth gate round on #380 (8276394822) closed four
// file-backed residuals: only a synchronous spawned runner whose
// own status variable is propagated proves work (an unawaited async
// spawn plus an unrelated `process.exitCode = 0` proves nothing);
// a shell entry file gets the same masking analysis as a package
// script (`vitest run || true` inside the file masks exactly like
// it does inline); another interpreter's entry must invoke a test
// framework, not merely import or mention one in a comment; and a
// directly executed file is inspected whatever its extension
// (shebang chooses the analyser, an unrecognised executable fails
// closed — invoke a named runner, not an opaque bin path).
// Seventeenth gate round on #380 (8277978668, dual 025+005
// concurring) closed the last two: another interpreter's entry
// proves work only when a framework call sits on a top-level
// (unindented, reachable) statement — a trailing comment, an
// uncalled helper, or a false branch naming the framework proves
// nothing; and an unrecognised bare command (`git diff --quiet`,
// any unknown utility) fails closed — only a reviewed runner/
// checker allowlist, a delegated manager script, an interpreter
// entry judged by its file, or an inspected existing file proves
// work. This guard enforces the enumerated false-green shapes; it
// is not a shell analyser. Eighteenth gate round on #380
// (8299102978) closed the empty-callback residual: a registered
// test whose handler is empty, print-only, literal-return or
// declaration-only executes no assertion and exits 0, so the
// handler body must contain a call that can fail (print,
// self-skip/todo and exit calls excluded), a `throw`, or a `new`
// outside any nested uninvoked function; a named handler must
// resolve to one in-file definition, and an empty subtest
// (`t.test("x", () => {})`) is not proof either. Nineteenth gate
// round on #380 (8301568654) closed bare construction and the
// direct empty in-file helper/method. Twentieth gate round on
// #380 (8303343225, dual 025+005 concurring) closed the trusted-
// external-call residual: a parameter-forwarding helper
// (`invoke(fn) { fn(); }` handed an empty callback), a
// destructured alias of an in-file no-op, and an imported or
// re-exported no-op helper (assertion-shaped included) no longer
// count as meaningful merely because their implementation sits
// outside the handler. The trust surface is now narrow and
// reviewable: genuine assertion APIs only (`node:assert` /
// `node:assert/strict` imports and requires, `expect`/`assert`
// from vitest/chai/jest globals packages, or an unbound
// `assert`/`expect` the file does not shadow or assign), a
// `throw`, or an in-file definition (destructured/member alias
// and callback-parameter invocation resolved) whose own body
// proves one of those. Every other bound call target —
// parameter, destructured, imported, aliased — fails closed.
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
// Shell-word normalisation (gate 8274704847 F1): `'true'`, `t\ru\e`
// and `t''rue` all execute as `true`, so quotes/escapes are resolved
// word by word before classification — a quoted command word cannot
// hide a no-op, and a quoted real runner (`'vitest' run`) stays real.
// Word boundaries are kept: a word containing whitespace or shell
// metacharacters is re-quoted, so printed text (`echo "a; b"`) stays
// one argument; an assignment keeps its `NAME=` head; a redirection
// (`true>/dev/null`, `2>&1`, `>'/dev/null'`) stays one token.
const normalizeSegment = (text) => {
  const tokens = [];
  let current = "", started = false, quote = null;
  const push = () => { if (started) tokens.push(current); current = ""; started = false; };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === "\\" && quote === '"' && i + 1 < text.length)
        current += text[++i];
      else current += ch;
    } else if (ch === '"' || ch === "'") { quote = ch; started = true; }
    else if (ch === "\\" && i + 1 < text.length) {
      current += text[++i]; started = true;
    } else if (/\s/.test(ch)) push();
    else if (ch === "<" || ch === ">") {
      // A redirection: leading fd digits belong to it, and an
      // attached target (`>/dev/null`, `>&2`, `>'/dev/null'`) is
      // part of the same token; a preceding word ends first.
      if (!/^\d*$/.test(current)) push();
      started = true;
      current += ch;
      if (text[i + 1] === ch) current += text[++i];
      if (text[i + 1] === "&" || text[i + 1] === "|") current += text[++i];
      while (i + 1 < text.length && !/[\s;&|]/.test(text[i + 1])) {
        const next = text[++i];
        if (next === '"' || next === "'") {
          while (i + 1 < text.length && text[i + 1] !== next) {
            i += 1;
            if (text[i] === "\\" && next === '"' && i + 1 < text.length) i += 1;
            current += text[i];
          }
          i += 1; // closing quote
        } else if (next === "\\" && i + 1 < text.length) current += text[++i];
        else current += next;
      }
      push();
    } else { current += ch; started = true; }
  }
  push();
  const SAFE = /^[A-Za-z0-9_@%+=:,./*?[\]{}~^#!$()+-]+$/;
  const requote = (t) => `'${t.replaceAll("'", "'\\''")}'`;
  return tokens.map((t) => {
    if (/^\d*(?:>>?|<{1,3}|>&|<&|<>|>\|)\S*$/.test(t) || SAFE.test(t)) return t;
    const assign = /^([A-Za-z_]\w*)=([\s\S]*)$/.exec(t);
    if (assign) return `${assign[1]}=${requote(assign[2])}`;
    return requote(t);
  }).join(" ");
};
// Bare `node --test` discovers nothing in an empty package and
// exits 0 with 0 tests, so it proves nothing unless a target is
// named and present: an existing test file, a non-empty directory,
// or a glob matching something, resolved from the package directory.
// Flags (with values) are not targets.
const NODE_HEAD = new RegExp(String.raw`^${PREFIX}${CMD}node\s+(.*)$`);
const VALUE_FLAGS = new Set([
  "--test-reporter", "--test-reporter-destination", "--test-name-pattern",
  "--test-skip-pattern", "--test-concurrency", "--test-timeout",
  "--test-shard", "--experimental-test-coverage", "--conditions",
  "--import", "--require", "--loader", "--experimental-loader",
  "--max-old-space-size", "--env-file", "--env-file-if-exists",
  "--input-type", "--stack-trace-limit", "--trace-event-categories",
  "--trace-event-file-pattern", "--heapsnapshot-signal",
  "--diagnostic-dir", "--report-directory", "--report-filename",
  "--cpu-prof-dir", "--cpu-prof-name", "--heap-prof-dir",
  "--heap-prof-name", "--secure-heap", "--secure-heap-min",
  "--watch-path", "--experimental-permission",
  "-r", "-C",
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
// and fail closed. The handler body must also be able to fail
// (a non-print call, `throw`, or `new` on its executable
// surface): an empty, print-only, literal-return or
// declaration-only callback is a false green, not a test. A
// called helper stays trusted as reviewable code (see header
// limit); a named handler must resolve in-file.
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

// Strip comments, string literals, regex literals and template
// *text* to spaces (newlines preserved, so ASI boundaries survive),
// while keeping template interpolations as the executable code they
// are: `` `x${process.exit(0)}` `` exits before a later registration
// and must not read as inert string content (gate 8270354573 F2).
// The `${`/`}` delimiters are blanked too, so interpolation code
// sits at the surrounding depth.
const stripNonCode = (raw) => {
  const out = [...raw].map((ch) => (ch === "\n" ? "\n" : " "));
  const stack = [{ template: false, interp: false, brace: 0 }];
  let prev = ""; // last significant code token, for regex detection
  const blank = (i) => { if (raw[i] !== "\n") out[i] = " "; };
  for (let i = 0; i < raw.length; i += 1) {
    const frame = stack.at(-1);
    const ch = raw[i];
    if (frame.template) {
      if (ch === "\\") { blank(i); if (i + 1 < raw.length) blank(++i); }
      else if (ch === "`") { blank(i); stack.pop(); prev = "x"; }
      else if (ch === "$" && raw[i + 1] === "{") {
        blank(i); blank(i + 1); i += 1;
        stack.push({ template: false, interp: true, brace: 0 });
        prev = "";
      } else blank(i);
      continue;
    }
    if (ch === "/" && raw[i + 1] === "/") {
      while (i < raw.length && raw[i] !== "\n") blank(i++);
      i -= 1; continue;
    }
    if (ch === "/" && raw[i + 1] === "*") {
      blank(i); blank(i + 1); i += 2;
      while (i < raw.length && !(raw[i] === "*" && raw[i + 1] === "/"))
        blank(i++);
      if (i < raw.length) { blank(i); blank(i + 1); i += 1; }
      continue;
    }
    if (ch === "'" || ch === '"') {
      blank(i); i += 1;
      while (i < raw.length && raw[i] !== ch && raw[i] !== "\n") {
        blank(i);
        if (raw[i] === "\\" && i + 1 < raw.length) blank(++i);
        i += 1;
      }
      if (i < raw.length && raw[i] === ch) blank(i); else i -= 1;
      prev = "x"; continue;
    }
    if (ch === "`") {
      blank(i);
      stack.push({ template: true, interp: false, brace: 0 });
      continue;
    }
    if (ch === "/" && (prev === "" ||
        /[=(:,;!&|?{}[\]+\-*%<>^~]$/.test(prev) ||
        /\b(?:return|typeof|case|in|of|new|delete|void|instanceof|yield|await|do|else)$/.test(prev))) {
      // Regex literal: blank through the closing slash and flags.
      let inClass = false; blank(i); i += 1;
      while (i < raw.length && raw[i] !== "\n") {
        blank(i);
        if (raw[i] === "\\" && i + 1 < raw.length) blank(++i);
        else if (raw[i] === "[") inClass = true;
        else if (raw[i] === "]") inClass = false;
        else if (raw[i] === "/" && !inClass) break;
        i += 1;
      }
      while (i + 1 < raw.length && /[a-z]/i.test(raw[i + 1])) blank(++i);
      prev = "x"; continue;
    }
    if (frame.interp && ch === "{") frame.brace += 1;
    if (frame.interp && ch === "}") {
      if (frame.brace === 0) { blank(i); stack.pop(); prev = "x"; continue; }
      frame.brace -= 1;
    }
    out[i] = ch;
    if (!/\s/.test(ch)) {
      // Track the trailing word/operator for regex detection.
      prev = /[\w$]/.test(ch)
        ? (prev.match(/[\w$]+$/)?.[0] ?? "") + ch
        : ch;
    }
  }
  return out.join("");
};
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
    const src = stripNonCode(raw);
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
    // First load-time exit: a registration after it never runs.
    // Semicolonless ASI forms count (`return\ntest(...)`,
    // `process.exit(0)\ntest(...)`), as do exits that do not start
    // their statement (`const x = process.exit(0)`) and member-access
    // spellings (`process . exit (0)`, `.call`/`.apply`, computed
    // `process["exit"](0)`, optional-chained `process?.exit(0)` /
    // `process.exit?.(0)` / `process?.["exit"](0)` — strings are
    // stripped above, so any computed call on `process` fails
    // closed). An exit is exempt only where it is proven not to
    // execute at load: inside a function/method/class body, or
    // behind a guard proven false (`if (false)`, `false &&`,
    // `true ||`, a proven-false ternary arm). An always-true or
    // unknown branch, loop, ternary or short-circuit exit — bare
    // or in a block (`if (true) { process.exit(0); }`, a plain
    // block, `try { ... }`) — poisons a later registration
    // (gate 8270354573 F1: "inside an if" is not "not executed").
    const constValue = (expr) => {
      let e = expr.trim();
      // Strip one wrapping paren pair at a time.
      while (e.startsWith("(") && e.endsWith(")")) {
        let depth = 0, wraps = true;
        for (let i = 0; i < e.length; i += 1) {
          if (e[i] === "(") depth += 1;
          else if (e[i] === ")" && (depth -= 1) === 0 && i < e.length - 1)
            wraps = false;
        }
        if (!wraps) break;
        e = e.slice(1, -1).trim();
      }
      // Three-valued && / || over proven-constant operands.
      for (const op of ["||", "&&"]) {
        let depth = 0;
        for (let i = 0; i < e.length - 1; i += 1) {
          if ("([{".includes(e[i])) depth += 1;
          else if (")]}".includes(e[i])) depth -= 1;
          else if (depth === 0 && e.startsWith(op, i)) {
            const a = constValue(e.slice(0, i));
            const b = constValue(e.slice(i + 2));
            if (op === "&&") {
              if (a === false || b === false) return false;
              if (a === true && b === true) return true;
            } else {
              if (a === true || b === true) return true;
              if (a === false && b === false) return false;
            }
            return null;
          }
        }
      }
      if (/^!\s*/.test(e)) {
        const v = constValue(e.replace(/^!\s*/, ""));
        return v === null ? null : !v;
      }
      if (e === "true") return true;
      if (["false", "null", "undefined", "NaN", "void 0"].includes(e))
        return false;
      if (/^-?\d+(?:\.\d+)?$/.test(e)) return Number(e) !== 0;
      return null;
    };
    const matchingOpen = (text, closeIdx) => {
      let depth = 0;
      for (let i = closeIdx; i >= 0; i -= 1) {
        if (text[i] === ")") depth += 1;
        else if (text[i] === "(" && (depth -= 1) === 0) return i;
      }
      return -1;
    };
    // The condition of the `if` an `else` belongs to, if findable.
    const elseIfValue = (elseIdx) => {
      const before = src.slice(0, elseIdx);
      const m = [...before.matchAll(/\bif\s*\(/g)].at(-1);
      if (!m) return null;
      const open = m.index + m[0].length - 1;
      let depth = 0;
      for (let i = open; i < before.length; i += 1) {
        if (before[i] === "(") depth += 1;
        else if (before[i] === ")" && (depth -= 1) === 0)
          return constValue(before.slice(open + 1, i));
      }
      return null;
    };
    // Does the brace at `openIdx` execute at load? Function, method
    // and class bodies do not; plain/if/loop/try/switch/do blocks
    // do unless their guard is proven false. An object literal's
    // direct initialisers execute (`{ x: process.exit(0) }`), while
    // a method body inside it does not — the method brace is the
    // inner one and classifies on its own header.
    // The header of a brace: text since the last statement
    // boundary outside parens/brackets, so a destructured
    // parameter (`function f({ a } = {}) {`) does not slice the
    // header at the parameter's own braces.
    const headerOf = (openIdx) => {
      let paren = 0, bracket = 0, start = 0;
      for (let i = openIdx - 1; i >= 0; i -= 1) {
        const ch = src[i];
        if (ch === ")") paren += 1;
        else if (ch === "(") paren -= 1;
        else if (ch === "]") bracket += 1;
        else if (ch === "[") bracket -= 1;
        else if (paren === 0 && bracket === 0 && ";{}".includes(ch)) {
          start = i + 1; break;
        }
      }
      return { header: src.slice(start, openIdx).trim(), start };
    };
    // Method/getter/setter/constructor name from a brace header,
    // "" for a computed name, null when the header is no method.
    // Parameter lists may nest parens (defaults calling helpers).
    const methodNameOf = (header) => {
      if (header.includes("=>") || /\bfunction\b/.test(header))
        return null;
      const t = header.trim();
      if (!t.endsWith(")")) return null;
      const open = matchingOpen(t, t.length - 1);
      if (open === -1) return null;
      const before = t.slice(0, open).trimEnd();
      if (before.endsWith("]")) return "";
      const m = before.match(/([A-Za-z_$][\w$]*)$/);
      if (!m || ["if", "for", "while", "switch", "catch", "with"]
        .includes(m[1])) return null;
      const prefix = before.slice(0, m.index).trimEnd();
      if (prefix && !/(?:^|\s)(?:get|set|static|async|\*)$/.test(prefix) &&
          !/[{;,#]$/.test(prefix)) return null;
      return m[1];
    };
    const braceExecutes = (openIdx) => {
      const { header } = headerOf(openIdx);
      if (header.endsWith("=>") || /\bfunction\b/.test(header) ||
          /\bclass\b/.test(header)) return false;
      const kw = header.match(/\b(if|else\s+if|for|while|switch|catch)\s*\(([\s\S]*)\)$/);
      if (kw) {
        if (kw[1] === "switch") return true;
        if (kw[1] === "catch") {
          // Exempt unless the try block plainly throws.
          const tryAt = src.lastIndexOf("try", openIdx);
          return tryAt !== -1 &&
            /\bthrow\b/.test(src.slice(tryAt, openIdx));
        }
        if (kw[1] === "for") {
          const parts = kw[2].split(";");
          if (parts.length === 3)
            return constValue(parts[1] || "true") !== false;
          return true; // for-of / for-in: unknown, fail closed
        }
        return constValue(kw[2]) !== false;
      }
      if (/\bcatch$/.test(header)) {
        const tryAt = src.lastIndexOf("try", openIdx);
        return tryAt !== -1 && /\bthrow\b/.test(src.slice(tryAt, openIdx));
      }
      if (/\belse$/.test(header))
        return elseIfValue(openIdx - header.length +
          header.lastIndexOf("else")) !== true;
      if (/\b(?:try|finally|do|with)$/.test(header) ||
          /\bstatic$/.test(header)) return true;
      // Method/getter/setter/constructor body: `name(...) {`.
      if (methodNameOf(header) !== null) return false;
      return true;
    };
    // Statement-level guard immediately before the exit, within its
    // enclosing brace: proven-not-executed only.
    const exitProvenSkipped = (idx, arrowExempt = true) => {
      // Prefix since the last statement boundary outside parens.
      let start = 0, paren = 0;
      for (let i = 0; i < idx; i += 1) {
        if (src[i] === "(") paren += 1;
        else if (src[i] === ")") paren -= 1;
        else if (paren === 0 && ";{}".includes(src[i])) start = i + 1;
      }
      const prefix = src.slice(start, idx);
      const trimmed = prefix.replace(/\s+$/, "");
      if (arrowExempt && trimmed.endsWith("=>")) return true; // arrow body
      if (/\belse$/.test(trimmed))
        return elseIfValue(start + trimmed.lastIndexOf("else")) === true;
      if (trimmed.endsWith(")")) {
        const open = matchingOpen(trimmed, trimmed.length - 1);
        if (open !== -1) {
          const kw = trimmed.slice(0, open)
            .match(/\b(if|else\s+if|for|while|switch|catch)\s*$/);
          if (kw) {
            const cond = trimmed.slice(open + 1, -1);
            if (kw[1] === "for") {
              const parts = cond.split(";");
              return parts.length === 3 &&
                constValue(parts[1] || "true") === false;
            }
            if (kw[1] === "switch" || kw[1] === "catch") return false;
            return constValue(cond) === false;
          }
        }
      }
      // Last top-level &&, || or ternary ? in the prefix.
      let depth = 0, opAt = -1, op = null;
      for (let i = 0; i < prefix.length; i += 1) {
        if ("([{".includes(prefix[i])) depth += 1;
        else if (")]}".includes(prefix[i])) depth -= 1;
        else if (depth === 0 && prefix.startsWith("&&", i)) { opAt = i; op = "&&"; }
        else if (depth === 0 && prefix.startsWith("||", i)) { opAt = i; op = "||"; }
        else if (depth === 0 && prefix[i] === "?" && prefix[i + 1] !== ".") {
          opAt = i; op = "?";
        }
      }
      if (opAt === -1) return false;
      const left = prefix.slice(0, opAt)
        .split(/=(?![=>])|\breturn\b/).at(-1);
      const v = constValue(left);
      if (op === "&&") return v === false;
      if (op === "||") return v === true;
      // Ternary: exit in the then arm needs a proven-false
      // condition; in the else arm (after the colon) proven-true.
      const inElseArm = prefix.slice(opAt + 1).includes(":");
      return inElseArm ? v === true : v === false;
    };
    // Registration arguments: an options object that skips/todos
    // the test (`{ skip: true }`, `{ todo: "later" }`, an unknown
    // condition, a spread or computed key that could hide either)
    // registers zero running tests, as does a registration with no
    // handler (`test("x")` is a todo). Only a skip/todo proven
    // false by constValue, and a real handler as the last
    // argument, count (gate 8272373043 F1).
    const matchingClose = (text, openIdx, open = "(", close = ")") => {
      let depth = 0;
      for (let i = openIdx; i < text.length; i += 1) {
        if (text[i] === open) depth += 1;
        else if (text[i] === close && (depth -= 1) === 0) return i;
      }
      return -1;
    };
    const splitTop = (text) => {
      const parts = []; let depth = 0, start = 0;
      for (let i = 0; i < text.length; i += 1) {
        if ("([{".includes(text[i])) depth += 1;
        else if (")]}".includes(text[i])) depth -= 1;
        else if (text[i] === "," && depth === 0) {
          parts.push(text.slice(start, i)); start = i + 1;
        }
      }
      parts.push(text.slice(start));
      return parts;
    };
    const optionsProvenRunning = (arg) => {
      const close = matchingClose(arg, 0, "{", "}");
      if (close !== arg.length - 1) return false;
      for (const prop of splitTop(arg.slice(1, -1))) {
        const p = prop.trim();
        if (!p) continue;
        // Only a simple data property (`name: value`, or shorthand
        // `name`) can be proven running. Accessors (`get skip()`),
        // methods (`skip() {}`), async/generator/set forms, spread,
        // computed/quoted/escaped keys, and `__proto__` (which can
        // supply an inherited skip) all fail closed: Node reads a
        // getter/method-backed skip as truthy and skips the test
        // (gate 8273319419 F1).
        const m = p.match(/^([A-Za-z_$][\w$]*)\s*(?::([\s\S]*))?$/);
        if (!m || m[1] === "__proto__") return false;
        if ((m[1] === "skip" || m[1] === "todo") &&
            (m[2] == null || constValue(m[2]) !== false)) return false;
      }
      return true;
    };
    // A handler proves meaningful execution only if its body can
    // fail: a non-print call or a `throw` on the body's
    // executable surface. Bare construction proves nothing:
    // `new Object()` cannot fail (gate 8301568654 F1), so `new`
    // alone never counts — assert on the value or expect a throw.
    // An empty callback, a print-only body, a
    // literal return/expression, or a declaration-only body runs
    // no assertion and exits 0 — registration syntax alone is not
    // proof (gate 8299102978 F1, owner ruling 5E). Calls inside a
    // nested function/arrow/method body do not count: that body
    // may never run (`() => { function h() { assert.ok(x); } }`).
    // A named handler counts only when it resolves to exactly one
    // in-file function/arrow definition whose body is meaningful;
    // an imported or member handler cannot be proven here and
    // fails closed — inline the handler or define it in the file.
    // A registration-like call (`t.test(...)`, `it(...)`) counts
    // only when its own handler is meaningful, so an empty subtest
    // is not proof either. A call to a name defined in this file
    // counts only when that definition's own body is meaningful
    // (an empty in-file helper is the empty callback one hop away,
    // gate 8301568654 F1); a member call on an in-file object
    // counts only via a provable method body, and a member call
    // on a complex receiver (`new X().check()`) is unprovable.
    // Pure global constructors/utilities never count. Gate
    // 8303343225 F1: no other external call is trusted either.
    // A parameter invocation, a destructured alias, and an
    // imported/re-exported helper are all bound names whose
    // implementation this guard cannot prove asserts, so they
    // fail closed unless resolved to a meaningful in-file body
    // (alias and callback-parameter resolution below). The only
    // trusted call surface is a genuine assertion API:
    // `node:assert`(/strict) imported or required under any
    // local name, `expect`/`assert` from vitest/chai/jest, or an
    // unbound `assert`/`expect` this file neither shadows nor
    // assigns on the global object.
    const blankSpan = (text, start, end) =>
      text.slice(0, start) +
      text.slice(start, end).replace(/[^\n]/g, " ") +
      text.slice(end);
    const executableSurface = (body) => {
      let surface = body;
      // Blank nested arrow bodies, outermost first. An arrow's
      // expression body ends at the first top-level delimiter.
      for (;;) {
        const m = surface.match(/=>/);
        if (!m) break;
        let i = m.index + 2;
        while (/\s/.test(surface[i] ?? "")) i += 1;
        if (surface[i] === "{") {
          const close = matchingClose(surface, i, "{", "}");
          if (close === -1) return "";
          surface = blankSpan(surface, m.index, close + 1);
          continue;
        }
        let depth = 0, end = surface.length;
        for (let j = i; j < surface.length; j += 1) {
          const ch = surface[j];
          if ("([{".includes(ch)) depth += 1;
          else if (")]}".includes(ch)) {
            if (depth === 0) { end = j; break; }
            depth -= 1;
          } else if (depth === 0 && (ch === "," || ch === ";")) {
            end = j; break;
          }
        }
        surface = blankSpan(surface, m.index, end);
      }
      // Blank nested `function` bodies and method/getter/setter
      // bodies (a brace whose header is a method signature, not a
      // control block, object literal, or plain block).
      for (;;) {
        let blanked = false;
        for (let i = 0; i < surface.length; i += 1) {
          if (surface[i] !== "{") continue;
          let start = 0, paren = 0, bracket = 0;
          for (let j = i - 1; j >= 0; j -= 1) {
            const ch = surface[j];
            if (ch === ")") paren += 1;
            else if (ch === "(") paren -= 1;
            else if (ch === "]") bracket += 1;
            else if (ch === "[") bracket -= 1;
            else if (paren === 0 && bracket === 0 && ";{}".includes(ch)) {
              start = j + 1; break;
            }
          }
          const rawHeader = surface.slice(start, i);
          const header = rawHeader.trim();
          const method = methodNameOf(header);
          const isFnBody = /\bfunction\b/.test(header) || method !== null;
          if (!isFnBody) continue;
          const close = matchingClose(surface, i, "{", "}");
          if (close === -1) return "";
          // Blank the signature too: a declaration name left behind
          // (`function h()`, `check()`) reads as a call.
          let sigStart = i;
          const fnAt = rawHeader.search(/\bfunction\b/);
          if (fnAt !== -1) sigStart = start + fnAt;
          else if (method) {
            const trimAt = rawHeader.length - rawHeader.trimStart().length;
            const paramsAt = matchingOpen(header, header.length - 1);
            const nameAt = header.lastIndexOf(method, paramsAt);
            if (nameAt !== -1) sigStart = start + trimAt + nameAt;
          }
          surface = blankSpan(surface, sigStart, close + 1);
          blanked = true;
          break;
        }
        if (!blanked) break;
      }
      return surface;
    };
    // Names this file defines (function/class/variable). A call to
    // one must prove itself through its definition; anything else
    // is external surface. Parameters are not definitions here.
    const definedInFile = (name) =>
      new RegExp(
        String.raw`\b(?:function|class)\s*\*?\s*${name}\b` +
        String.raw`|\b(?:const|let|var)\s+${name}\s*[=;,:)]`).test(src);
    // Method body of an in-file object literal:
    // `const o = { check() { ... } }` / `check: () => ...`.
    // Returns the handler text, or null when unprovable.
    const objectMethod = (base, leaf) => {
      // A rebound or member-mutated base no longer holds the
      // literal method below (gate 8305160981 sibling class);
      // mutation through an alias of the base is the same write
      // (gate 8306656557), judged over the alias closure.
      if (writtenName(base) || paramBound(base) ||
          [...aliasClosure(base)].some((n) => memberMutated(n)))
        return null;
      const m = src.match(new RegExp(
        String.raw`\b(?:const|let|var)\s+${base}\s*=\s*\{`));
      if (!m) return null;
      const open = m.index + m[0].length - 1;
      const close = matchingClose(src, open, "{", "}");
      if (close === -1) return null;
      const inner = src.slice(open + 1, close);
      for (const prop of splitTop(inner)) {
        const p = prop.trim();
        const shorthand = p.match(new RegExp(
          String.raw`^(?:async\s+)?\*?\s*${leaf}\s*\(`));
        if (shorthand) return `function ${p.slice(shorthand[0].length - 1)}`;
        const valued = p.match(new RegExp(
          String.raw`^${leaf}\s*:\s*([\s\S]+)$`));
        if (valued) return valued[1].trim();
      }
      return null;
    };
    // Binding provenance (gate 8303343225 F1). The only trusted
    // external surface is a genuine assertion API, recognised by
    // its import/require source on the raw source (strings are
    // stripped from `src`): `node:assert`(/strict) under any
    // local name, `expect`/`assert` from vitest/chai/jest, or an
    // unbound `assert`/`expect` this file does not shadow. Every
    // other bound name — imported from anywhere else, a
    // parameter, a destructured binding, an assignment — must
    // prove a meaningful in-file body or fail closed; an
    // arbitrary import/re-export is not proof it asserts.
    const ASSERT_SOURCES = new Set([
      "node:assert", "node:assert/strict", "assert", "assert/strict",
    ]);
    const EXPECT_SOURCES = new Set([
      "vitest", "@vitest/expect", "chai", "@jest/globals",
    ]);
    const ASSERT_METHODS = new Set([
      "ok", "equal", "notEqual", "strictEqual", "notStrictEqual",
      "deepEqual", "notDeepEqual", "deepStrictEqual",
      "notDeepStrictEqual", "throws", "doesNotThrow", "rejects",
      "doesNotReject", "ifError", "fail", "match", "doesNotMatch",
    ]);
    const trustedAssert = new Set(); // member-call bases
    const trustedBare = new Set(); // bare-call assertion names
    // `expect` names (gate 8309421527 P1): invoking expect only
    // builds an expectation; it asserts nothing until a matcher
    // runs on the returned chain, so these are never trustedBare.
    const expectNames = new Set();
    const importedNames = new Set();
    const noteImport = (imported, bound, source) => {
      if (!bound) return;
      importedNames.add(bound);
      if (ASSERT_SOURCES.has(source)) {
        if (imported === "default" || imported === "*") {
          trustedAssert.add(bound);
          trustedBare.add(bound);
        } else if (imported === "assert" || imported === "strict") {
          trustedAssert.add(bound);
          trustedBare.add(bound);
        } else trustedBare.add(bound); // named: ok(), strictEqual()
      } else if (EXPECT_SOURCES.has(source) && imported === "expect")
        expectNames.add(bound);
      else if ((source === "chai" || source === "vitest") &&
          imported === "assert")
        trustedAssert.add(bound);
    };
    for (const m of raw.matchAll(
      /import\s+(?:([\w$]+)\s*,\s*)?(?:\{([^}]*)\}|\*\s+as\s+([\w$]+)|([\w$]+))\s+from\s*["']([^"']+)["']/g)) {
      if (m[1]) noteImport("default", m[1], m[5]);
      if (m[2] != null)
        for (const e of m[2].split(",")) {
          const parts = e.trim().split(/\s+as\s+/);
          if (parts[0]) noteImport(parts[0], parts.at(-1), m[5]);
        }
      if (m[3]) noteImport("*", m[3], m[5]);
      if (m[4]) noteImport("default", m[4], m[5]);
    }
    // Trusted require bindings are blanked from the shadow scan
    // below: `const assert = require("node:assert/strict")` is
    // the trust itself, not a shadow of it. Spans are taken on
    // the raw source; `src` is the same length with strings
    // stripped, so the same offsets blank cleanly.
    const trustedRequireSpans = [];
    for (const m of raw.matchAll(
      /\b(?:const|let|var)\s+([\w$]+)\s*=\s*require\(\s*["']([^"']+)["']\s*\)(?:\s*\.\s*strict)?/g)) {
      noteImport("default", m[1], m[2]);
      if (ASSERT_SOURCES.has(m[2]) || EXPECT_SOURCES.has(m[2]))
        trustedRequireSpans.push([m.index, m.index + m[0].length]);
    }
    for (const m of raw.matchAll(
      /\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\(\s*["']([^"']+)["']\s*\)/g)) {
      for (const e of m[1].split(",")) {
        const parts = e.trim().split(/\s*:\s*/);
        if (parts[0])
          noteImport(parts[0], parts.at(-1).split("=")[0].trim(), m[2]);
      }
      if (ASSERT_SOURCES.has(m[2]) || EXPECT_SOURCES.has(m[2]))
        trustedRequireSpans.push([m.index, m.index + m[0].length]);
    }
    let shadowSrc = src;
    for (const [a, b] of trustedRequireSpans)
      shadowSrc = blankSpan(shadowSrc, a, b);
    // A name bound anywhere in this file other than by a trusted
    // import shadows the assertion surface: a parameter named
    // `assert`, a destructured fake, a reassignment, or a global
    // assignment (`globalThis.assert = { ok() {} }`, computed
    // form included) must not inherit the trust.
    const bindingPosition = (list, name) =>
      new RegExp(
        String.raw`(?:^|[,{[])` + String.raw`\s*(?:\.\.\.)?${name}\s*(?:[,}\]=]|$)` +
        String.raw`|:\s*${name}\s*(?:[,}\]=]|$)`).test(list);
    const paramBound = (name) => {
      if (new RegExp(String.raw`(?<![\w$.])${name}\s*=>`).test(shadowSrc))
        return true; // single-parameter arrow
      const lists = [];
      for (const m of shadowSrc.matchAll(
        /\bfunction\s*\*?\s*(?:[A-Za-z_$][\w$]*)?\s*\(([^)]*)\)/g))
        lists.push(m[1]);
      for (const m of shadowSrc.matchAll(/\(([^)]*)\)\s*=>/g))
        lists.push(m[1]);
      for (const m of shadowSrc.matchAll(/\bcatch\s*\(([^)]*)\)/g))
        lists.push(m[1]);
      for (const m of shadowSrc.matchAll(
        /(?:^|[{;,\n])\s*(?:async\s+|static\s+|get\s+|set\s+|\*\s*)?([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*\{/g))
        if (!["if", "for", "while", "switch", "catch", "with"]
            .includes(m[1]))
          lists.push(m[2]);
      return lists.some((list) => bindingPosition(list, name));
    };
    const destructuredBound = (name) => {
      for (const m of shadowSrc.matchAll(
        /\b(?:const|let|var)\s*[\[{]([^\]}]*)[\]}]\s*=/g))
        if (bindingPosition(m[1], name)) return true;
      for (const m of shadowSrc.matchAll(/\(\s*\{([^}]*)\}\s*=(?![=>])/g))
        if (bindingPosition(m[1], name)) return true;
      return false;
    };
    const ASSIGN_OP = String.raw`(?:\|\||&&|\?\?|\*\*|<<|>>>|>>|\+|-|\*|\/|%|&|\||\^)?=(?![=>])`;
    const escName = (name) => name.replace(/\$/g, "\\$");
    const shadowCache = new Map();
    // A write that installs/replaces `name` on the global object
    // (gate 8309421527 P1): every assignment operator, not only
    // `=` — `globalThis.assert ??= { ok() {} }` installs the fake
    // the unbound name then resolves to. Dotted, computed-quoted
    // (raw source: strings are stripped from `src`), member-chain
    // mutation, delete, the Object/Reflect mutator APIs, and the
    // same writes through an alias of the global object all fail
    // closed. aliasClosure is defined below; it is only called
    // after every definition here has initialised.
    // Split a call's argument list (raw source, strings intact)
    // at top-level commas. Returns null when the list cannot be
    // balanced — the caller fails closed.
    const callArgs = (openIdx) => {
      const args = []; let depth = 0, start = openIdx + 1, quote = null;
      for (let i = openIdx; i < raw.length; i += 1) {
        const c = raw[i];
        if (quote) {
          if (c === "\\") i += 1;
          else if (c === quote) quote = null;
          continue;
        }
        if (c === '"' || c === "'" || c === "`") quote = c;
        else if ("([{".includes(c)) depth += 1;
        else if (")]}".includes(c)) {
          depth -= 1;
          if (depth === 0) { args.push(raw.slice(start, i)); return args; }
          if (depth < 0) return null;
        } else if (c === "," && depth === 1) {
          args.push(raw.slice(start, i)); start = i + 1;
        }
      }
      return null;
    };
    const splitRawTop = (text) => {
      const parts = []; let depth = 0, start = 0, quote = null;
      for (let i = 0; i < text.length; i += 1) {
        const c = text[i];
        if (quote) {
          if (c === "\\") i += 1;
          else if (c === quote) quote = null;
          continue;
        }
        if (c === '"' || c === "'" || c === "`") quote = c;
        else if ("([{".includes(c)) depth += 1;
        else if (")]}".includes(c)) depth -= 1;
        else if (c === "," && depth === 0) {
          parts.push(text.slice(start, i)); start = i + 1;
        }
      }
      parts.push(text.slice(start));
      return parts;
    };
    const literalKey = (text) =>
      text.trim().match(/^["'`]([^"'`\\]*)["'`]$/)?.[1] ?? null;
    // Does an object-literal source install `name`, or carry a
    // key set that cannot be proven not to (gate 8309843112
    // P1)? Computed literal keys (`{ ["assert"]: ... }`),
    // method/accessor shorthand, and a key after nested values
    // all install the fake; spread, computed non-literal keys,
    // and `__proto__` (prototype supply) are unprovable and
    // fail closed.
    const objectInstalls = (arg, name) => {
      const t = arg.trim();
      if (!t.startsWith("{") || !t.endsWith("}")) return true;
      for (const entry of splitRawTop(t.slice(1, -1))) {
        let e = entry.trim();
        if (!e) continue;
        if (e.startsWith("...")) return true;
        if (e.startsWith("[")) {
          const close = e.indexOf("]");
          if (close === -1) return true;
          const key = literalKey(e.slice(1, close));
          if (key === null || key === name || key === "__proto__")
            return true;
          continue;
        }
        e = e.replace(/^(?:async\s*\*?\s*|\*\s*)/, "")
          .replace(/^(?:get|set)\s+(?=[A-Za-z_$"'`])/, "");
        const key = e.match(/^[A-Za-z_$][\w$]*/)?.[0] ??
          e.match(/^\d[\w.]*/)?.[0] ??
          literalKey(e.match(/^["'`][^"'`\\]*["'`]/)?.[0] ?? "");
        if (key === null || key === name || key === "__proto__")
          return true;
      }
      return false;
    };
    // Object/Reflect mutator installs on the global object:
    // assign/defineProperties judge every source argument (a
    // later source installs just as surely), a non-object
    // source is unprovable, and defineProperty/set/
    // deleteProperty with a non-literal key fail closed.
    // Receivers include aliases of Object/Reflect and the
    // computed-member form (`Object["assign"](...)`).
    const mutatorInstalls = (name, targets) => {
      const receivers = new Set([
        ...aliasClosure("Object"), ...aliasClosure("Reflect"),
      ]);
      for (const r of receivers)
        for (const m of raw.matchAll(new RegExp(
          String.raw`(?<![\w$.])${escName(r)}\s*(?:` +
          String.raw`\.\s*(assign|defineProperties|defineProperty|` +
          String.raw`set|deleteProperty)\b` +
          String.raw`|\[\s*["'\`](assign|defineProperties|` +
          String.raw`defineProperty|set|deleteProperty)["'\`]\s*\])` +
          String.raw`\s*(?:\?\.)?\s*\(`, "g"))) {
          const method = m[1] ?? m[2];
          const args = callArgs(m.index + m[0].length - 1);
          if (args === null) return true;
          if (!targets.has(args[0]?.trim())) continue;
          if (method === "assign" || method === "defineProperties") {
            for (const source of args.slice(1)) {
              const s = source.trim();
              if (s === "null" || s === "undefined") continue;
              if (objectInstalls(s, name)) return true;
            }
          } else {
            const key = literalKey(args[1] ?? "");
            if (key === null || key === name) return true;
          }
        }
      return false;
    };
    const globalWrite = (name) => {
      const n = escName(name);
      const targets = new Set([
        ...aliasClosure("globalThis"), ...aliasClosure("global"),
      ]);
      for (const t of targets) {
        const g = escName(t);
        if (new RegExp(
            String.raw`(?<![\w$.])${g}\s*(?:\?\.)?\s*` +
            String.raw`(?:\.\s*${n}\b|\[[^\]]*\])` +
            String.raw`(?:\s*(?:\.\s*[A-Za-z_$][\w$]*|\[[^\]]*\]))*` +
            String.raw`\s*(?:\+\+|--|${ASSIGN_OP})` +
            String.raw`|\bdelete\s+${g}\s*(?:\.|\[)`).test(shadowSrc))
          return true;
        if (new RegExp(
            String.raw`(?<![\w$.])${g}\s*\[\s*["'\`]${n}["'\`]\s*\]` +
            String.raw`(?:\s*(?:\.\s*[A-Za-z_$][\w$]*|\[[^\]]*\]))*` +
            String.raw`\s*(?:\+\+|--|${ASSIGN_OP})`).test(raw))
          return true;
      }
      return mutatorInstalls(name, targets);
    };
    const shadowedName = (name) => {
      if (!shadowCache.has(name))
        shadowCache.set(name,
          new RegExp(
            String.raw`\b(?:function|class)\s*\*?\s*${name}\b` +
            String.raw`|\b(?:const|let|var)\s+${name}\b` +
            String.raw`|(?<![\w$.])${name}\s*=(?![=>])`,
          ).test(shadowSrc) || globalWrite(name) ||
          destructuredBound(name) || paramBound(name));
      return shadowCache.get(name);
    };
    const boundInFile = (name) =>
      importedNames.has(name) || shadowedName(name);
    // A write to a name after its binding (gate 8305160981 P1):
    // `let { ok } = assert; ok = () => {}` and the member-alias
    // form keep the alias shape but not the assertion, so an
    // alias/definition counts only when nothing writes the name
    // again — plain, compound or logical assignment, update,
    // destructuring assignment, or a for-of/in rebinding. The
    // declaration initializer itself is not a write. Member
    // mutation (`assert.ok = () => {}`, `helpers.check = ...`)
    // is the same class one hop over and fails closed likewise.
    const writtenName = (name) => {
      for (const m of shadowSrc.matchAll(new RegExp(
        String.raw`(?<![\w$.])${name}\s*(?:\+\+|--|${ASSIGN_OP})`,
        "g")))
        if (!/\b(?:const|let|var)\s+$/.test(shadowSrc.slice(0, m.index)))
          return true;
      if (new RegExp(
        String.raw`(?<![\w$])(?:\+\+|--)\s*${name}\b`).test(shadowSrc))
        return true;
      if (new RegExp(
        String.raw`\(\s*[\[{][^\]}]*\b${name}\b[^\]}]*[\]}]\s*${ASSIGN_OP}` +
        String.raw`|(?:^|[;{}\n])\s*\[[^\]]*\b${name}\b[^\]]*\]\s*${ASSIGN_OP}`,
      ).test(shadowSrc))
        return true;
      for (const m of shadowSrc.matchAll(
        /\bfor\s*\(\s*(?:await\s+)?([^)]*?)\s+(?:of|in)\b/g))
        if (bindingPosition(m[1], name) ||
            new RegExp(String.raw`^\s*(?:const|let|var)?\s*${name}\s*$`)
              .test(m[1]))
          return true;
      return false;
    };
    const memberMutated = (name) => new RegExp(
      String.raw`(?<![\w$.])${escName(name)}\s*(?:\?\.)?\s*` +
      String.raw`(?:(?:\.\s*[A-Za-z_$][\w$]*|\[[^\]]*\])\s*)+` +
      String.raw`(?:\+\+|--|${ASSIGN_OP})` +
      String.raw`|\bdelete\s+${escName(name)}\s*(?:\.|\[)` +
      String.raw`|\bObject\s*\.\s*(?:assign|defineProperty|` +
      String.raw`defineProperties|setPrototypeOf)\s*\(\s*${escName(name)}\b` +
      String.raw`|\bReflect\s*\.\s*(?:set|defineProperty|` +
      String.raw`deleteProperty|setPrototypeOf)\s*\(\s*${escName(name)}\b`,
    ).test(shadowSrc);
    // Aliases of a base (gate 8306656557 P1): `const a = assert;
    // a.ok = () => {}` mutates the same object the trusted name
    // calls through, so mutation is judged over the whole alias
    // closure — declaration, assignment and destructured
    // `.strict` bindings, chained — not the literal name. A base
    // that escapes this narrow analysis (handed to a call, stored
    // in an object/array, returned, exported) can be mutated
    // where the guard cannot see it and fails closed likewise;
    // member reads/calls, bare calls, alias/destructure sources,
    // comparisons and pure Object/Reflect reads do not escape.
    const aliasClosure = (root) => {
      const names = new Set([root]);
      for (let grew = true; grew;) {
        grew = false;
        const add = (n) => {
          if (n && !names.has(n)) { names.add(n); grew = true; }
        };
        for (const from of [...names]) {
          const f = escName(from);
          for (const m of shadowSrc.matchAll(new RegExp(
            String.raw`\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*` +
            String.raw`${f}(?:\s*\.\s*strict)?\s*(?:;|,|\n|$)`, "g")))
            add(m[1]);
          for (const m of shadowSrc.matchAll(new RegExp(
            String.raw`(?<![\w$.])([A-Za-z_$][\w$]*)\s*=(?![=>])\s*` +
            String.raw`${f}(?:\s*\.\s*strict)?\s*(?:;|,|\)|\n|$)`, "g")))
            add(m[1]);
          for (const m of shadowSrc.matchAll(new RegExp(
            String.raw`\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*${f}\b`,
            "g")))
            for (const e of m[1].split(",")) {
              const parts = e.trim().split(/\s*:\s*/);
              if (parts[0].trim() === "strict")
                add(parts.at(-1).split("=")[0].trim());
            }
        }
      }
      return names;
    };
    const baseEscaped = (names) => {
      for (const name of names)
        for (const m of shadowSrc.matchAll(new RegExp(
          String.raw`(?<![\w$])${escName(name)}(?![\w$])`, "g"))) {
          const before = shadowSrc.slice(0, m.index);
          const after = shadowSrc.slice(m.index + name.length);
          if (/\.\s*$/.test(before)) continue; // property name
          if (/^\s*(?:\.|\?\.)/.test(after)) continue; // member read
          if (/^\s*\[/.test(after)) continue; // computed member read
          if (/^\s*\(/.test(after)) continue; // bare call
          if (/\b(?:const|let|var)\s+$/.test(before)) continue;
          if (/\bimport\s+$/.test(before)) continue;
          if (/=\s*$/.test(before) &&
              /^\s*(?:;|,|\)|\n|$)/.test(after)) continue; // alias RHS
          if (/\}\s*=\s*$/.test(before)) continue; // destructure src
          if (/[{,]\s*$/.test(before) && /^\s*:/.test(after))
            continue; // object/destructure key
          if (/:\s*$/.test(before) &&
              /\bstrict\s*:\s*$/.test(before)) continue; // strict alias
          if (/^\s*=(?![=>])/.test(after)) continue; // binding target
          if (/\btypeof\s+$/.test(before)) continue;
          if (/^\s*(?:===|!==|==|!=)/.test(after) ||
              /(?:===|!==|==|!=)\s*$/.test(before)) continue;
          if (new RegExp(
              String.raw`\b(?:Object|Reflect)\s*\.\s*(?:freeze|seal|` +
              String.raw`preventExtensions|isFrozen|isSealed|` +
              String.raw`isExtensible|keys|values|entries|` +
              String.raw`getOwnPropertyNames|getOwnPropertyDescriptor|` +
              String.raw`getPrototypeOf|get|has|ownKeys)\s*\(\s*$`)
              .test(before)) continue; // pure read/freeze
          return true;
        }
      return false;
    };
    const baseCompromised = (root) => {
      const names = aliasClosure(root);
      return [...names].some((n) => memberMutated(n)) ||
        baseEscaped(names);
    };
    // The trusted root a name stands for: itself when imported
    // genuine (or the unbound `assert`), or the root it aliases.
    // An alias counts only while unwritten and unshadowed by a
    // parameter; the root's whole closure must be uncompromised.
    const trustedRoot = (name) => {
      const roots = [...trustedAssert];
      if (!boundInFile("assert")) roots.push("assert");
      for (const root of roots) {
        if (root === name) {
          if (!shadowedName(name)) return root;
          continue;
        }
        if (aliasClosure(root).has(name) &&
            !writtenName(name) && !paramBound(name))
          return root;
      }
      return null;
    };
    const trustedMemberBase = (name) => {
      const root = trustedRoot(name);
      return root !== null && !baseCompromised(root);
    };
    const trustedBareCall = (name) => {
      if (((trustedBare.has(name) || trustedAssert.has(name)) &&
            !shadowedName(name)) ||
          (name === "assert" && !boundInFile(name)))
        return true;
      // A bare call through an unchanged alias of a genuine
      // assertion object (`const a = assert; a(true)`).
      const root = trustedRoot(name);
      return root !== null && root !== name && !baseCompromised(root);
    };
    // An expect name: imported genuine, the unbound global
    // `expect`, or an unchanged alias of either. It proves a
    // test only when a matcher actually runs on the chain
    // (gate 8309421527 P1): modifiers (`not`, `resolves`,
    // `rejects`, chai chain words) then a matcher invocation —
    // a `toXxx(...)` matcher (custom matchers included, except
    // the Object.prototype lookalikes `toString`/`toLocaleString`)
    // or a chai matcher call. Bare `expect(1)`, a matcher merely
    // referenced (`expect(1).toBe`), and `expect(1).toString()`
    // assert nothing.
    const isExpectName = (name) => {
      if (expectNames.has(name) && !shadowedName(name)) return true;
      if (name === "expect" && !boundInFile(name)) return true;
      const roots = [...expectNames];
      if (!boundInFile("expect")) roots.push("expect");
      return roots.some((root) => root !== name &&
        aliasClosure(root).has(name) &&
        !writtenName(name) && !paramBound(name));
    };
    const CHAI_MATCHERS = [
      "equal", "eql", "deepEqual", "include", "property",
      "lengthOf", "match", "string", "keys", "throw", "respondTo",
      "satisfy", "closeTo", "members", "oneOf", "change",
      "increase", "decrease", "extensible", "sealed", "frozen",
      "finite", "exist",
    ].join("|");
    const matcherRuns = (after) => new RegExp(
      String.raw`^\s*(?:\?\.)?\s*(?:\.\s*(?:not|resolves|rejects|` +
      String.raw`to|be|been|is|and|has|have|with|that|which|at|of|` +
      String.raw`same|but|does|still|also|deep|nested|own|ordered|` +
      String.raw`any|all)\b\s*)*\.\s*(?:` +
      String.raw`to(?!(?:String|LocaleString)\b)[A-Z][\w$]*|` +
      String.raw`(?:${CHAI_MATCHERS})\b)\s*(?:\?\.)?\s*\(`,
    ).test(after);
    // Does a function text invoke one of its own parameters?
    // `invoke(fn) { fn(); }` runs whatever callback it is handed,
    // so a meaningful callback argument proves the call; an
    // empty one (gate 8303343225 F1-A) proves nothing.
    const invokesOwnParam = (fnText) => {
      if (!fnText) return false;
      const t = fnText.trim();
      let params = null, body = null;
      const fn = t.match(
        /^(?:async\s+)?function\s*\*?\s*(?:[A-Za-z_$][\w$]*)?\s*\(([^)]*)\)\s*\{([\s\S]*)\}$/);
      const arrow = t.match(
        /^(?:async\s+)?(?:\(([^)]*)\)|([A-Za-z_$][\w$]*))\s*=>\s*([\s\S]+)$/);
      if (fn) { params = fn[1]; body = fn[2]; }
      else if (arrow) { params = arrow[1] ?? arrow[2]; body = arrow[3]; }
      else return false;
      const surface = executableSurface(body);
      for (const part of splitTop(params)) {
        const bound = part.trim().replace(/^\.\.\./, "")
          .match(/^([A-Za-z_$][\w$]*)/)?.[1];
        if (bound && new RegExp(
          String.raw`(?<![\w$.])${bound}\s*(?:\?\.)?\s*\(`).test(surface))
          return true;
      }
      return false;
    };
    const PURE_GLOBALS = new Set([
      "Object", "Array", "String", "Number", "Boolean", "BigInt",
      "Symbol", "Date", "RegExp", "Error", "TypeError", "RangeError",
      "Map", "Set", "WeakMap", "WeakSet", "Promise", "Math", "JSON",
      "Reflect", "parseInt", "parseFloat", "isNaN", "isFinite",
      "encodeURIComponent", "decodeURIComponent",
    ]);
    // The in-file function/arrow text bound to a name, or null
    // when there is not exactly one such definition. Shared by
    // the named-handler resolution and callback provenance.
    const definitionText = (name) => {
      const defs = [];
      for (const m of src.matchAll(new RegExp(
        String.raw`\bfunction\s*\*?\s*${name}\s*\(`, "g")))
        defs.push(m.index);
      for (const m of src.matchAll(new RegExp(
        String.raw`\b(?:const|let|var)\s+${name}\s*=\s*`, "g")))
        defs.push(m.index + m[0].length);
      if (defs.length !== 1) return null;
      const rest = src.slice(defs[0]);
      let end = -1;
      if (/^(?:async\s+)?function\b/.test(rest)) {
        const paren = rest.indexOf("(");
        const parenClose = paren === -1 ? -1 : matchingClose(rest, paren);
        if (parenClose === -1) return null;
        let i = parenClose + 1;
        while (/\s/.test(rest[i] ?? "")) i += 1;
        if (rest[i] !== "{") return null;
        const close = matchingClose(rest, i, "{", "}");
        if (close === -1) return null;
        end = close + 1;
      } else {
        let d = 0, arrow = -1;
        for (let i = 0; i < rest.length - 1; i += 1) {
          const ch = rest[i];
          if ("([{".includes(ch)) d += 1;
          else if (")]}".includes(ch)) d -= 1;
          else if (d === 0 && ch === ";") break;
          else if (d === 0 && rest.startsWith("=>", i)) {
            arrow = i; break;
          }
        }
        if (arrow === -1) return null;
        let i = arrow + 2;
        while (/\s/.test(rest[i] ?? "")) i += 1;
        if (rest[i] === "{") {
          const close = matchingClose(rest, i, "{", "}");
          if (close === -1) return null;
          end = close + 1;
        } else {
          let dd = 0;
          end = rest.length;
          for (let j = i; j < rest.length; j += 1) {
            const ch = rest[j];
            if ("([{".includes(ch)) dd += 1;
            else if (")]}".includes(ch)) {
              if (dd === 0) { end = j; break; }
              dd -= 1;
            } else if (dd === 0 && (ch === "," || ch === ";")) {
              end = j; break;
            }
          }
        }
      }
      return rest.slice(0, end);
    };
    const bodyMeaningful = (body, depth) => {
      const surface = executableSurface(body);
      if (/\bthrow\b/.test(surface)) return true;
      const callRe =
        /([A-Za-z_$][\w$]*(?:\s*(?:\.|\?\.)\s*[A-Za-z_$][\w$]*)*)\s*(?:\?\.)?\s*\(/g;
      for (const m of surface.matchAll(callRe)) {
        const callee = m[1].replace(/\s+/g, "").replace(/\?\./g, ".");
        const leaf = callee.split(".").at(-1);
        if (["if", "for", "while", "switch", "catch", "function",
          "return", "typeof", "void", "delete", "in", "of",
          "instanceof", "await", "yield", "new"].includes(callee))
          continue;
        // Print-only, self-skip/todo, and exit-only bodies prove
        // nothing; another meaningful call beside them still does.
        if (callee.startsWith("console.") ||
            callee === "process.exit" || callee === "process.abort" ||
            leaf === "skip" || leaf === "todo") continue;
        if (["test", "it", "describe", "suite"].includes(leaf)) {
          // Registration-like: counts only via its own handler.
          // The surface blanks nested arrow bodies but preserves
          // positions, so the handler text is read from the body
          // at the same offset.
          const open = m.index + m[0].length - 1;
          const close = matchingClose(body, open);
          if (close === -1) continue;
          const inner = splitTop(body.slice(open + 1, close));
          if (handlerMeaningful((inner.at(-1) ?? "").trim(), depth + 1))
            return true;
          continue;
        }
        // Member call on a complex receiver (`new X().check()`,
        // `make().check()`): the captured callee is only the leaf
        // and the receiver is unprovable here — fail closed.
        if (surface[m.index - 1] === ".") continue;
        const parts = callee.split(".");
        if (PURE_GLOBALS.has(parts[0])) continue;
        // A meaningful callback handed to a helper that invokes
        // its parameter proves the call; an empty callback does
        // not (gate 8303343225 F1-A).
        const callbackProves = (fnText) => {
          if (!invokesOwnParam(fnText)) return false;
          const open = m.index + m[0].length - 1;
          const close = matchingClose(body, open);
          if (close === -1) return false;
          return splitTop(body.slice(open + 1, close)).some(
            (arg) => handlerMeaningful(arg.trim(), depth + 1));
        };
        if (parts.length === 1) {
          // Expectation builder: counts only with a matcher run
          // on its chain (gate 8309421527 P1).
          if (isExpectName(callee)) {
            const open = m.index + m[0].length - 1;
            const close = matchingClose(surface, open);
            if (close !== -1 && matcherRuns(surface.slice(close + 1)))
              return true;
            continue;
          }
          // Genuine assertion API only (see provenance above).
          if (trustedBareCall(callee)) return true;
          // Bound name (in-file, parameter, destructured,
          // imported): counts only through a provable in-file
          // body or a meaningful callback it invokes.
          if (boundInFile(callee)) {
            if (handlerMeaningful(callee, depth + 1)) return true;
            if (callbackProves(definitionText(callee))) return true;
            continue;
          }
          continue; // unbound non-assertion: not proof
        }
        // Member call on a genuine assertion base.
        if (trustedMemberBase(parts[0]) &&
            (parts.length === 2 ||
             (parts.length === 3 && parts[1] === "strict")))
          return true;
        // Any other base must prove its method in-file; an
        // imported assertion-shaped object (gate 8303343225
        // F1-C) and a parameter/destructured base fail closed.
        if (boundInFile(parts[0])) {
          const method = parts.length === 2
            ? objectMethod(parts[0], leaf) : null;
          if (method && handlerMeaningful(method, depth + 1))
            return true;
          if (method && callbackProves(method)) return true;
          continue;
        }
        continue; // unbound non-assertion base: not proof
      }
      return false;
    };
    const handlerMeaningful = (handler, depth = 0) => {
      if (depth > 4 || !handler) return false;
      let h = handler.trim();
      // Strip one wrapping paren pair at a time.
      while (h.startsWith("(") && matchingClose(h, 0) === h.length - 1)
        h = h.slice(1, -1).trim();
      // Named handler: resolve to a single in-file definition,
      // or through a local alias to one (gate 8303343225 F1-B):
      // `const c = check`, `const c = helpers.check`, and
      // `const { check: c } = helpers` count only when the
      // aliased body proves itself; an alias of a genuine
      // assertion method (`const { ok } = assert`) counts as
      // that assertion. Anything else (an import, a parameter,
      // a call result) is not provable here.
      if (/^[A-Za-z_$][\w$]*$/.test(h)) {
        // Written after binding, the name may no longer hold the
        // definition/alias resolved below (gate 8305160981 P1);
        // a parameter of the same name shadows it likewise.
        if (writtenName(h) || paramBound(h)) return false;
        const def = definitionText(h);
        if (def) return handlerMeaningful(def, depth + 1);
        const memberAlias = src.match(new RegExp(
          String.raw`\b(?:const|let|var)\s+${h}\s*=\s*` +
          String.raw`([A-Za-z_$][\w$]*)\s*(?:\.|\?\.)\s*([A-Za-z_$][\w$]*)\s*(?:;|,|\n|$)`));
        if (memberAlias) {
          const [, base, leaf] = memberAlias;
          if (trustedMemberBase(base) && ASSERT_METHODS.has(leaf))
            return true;
          const method = objectMethod(base, leaf);
          return method !== null &&
            handlerMeaningful(method, depth + 1);
        }
        const bareAlias = src.match(new RegExp(
          String.raw`\b(?:const|let|var)\s+${h}\s*=\s*` +
          String.raw`([A-Za-z_$][\w$]*)\s*(?:;|,|\n|$)`));
        if (bareAlias && bareAlias[1] !== h)
          return handlerMeaningful(bareAlias[1], depth + 1);
        for (const m of src.matchAll(
          /\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*([A-Za-z_$][\w$]*)/g)) {
          for (const e of m[1].split(",")) {
            const parts = e.trim().split(/\s*:\s*/);
            const bound = parts.at(-1).split("=")[0].trim();
            if (bound !== h) continue;
            const leaf = parts[0].trim();
            if (trustedMemberBase(m[2]) && ASSERT_METHODS.has(leaf))
              return true;
            const method = objectMethod(m[2], leaf);
            return method !== null &&
              handlerMeaningful(method, depth + 1);
          }
        }
        return false;
      }
      if (/^[A-Za-z_$][\w$]*(?:\s*(?:\.|\?\.)\s*[A-Za-z_$][\w$]*)+$/.test(h))
        return false; // member handler: not provable here
      // Arrow handler: body after the top-level `=>`.
      {
        let d = 0;
        for (let i = 0; i < h.length - 1; i += 1) {
          const ch = h[i];
          if ("([{".includes(ch)) d += 1;
          else if (")]}".includes(ch)) d -= 1;
          else if (d === 0 && h.startsWith("=>", i)) {
            const body = h.slice(i + 2).trim();
            if (body.startsWith("{") &&
                matchingClose(body, 0, "{", "}") === body.length - 1)
              return bodyMeaningful(body.slice(1, -1), depth);
            return bodyMeaningful(body, depth);
          }
        }
      }
      // Function handler: body after the parameter list.
      if (/^(?:async\s+)?function\b/.test(h)) {
        const paren = h.indexOf("(");
        if (paren === -1) return false;
        const parenClose = matchingClose(h, paren);
        if (parenClose === -1) return false;
        const body = h.slice(parenClose + 1).trim();
        if (!body.startsWith("{") ||
            matchingClose(body, 0, "{", "}") !== body.length - 1)
          return false;
        return bodyMeaningful(body.slice(1, -1), depth);
      }
      return false;
    };
    const registrationMeaningful = (openIdx, name = "test") => {
      const close = matchingClose(src, openIdx);
      if (close === -1) return false;
      const args = splitTop(src.slice(openIdx + 1, close));
      const handler = (args.at(-1) ?? "").trim();
      // A describe/suite handler is judged by its direct inner
      // test/it below, not by its own body: the inner handler
      // carries the assertion requirement.
      if (name !== "describe" && name !== "suite" &&
          !handlerMeaningful(handler)) return false;
      for (const [i, arg] of args.slice(0, -1).entries()) {
        const t = arg.trim();
        if (!t) continue; // string name, stripped
        if (t.startsWith("{")) { if (!optionsProvenRunning(t)) return false; }
        else if (/^[A-Za-z_$][\w$]*$/.test(t)) {
          // A name variable is fine first; an options variable in
          // any later position cannot be proven running.
          if (i > 0) return false;
        } else return false;
      }
      return true;
    };
    // Registration call spans, for telling a test body (trusted,
    // runs after registration) from a describe callback (runs at
    // load, so an exit inside it kills later registrations).
    const regSpans = [...src.matchAll(REGISTRATION)]
      .filter((m) => !shadowed.has(m[1]))
      .map((m) => ({
        name: m[1], start: m.index,
        open: m.index + m[0].length - 1,
        close: matchingClose(src, m.index + m[0].length - 1),
      }));
    const insideReg = (idx, names) => regSpans.some((r) =>
      names.includes(r.name) && idx > r.start && idx < r.close);
    const braceStackAt = (idx) => {
      const stack = [];
      for (let i = 0; i < idx; i += 1) {
        if (src[i] === "{") stack.push(i);
        else if (src[i] === "}") stack.pop();
      }
      return stack;
    };
    const guardBraceProvenSkipped = (idx) =>
      braceStackAt(idx).some((open) => {
        if (braceExecutes(open)) return false;
        const { header } = headerOf(open);
        return /\b(?:if|else|for|while|catch)\b/.test(header) &&
          !/=>|\bfunction\b|\bclass\b/.test(header);
      });
    // A reference that cannot invoke anything at load: inside a
    // test/it body or handler position, behind a proven-false
    // guard, or inside a bound function that is itself never
    // referenced. Anything else is treated as an invocation site.
    const referenceDeferred = (pos, depth = 0) => {
      if (insideReg(pos, ["test", "it"])) return true;
      if (guardBraceProvenSkipped(pos)) return true;
      if (!insideReg(pos, ["describe", "suite"]) &&
          exitProvenSkipped(pos, false)) return true;
      if (depth > 1) return false;
      for (const open of braceStackAt(pos)) {
        if (braceExecutes(open)) continue;
        const { header, start } = headerOf(open);
        const bound = header.match(
          /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/) ??
          header.match(/\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)/);
        if (bound && referencesOf(bound[1], start,
          matchingClose(src, open, "{", "}"), false, depth + 1).length === 0)
          return true;
      }
      return false;
    };
    const referencesOf = (name, spanStart, spanEnd, property, depth = 0) => {
      const positions = [];
      const re = property
        ? new RegExp(String.raw`(?:\.|\?\.)\s*${name}\b|(?<![\w$.])${name}\s*(?=[,)])`, "g")
        : new RegExp(String.raw`(?<![\w$.])${name}\b`, "g");
      for (const m of src.matchAll(re)) {
        if (m.index >= spanStart && m.index <= spanEnd) continue;
        // Object keys and export lists do not invoke.
        if (/^\s*:/.test(src.slice(m.index + name.length))) continue;
        const stmtStart = Math.max(src.lastIndexOf(";", m.index),
          src.lastIndexOf("{", m.index), src.lastIndexOf("}", m.index));
        if (/\bexport\s*\{[^}]*$/.test(src.slice(stmtStart, m.index)))
          continue;
        if (!referenceDeferred(m.index, depth)) positions.push(m.index);
      }
      return positions;
    };
    // The function contexts enclosing an exit, outermost first.
    // A context is proven uninvoked only when its bound name (or
    // method/property name) is never referenced outside it; an
    // anonymous function handed to a non-registration call, an
    // IIFE, and a describe callback all execute at load
    // (gate 8272373043 F2).
    const contextVerdict = (ctx) => {
      const { header, start, end } = ctx;
      if (insideReg(start, ["test", "it"]) &&
          /\b(?:test|it)\b/.test(header)) return { uninvoked: true };
      const assign = header.match(
        /([A-Za-z_$][\w$]*(?:\s*(?:\.|\?\.)\s*[A-Za-z_$][\w$]*)?)\s*=(?![=>])[^=]*$/);
      const decl = header.match(
        /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/);
      const fnName = header.match(/\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)/);
      const propValue = header.match(
        /(?:^|[{,]\s*)([A-Za-z_$][\w$]*)\s*:\s*(?:async\s*)?(?:function\b|\(|[A-Za-z_$][\w$]*\s*=>)/);
      const method = methodNameOf(header);
      let name = null, property = false;
      if (decl) name = decl[1];
      else if (assign && !/\b(?:if|for|while|switch|catch)\b/.test(header)) {
        name = assign[1].split(".").at(-1).trim();
        property = assign[1].includes(".") || ctx.inClass;
      } else if (fnName && !header.includes("=")) name = fnName[1];
      else if (propValue) { name = propValue[1]; property = true; }
      else if (method) { name = method; property = true; }
      if (name === "constructor" && ctx.className) {
        const news = [...src.matchAll(
          new RegExp(String.raw`\bnew\s+${ctx.className}\b`, "g"))]
          .map((m) => m.index)
          .filter((pos) => !referenceDeferred(pos));
        const refs = referencesOf(name, start, end, true);
        const all = [...news, ...refs].sort((a, b) => a - b);
        return all.length ? { poisonAt: all[0] } : { uninvoked: true };
      }
      if (name) {
        const refs = referencesOf(name, start, end, property);
        return refs.length ? { poisonAt: refs[0] } : { uninvoked: true };
      }
      return { poisonAt: start };
    };
    const functionContexts = (idx) => {
      const contexts = [];
      const stack = braceStackAt(idx);
      let className = null;
      for (const open of stack) {
        const { header, start } = headerOf(open);
        if (/\bclass\b/.test(header) && !header.includes("=>")) {
          className = header.match(/\bclass\s+([A-Za-z_$][\w$]*)/)?.[1] ?? null;
          contexts.push({ header, start, end: matchingClose(src, open, "{", "}"),
            classBody: true, className });
          continue;
        }
        if (braceExecutes(open)) continue;
        if (header.endsWith("=>") || /\bfunction\b/.test(header) ||
            methodNameOf(header) !== null)
          contexts.push({ header, start,
            end: matchingClose(src, open, "{", "}"),
            inClass: className !== null &&
              stack.some((o) => o < open && /\bclass\b/.test(headerOf(o).header)),
            className });
      }
      // Expression-bodied arrow: `() => process.exit(0)`, bound or
      // immediately invoked — the exit sits right after `=>`.
      const prefixStart = Math.max(src.lastIndexOf(";", idx),
        src.lastIndexOf("{", idx), src.lastIndexOf("}", idx)) + 1;
      const prefix = src.slice(prefixStart, idx).replace(/\s+$/, "");
      if (prefix.endsWith("=>"))
        contexts.push({ header: prefix, start: prefixStart, end: idx,
          className });
      return contexts;
    };
    let exitAt = Infinity;
    for (const m of src.matchAll(
      /(?<![\w$.])(?:return\b|process\s*(?:(?:\?\.|\.)\s*(?:exit|abort)|\s*(?:\?\.)?\s*\[[^\]]*\])(?:\s*(?:\?\.|\.)\s*(?:call|apply))?\s*(?:\?\.)?\s*\()/g)) {
      if (insideReg(m.index, ["test", "it"])) continue;
      const contexts = functionContexts(m.index);
      const fnContexts = contexts.filter((c) => !c.classBody);
      if (m[0].startsWith("return")) {
        // `return` only skips registrations at top level (CJS) or
        // directly in a describe callback; in any other function
        // body it returns from that function alone.
        if (fnContexts.length === 0) {
          if (!guardBraceProvenSkipped(m.index) &&
              !exitProvenSkipped(m.index))
            exitAt = Math.min(exitAt, m.index);
        } else if (insideReg(m.index, ["describe", "suite"]) &&
            fnContexts.length === 1 &&
            /\b(?:describe|suite)\b/.test(fnContexts[0].header))
          exitAt = Math.min(exitAt, m.index);
        continue;
      }
      if (fnContexts.length === 0) {
        const classCtx = contexts.find((c) => c.classBody);
        if (classCtx) {
          // Directly in a class body: a static field, static
          // block or computed name executes at definition; an
          // instance field only on construction.
          const segStart = Math.max(src.lastIndexOf(";", m.index),
            src.lastIndexOf("{", m.index), src.lastIndexOf("}", m.index));
          const seg = src.slice(segStart, m.index);
          if (/\bstatic\b/.test(seg) || seg.includes("["))
            exitAt = Math.min(exitAt, m.index);
          else if (classCtx.className) {
            const news = [...src.matchAll(new RegExp(
              String.raw`\bnew\s+${classCtx.className}\b`, "g"))]
              .map((x) => x.index)
              .filter((pos) => !referenceDeferred(pos));
            if (news.length) exitAt = Math.min(exitAt, news[0]);
          } else exitAt = Math.min(exitAt, m.index);
          continue;
        }
        if (!guardBraceProvenSkipped(m.index) &&
            !exitProvenSkipped(m.index))
          exitAt = Math.min(exitAt, m.index);
        continue;
      }
      let exempt = false, poisonAt = m.index;
      for (const ctx of fnContexts) {
        const verdict = contextVerdict(ctx);
        if (verdict.uninvoked) { exempt = true; break; }
        poisonAt = verdict.poisonAt ?? poisonAt;
      }
      if (!exempt) exitAt = Math.min(exitAt, poisonAt);
    }
    for (const m of src.matchAll(REGISTRATION)) {
      if (shadowed.has(m[1]) || m.index > exitAt) continue;
      if (/\bfunction\s*$/.test(src.slice(0, m.index))) continue;
      const d = depthsAt(src, m.index);
      if (d.brace !== 0 || d.paren !== 0 || d.bracket !== 0) continue;
      if (GUARD.test(segmentBefore(m.index))) continue;
      const openIdx = m.index + m[0].length - 1;
      if (!registrationMeaningful(openIdx, m[1])) continue;
      if (m[1] === "test" || m[1] === "it") return false;
      // describe/suite: needs a direct inner test/it in its callback.
      const end = matchingClose(src, openIdx);
      if (end === -1) continue;
      const body = src.slice(m.index, end);
      for (const inner of body.matchAll(REGISTRATION)) {
        if (inner[1] !== "test" && inner[1] !== "it") continue;
        if (shadowed.has(inner[1])) continue;
        if (m.index + inner.index > exitAt) continue;
        if (depthsAt(body, inner.index).brace !== 1) continue;
        const segStart = Math.max(
          body.lastIndexOf(";", inner.index), body.lastIndexOf("{", inner.index));
        if (GUARD.test(body.slice(segStart + 1, inner.index))) continue;
        if (!registrationMeaningful(m.index + inner.index +
            inner[0].length - 1)) continue;
        return false;
      }
    }
    // Both arms of a top-level if/else registering a test also
    // prove registration: whichever way the condition goes, one
    // arm runs (the auth-characterisation http suite registers a
    // not-run marker without a target, its cases with one). One
    // arm alone, or an arm whose registration is nested/guarded/
    // skipped, proves nothing.
    const branchRegisters = (start, end) => {
      const body = src.slice(start, end);
      for (const inner of body.matchAll(REGISTRATION)) {
        if (inner[1] !== "test" && inner[1] !== "it") continue;
        if (shadowed.has(inner[1])) continue;
        if (start + inner.index > exitAt) continue;
        if (depthsAt(body, inner.index).brace !== 1) continue;
        const segStart = Math.max(body.lastIndexOf(";", inner.index),
          body.lastIndexOf("{", inner.index));
        if (GUARD.test(body.slice(segStart + 1, inner.index))) continue;
        if (!registrationMeaningful(start + inner.index +
            inner[0].length - 1)) continue;
        return true;
      }
      return false;
    };
    for (const m of src.matchAll(/\bif\s*\(/g)) {
      const d = depthsAt(src, m.index);
      if (d.brace !== 0 || d.paren !== 0 || d.bracket !== 0) continue;
      if (GUARD.test(segmentBefore(m.index))) continue;
      const condClose = matchingClose(src, m.index + m[0].length - 1);
      if (condClose === -1) continue;
      let i = condClose + 1;
      while (/\s/.test(src[i] ?? "")) i += 1;
      if (src[i] !== "{") continue;
      const thenEnd = matchingClose(src, i, "{", "}");
      if (thenEnd === -1) continue;
      let j = thenEnd + 1;
      while (/\s/.test(src[j] ?? "")) j += 1;
      if (!src.startsWith("else", j) || /[\w$]/.test(src[j + 4] ?? ""))
        continue;
      j += 4;
      while (/\s/.test(src[j] ?? "")) j += 1;
      if (src[j] !== "{") continue;
      const elseEnd = matchingClose(src, j, "{", "}");
      if (elseEnd === -1) continue;
      if (branchRegisters(i, thenEnd) && branchRegisters(j, elseEnd))
        return false;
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
// Parse `node [flags] --test [flags] [targets]` in order, consuming
// flag values on both sides of `--test`: `node --require
// ./setup.cjs --test x.test.mjs` still analyses x.test.mjs, where a
// regex that only allowed bare flag tokens before `--test` read the
// preload path as a different command and passed a zero-test target
// (gate 8270354573 F3). Before `--test` a bare token can only be a
// flag value (anything else is the entry file, not the test
// runner), so an unrecognised flag consumes one value token and
// unrecognised layouts fail closed instead of reading as proof.
const shellTokens = (text) => {
  const tokens = [];
  let current = "", quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === "\\" && quote === '"' && i + 1 < text.length)
        current += text[++i];
      else current += ch;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "\\" && i + 1 < text.length) current += text[++i];
    else if (/\s/.test(ch)) {
      if (current) tokens.push(current);
      current = "";
    } else current += ch;
  }
  if (current) tokens.push(current);
  return tokens;
};
const nodeTestProvesNothing = (text, pkgDir) => {
  const m = NODE_HEAD.exec(text.replace(/(?:\s+\d*>>?\s*\S+)+$/, ""));
  if (!m) return false;
  const tokens = shellTokens(m[1]);
  const targets = [];
  let testing = false;
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (!testing) {
      if (t === "--test" || t === "--test=true") { testing = true; continue; }
      if (!t.startsWith("-")) return false; // entry file, not --test
      if (t.includes("=")) continue;
      // Value-taking (known or unrecognised) flag: consume its
      // value, which is the next bare token. A following flag
      // token means this flag took no value.
      if (VALUE_FLAGS.has(t) || !t.startsWith("--test"))
        { if (tokens[i + 1] && !tokens[i + 1].startsWith("-")) i += 1; }
      continue;
    }
    if (t === "--") { targets.push(...tokens.slice(i + 1)); break; }
    if (t.startsWith("-")) {
      if (!t.includes("=") && VALUE_FLAGS.has(t)) i += 1;
    } else targets.push(t);
  }
  if (!testing) return false;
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
// A file-backed runner proves nothing by name alone (gate
// 8274704847 F2): `node scripts/no-op.mjs` whose file only exits 0
// is a false-green, so the entry file is inspected. A JS/TS entry
// proves work only with a meaningful registration (the same proof
// as a `node --test` target), a spawned recognised runner whose
// exit status propagates (`scripts/test-postgres.mjs` shape), or a
// relative import that proves either. A shell entry must contain a
// non-no-op command; another interpreter's entry must name a
// recognised test framework. A missing entry fails closed, like a
// missing `node --test` target; register real work in a recognised
// runner instead of an opaque file.
const JS_ENTRY = /\.[cm]?[jt]sx?$/;
// Only a synchronous spawn proves work, and only when that call's
// own status is propagated (gate 8276394822 F1): an unawaited async
// `spawn("vitest", ...)` beside `process.exitCode = 0` exits 0
// whatever the child does. The tied shapes are an assignment whose
// variable's `.status` reaches `process.exit`/`process.exitCode`,
// or a direct `process.exit(spawnSync(...).status)`.
const SYNC_SPAWN =
  "(?:spawnSync|execFileSync|execSync)\\s*\\([\\s\\S]{0,300}?(?:--test\\b|vitest|jest|mocha|pytest|ava|tap|playwright|cypress)";
const spawnProvesWork = (raw) => {
  if (new RegExp(
    `process\\.exit\\s*\\(\\s*${SYNC_SPAWN}[\\s\\S]{0,200}?\\.status\\b`,
  ).test(raw)) return true;
  for (const m of raw.matchAll(new RegExp(
    `(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*${SYNC_SPAWN}`, "g"))) {
    const name = m[1].replace(/[$]/g, "\\$&");
    if (new RegExp(
      `(?:process\\.exit\\s*\\(|process\\.exitCode\\s*=\\s*)[^;\\n]*\\b${name}\\.status\\b`,
    ).test(raw)) return true;
  }
  return false;
};
const jsEntryProvesNothing = (p, seen = new Set(), depth = 0) => {
  if (seen.has(p) || depth > 3) return true;
  seen.add(p);
  let raw;
  try { raw = readFileSync(p, "utf8"); } catch { return true; }
  if (!fileProvesNothing(p)) return false;
  if (spawnProvesWork(raw)) return false;
  for (const m of raw.matchAll(
    /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'](\.[^"']+)["']/g)) {
    const base = join(dirname(p), m[1]);
    const candidates = [base, `${base}.mjs`, `${base}.js`, `${base}.cjs`,
      `${base}.ts`, join(base, "index.mjs"), join(base, "index.js")];
    const target = candidates.find((c) => existsSync(c) &&
      statSync(c).isFile());
    if (target && !jsEntryProvesNothing(target, seen, depth + 1))
      return false;
  }
  return true;
};
const shellSeen = new Set();
const shellEntryProvesNothing = (p) => {
  if (shellSeen.has(p)) return true; // self-invoking entry proves nothing
  let raw;
  try { raw = readFileSync(p, "utf8"); } catch { return true; }
  const body = raw.replace(/^#!.*$/m, "");
  const parts = splitSegments(body)
    .map((part) => ({ ...part, text: normalizeSegment(part.text) }));
  if (parts.length === 0 ||
      parts.every((part) => isNoopSegment(part.text, dirname(p))))
    return true;
  // The file's own operators mask exactly like a package script's
  // (gate 8276394822 F2): `vitest run || true` or a trailing
  // `; echo done` inside the file replaces the runner's status, so
  // the same masking analysis runs over the contents. maskingShape
  // is defined below; it is only called once the module has loaded.
  shellSeen.add(p);
  try { return maskingShape(body, parts, dirname(p)) != null; }
  finally { shellSeen.delete(p); }
};
// Another interpreter's entry must invoke a framework runner, not
// merely import, mention, or call any framework API (gates
// 8276394822 F3, 8279236263 F1): `import pytest`, a comment naming
// pytest, and `pytest.approx(1)` all exit 0 having run no tests.
// Comments and string literals are stripped, then an explicit
// documented runner entry point is required. The list is closed:
// adding an entry point is a reviewed decision, and a framework
// whose runner call is not listed fails closed rather than any
// method on its name proving work.
// A runner call proves work only with a proven binding to the
// imported framework (gate 8282437559 F1): spelling alone accepted
// a locally defined fake `class pytest` whose no-op main() exits 0
// running no tests. Each recognised runner therefore names the
// one binding form that proves it (a Python `import <name>`, a
// Ruby `require` of the framework, a PHP autoloader require, a
// gtest include) and any local declaration, rebinding, aliasing
// or monkeypatch of the runner name anywhere in the file poisons
// it. Anything else — no binding, a shadow, an unresolved name —
// fails closed. The list is closed as before.
const pythonShadow = (name) => new RegExp(
  `\\b(?:class|def)\\s+${name}\\b` +
  `|(?<![\\w.])${name}\\s*(?::[^=\\n;]+)?=(?![=])` +
  `|(?<![\\w.])${name}\\s*(?:\\+=|-=|\\*=|/=|//=|%=|\\*\\*=|&=|\\|=|\\^=|<<=|>>=|:=)` +
  `|^[^\\n;]*\\b${name}\\b[^\\n;=]*=(?![=])` +
  `|\\bfor\\s+${name}\\b|\\bas\\s+${name}\\b|\\bdel\\s+${name}\\b` +
  `|\\bfrom\\s+[\\w.]+\\s+import\\b[^\\n;]*\\b${name}\\b` +
  `|(?<![\\w.])${name}\\s*\\.\\s*\\w+\\s*(?:=(?![=])|\\+=|-=|\\*=)` +
  `|\\bsetattr\\s*\\(\\s*${name}\\b` +
  `|\\b(?:exec|eval|globals|locals|vars)\\s*\\(|\\bsys\\s*\\.\\s*modules\\b`,
  "m",
);
const rubyShadow = (name) => new RegExp(
  `\\b(?:module|class)\\s+${name}\\b` +
  `|(?<![\\w:])${name}\\s*(?:::|\\.)?[\\w:.]*\\s*=(?![=~>])` +
  // Dynamic definition poisons the runner (gate 8283591890 F1):
  // an eval-built fake `module RSpec` is invisible to the shadow
  // patterns above once its string is stripped.
  `|\\b(?:eval|instance_eval|class_eval|module_eval|const_set|` +
  `remove_const|alias_method|define_method|send|__send__|` +
  `public_send)\\b` +
  `|(?:^|\\n)=begin\\b|\\b__END__\\b|<<[-~]['"]?[A-Za-z_]` +
  // Multiline literal forms the quote lexer cannot make opaque
  // poison the runner (gate 8284127546 F1): percent literals,
  // backtick strings, and slash regex literals spanning lines can
  // each carry an inert interior `require` line that reads as a
  // binding statement. Fail closed rather than lex Ruby fully.
  // Every non-alphanumeric character is a legal percent-literal
  // delimiter (gate 8285967139 F1: %@ bypassed the enumerated
  // set), so any untyped %<delim> poisons; a space delimiter is
  // only a literal where a value is expected, never after an
  // operand (modulo), so that form is anchored to value position.
  `|%[qQwWiIrsx][^A-Za-z0-9]|%[^A-Za-z0-9\\s]` + "|`" +
  String.raw`|(?:^|[=(:,!&|?+\-*/<>~;]|\breturn)\s*%\s` +
  String.raw`|(?:^|[(=,\[!&|?:;]|\b(?:return|if|while|unless|case|when|and|or|not))\s*\/(?:\\.|[^\/\\])*?\n(?:\\.|[^\/\\])*?\/`,
  "m",
);
// A binding counts only as a real statement (gate 8283591890 F1):
// the previous raw-source match trusted comment and string text,
// so `# require 'rspec/core'` plus an eval-built fake runner
// passed. Comments are stripped with string literals preserved
// (the import target lives in a string), statements are split
// string-aware, and the binding pattern is anchored at the
// statement start — text inside a comment, a string, or an eval
// argument can never bind a framework name. Quoted strings are
// scanned across newlines (gate 8284127546 F1): Ruby/PHP strings
// span lines, and stopping at the newline split an inert interior
// `require` line out as a standalone binding statement.
const stripCommentsKeepStrings = (raw, hashComments) => {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '"' || ch === "'") {
      out += ch;
      i += 1;
      while (i < raw.length && raw[i] !== ch) {
        if (raw[i] === "\\") { out += raw.slice(i, i + 2); i += 2; continue; }
        out += raw[i];
        i += 1;
      }
      if (i < raw.length && raw[i] === ch) out += ch;
      else i -= 1;
    } else if (raw.startsWith("/*", i)) {
      const end = raw.indexOf("*/", i + 2);
      const stop = end === -1 ? raw.length : end + 2;
      out += raw.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop - 1;
    } else if (raw.startsWith("//", i) || (hashComments && ch === "#")) {
      while (i < raw.length && raw[i] !== "\n") { out += " "; i += 1; }
      i -= 1;
    } else out += ch;
  }
  return out;
};
const bindingStatements = (text) => {
  const parts = [];
  let current = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      current += ch;
      i += 1;
      while (i < text.length && text[i] !== ch) {
        if (text[i] === "\\") { current += text.slice(i, i + 2); i += 2; continue; }
        current += text[i];
        i += 1;
      }
      if (i < text.length && text[i] === ch) current += ch;
      else i -= 1;
    } else if (ch === ";" || ch === "\n") {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  parts.push(current);
  return parts;
};
const boundByStatement = (raw, hashComments, pattern) =>
  bindingStatements(stripCommentsKeepStrings(raw, hashComments))
    .some((stmt) => pattern.test(stmt.trim().replace(/^<\?php\s*/, "")));
const FRAMEWORK_RUNNERS = [
  ...["pytest", "unittest"].map((name) => ({
    name, shadow: pythonShadow(name),
    call: new RegExp(`(?<![\\w.])${name}\\s*\\.\\s*main\\s*\\(`),
    boundBy: (segment) => new RegExp(
      `^import\\s+(?:[\\w.]+(?:\\s+as\\s+\\w+)?\\s*,\\s*)*${name}(?:\\.[\\w.]+)?(?:\\s+as\\s+${name})?(?:\\s*,|\\s*$)`).test(segment),
  })),
  {
    name: "nose", shadow: pythonShadow("nose"),
    call: /(?<![\w.])nose\s*\.\s*run\s*\(/,
    boundBy: (segment) =>
      /^import\s+(?:[\w.]+(?:\s+as\s+\w+)?\s*,\s*)*nose(?:\.[\w.]+)?(?:\s+as\s+nose)?(?:\s*,|\s*$)/.test(segment),
  },
  {
    name: "RSpec", shadow: rubyShadow("RSpec"),
    call: /(?<![\w:])RSpec::Core::Runner\.run\s*\(/,
    boundByRaw: (raw) => boundByStatement(raw, true,
      /^require(?:_relative)?\s*\(?\s*['"]rspec(?:\/core)?['"]\s*\)?$/),
  },
  {
    name: "Minitest", shadow: rubyShadow("Minitest"),
    call: /(?<![\w.])Minitest\s*\.\s*run\s*\(/,
    boundByRaw: (raw) => boundByStatement(raw, true,
      /^require(?:_relative)?\s*\(?\s*['"]minitest(?:\/autorun)?['"]\s*\)?$/),
  },
  {
    name: "PHPUnit",
    shadow: /\bnamespace\s+PHPUnit\b|\bclass_alias\s*\(|\beval\s*\(|\bcreate_function\s*\(|<<<|\$\$|\b__halt_compiler\b|`/,
    call: /PHPUnit\\TextUI\\Command::main\s*\(/,
    boundByRaw: (raw) => boundByStatement(raw, true,
      /^(?:require|include)(?:_once)?\s*\(?\s*(?:__DIR__\s*\.\s*|dirname\s*\(\s*__FILE__\s*\)\s*\.\s*)?['"][^'"]*autoload\.php['"]\s*\)?$/),
  },
  {
    name: "RUN_ALL_TESTS",
    shadow: /(?<![\w.])RUN_ALL_TESTS\s*(?:=(?![=])|\([^)]*\)\s*\{)/,
    // Preprocessor lines read as comments to the stripper, so the
    // macro definition is checked against the raw text.
    shadowRaw: /#\s*define\s+RUN_ALL_TESTS\b|\bR"[^(\s]*\(/,
    call: /(?<![\w:])RUN_ALL_TESTS\s*\(/,
    boundByRaw: (raw) => boundByStatement(raw, false,
      /^#\s*include\s*[<"]gtest\/gtest\.h[>"]$/),
  },
];
// Strip strings (incl. triple-quoted) and comments wherever they
// sit — trailing inline comments included (gate 8277978668 F1:
// `print("ok") # pytest.main()` runs no framework). Quoted strings
// scan across newlines (gate 8284127546 F1): a runner call spelled
// inside a multiline Ruby/PHP string is inert text, not a call.
const stripStringsAndComments = (raw) => {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const triple = raw.startsWith('"""', i) || raw.startsWith("'''", i)
      ? raw.slice(i, i + 3) : null;
    if (triple) {
      const end = raw.indexOf(triple, i + 3);
      i = end === -1 ? raw.length : end + 2;
      out += '""';
    } else if (raw[i] === '"' || raw[i] === "'") {
      const quote = raw[i];
      i += 1;
      while (i < raw.length && raw[i] !== quote) {
        if (raw[i] === "\\") i += 1;
        i += 1;
      }
      out += '""';
    } else if (raw.startsWith("/*", i)) {
      const end = raw.indexOf("*/", i + 2);
      const stop = end === -1 ? raw.length : end + 2;
      out += raw.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop - 1;
    } else if (raw[i] === "#" || raw.startsWith("//", i)) {
      while (i < raw.length && raw[i] !== "\n") i += 1;
      i -= 1;
    } else out += raw[i];
  }
  return out;
};
// A framework call proves work only when its whole logical
// statement proves unconditional execution: a top-level statement
// (continuation lines joined while brackets are open) whose prefix
// before the call is only raise/return, assignments, nested call or
// grouping openings, and unary operators. Any short-circuit
// (`False and ...`, `True or ...`, `&&`, `||`), conditional
// expression (`... if ... else ...`), lambda, or comprehension
// (`[... for x in []]`) in the statement fails closed, wherever the
// operator sits across continuation lines (gate 8281176419 F1: the
// previous depth > 0 continuation exception accepted
// `x = (False and pytest.main())` split over lines). An earlier
// unconditional top-level exit poisons later calls.
const frameworkInvoked = (raw) => {
  const lines = stripStringsAndComments(raw).split("\n");
  const rawLines = raw.split("\n");
  const statements = [];
  let current = null;
  let depth = 0;
  for (let lineNo = 0; lineNo < lines.length; lineNo += 1) {
    const line = lines[lineNo];
    if (!current) {
      if (!line.trim()) continue;
      current = { indented: /^[ \t]/.test(line), text: line.trim(), lineNo };
    } else current.text += ` ${line.trim()}`;
    for (const ch of line) {
      if ("([{".includes(ch)) depth += 1;
      else if (")]}".includes(ch)) depth = Math.max(0, depth - 1);
    }
    if (depth === 0 && !/\\$/.test(line.trim())) {
      statements.push(current);
      current = null;
    }
  }
  if (current) statements.push(current);
  const stripped = lines.join("\n");
  const poisoned = new Set(FRAMEWORK_RUNNERS
    .filter((runner) => runner.shadow.test(stripped) ||
      runner.shadowRaw?.test(raw))
    .map((runner) => runner.name));
  const bound = new Set();
  let exited = false;
  for (const { indented, text, lineNo } of statements) {
    if (indented) continue;
    for (const stmt of text.split(";")) {
      const segment = stmt.trim().replace(/\\\s+/g, " ");
      for (const runner of FRAMEWORK_RUNNERS) {
        if (runner.boundBy?.(segment) ||
            runner.boundByRaw?.(rawLines.slice(0, lineNo + 1).join("\n")))
          bound.add(runner.name);
      }
      if (/^(?:if|elif|else|while|for|def|class|sub|function|with|try|except|finally)\b/.test(segment))
        continue;
      for (const runner of FRAMEWORK_RUNNERS) {
        if (poisoned.has(runner.name) || !bound.has(runner.name)) continue;
        const call = runner.call.exec(segment);
        if (call && !exited && !/\blambda\b/.test(segment) &&
            !/\b(?:if|else|for)\b/.test(segment.slice(call.index))) {
          const before = segment.slice(0, call.index);
          if (/^\\?(?:raise\s+|return\s+)?(?:[\w.]+\s*=\s*)*(?:(?:[\w.]+\s*)?[([\{]\s*|not\s+|[-+~]\s*)*$/.test(before))
            return true;
        }
      }
      if (/^(?:raise\s+(?:SystemExit|KeyboardInterrupt)\b|(?:sys\.|os\.)?(?:exit|_exit|quit)\s*\(|return\b)/.test(segment))
        exited = true;
    }
  }
  return false;
};
const entryProvesNothing = (entry, pkgDir, kind) => {
  const p = join(pkgDir, entry);
  if (!existsSync(p) || !statSync(p).isFile()) return true;
  if (kind === "js" || JS_ENTRY.test(entry))
    return jsEntryProvesNothing(p);
  if (kind === "shell" || /\.(?:sh|bash|zsh|ksh)$/.test(entry))
    return shellEntryProvesNothing(p);
  if (kind === "direct") {
    // Extensionless executable: the shebang chooses the analyser;
    // no recognised shebang fails closed (gate 8276394822 F4).
    let head = "";
    try { head = readFileSync(p, "utf8").split("\n", 1)[0]; }
    catch { return true; }
    if (/^#!.*\b(?:node|bun|deno|tsx|ts-node)\b/.test(head))
      return jsEntryProvesNothing(p);
    if (/^#!.*\b(?:sh|bash|dash|zsh|ksh|ash)\b/.test(head))
      return shellEntryProvesNothing(p);
    if (!/^#!.*\b(?:python3?|perl|ruby|php|lua|Rscript)\b/.test(head))
      return true;
  }
  try { return !frameworkInvoked(readFileSync(p, "utf8")); }
  catch { return true; }
};
const INTERPRETER_HEAD = new RegExp(String.raw`^${PREFIX}${CMD}(node|bun|deno|tsx|ts-node|sh|bash|dash|zsh|ksh|ash|python3?|perl|ruby|php|lua|Rscript)(?:\s+(.*))?$`);
const fileRunnerProvesNothing = (text, pkgDir) => {
  const m = INTERPRETER_HEAD.exec(text.replace(/(?:\s+\d*>>?\s*\S+)+$/, ""));
  if (m) {
    const [, tool, rest] = m;
    const tokens = shellTokens(rest ?? "");
    const kind = ["node", "bun", "deno", "tsx", "ts-node"].includes(tool)
      ? "js"
      : ["sh", "bash", "dash", "zsh", "ksh", "ash"].includes(tool)
        ? "shell" : "other";
    let i = 0;
    if (tool === "deno" && (tokens[0] === "run" || tokens[0] === "test")) {
      const sub = tokens[0];
      i = 1;
      while (tokens[i]?.startsWith("-")) {
        if (["--config", "--import-map", "--lock", "--seed"]
            .includes(tokens[i])) i += 1;
        i += 1;
      }
      if (sub === "test")
        return tokens.length === i ||
          tokens.slice(i).every((t) => entryProvesNothing(t, pkgDir, "js"));
    }
    // Skip flags (known value flags consume their value; an unknown
    // flag may consume one bare token) to the entry file. Inline
    // forms are already no-op segments; `--test` is judged above.
    for (; i < tokens.length; i += 1) {
      const t = tokens[i];
      if (t === "--") { i += 1; break; }
      if (!t.startsWith("-")) break;
      if (["-e", "--eval", "-p", "--print", "-c", "--test"].includes(t) ||
          t.startsWith("--test=")) return false;
      if (!t.includes("=") &&
          (VALUE_FLAGS.has(t) ||
            ["-o", "-W", "-X", "-I", "-M", "-d", "-l", "--config",
              "--import-map", "--lock"].includes(t)) &&
          tokens[i + 1] && !tokens[i + 1].startsWith("-")) i += 1;
    }
    const entry = tokens[i];
    if (!entry) return true; // bare interpreter reads stdin/help, runs no tests
    return entryProvesNothing(entry, pkgDir, kind);
  }
  // A directly executed script file (`./scripts/run.sh`) is judged
  // by its contents when it exists in the package.
  const direct = new RegExp(String.raw`^${PREFIX}(\S+/\S+)(?:\s.*)?$`).exec(text);
  if (direct) {
    const p = join(pkgDir, direct[1]);
    if (existsSync(p) && statSync(p).isFile())
      return entryProvesNothing(direct[1], pkgDir,
        /\.(?:py|pl|rb|php|lua)$/.test(direct[1]) ? "other" : "direct");
  }
  return false;
};
// Reviewed bare-command allowlist (gate 8277978668 F2): an
// unrecognised bare command (`git diff --quiet`, any unknown
// utility) fails closed instead of reading as real work. Only
// these runners/checkers prove work by name — some only with the
// subcommand that actually runs checks — plus manager delegation
// to another package's script (checked in its own manifest),
// interpreter entries judged by their file above, and existing
// files inspected by fileRunnerProvesNothing. Adding a name here
// is a reviewed decision: it must be a tool whose success means
// checks ran, not merely that a command existed.
const RECOGNISED_BARE = new Map([
  ["vitest", null], ["jest", null], ["mocha", null], ["ava", null],
  ["tap", null], ["pytest", null], ["tsc", null], ["oxlint", null],
  ["turbo", /^(?:run|build|lint|typecheck|test)(?:\s|$)/],
  ["vite", /^build(?:\s|$)/],
  // eslint is judged by target below, not by having any argument:
  // `eslint --print-config src/index.js` prints configuration and
  // lints nothing (gate 8279236263 F2).
  ["eslint", null],
  ["playwright", /^test(?:\s|$)/],
  ["cypress", /^run(?:\s|$)/],
  ["biome", /^(?:check|lint|ci)(?:\s|$)/],
  ["make", /^(?:test|check)(?:\s|$)/],
  ["cargo", /^test(?:\s|$)/],
  ["go", /^test(?:\s|$)/],
  ["dotnet", /^test(?:\s|$)/],
  ["mvn", /^(?:test|verify)(?:\s|$)/],
  ["gradle", /^(?:test|check)(?:\s|$)/],
  ["rake", /^test(?:\s|$)/],
  // `expo export` bundles the real app (#179 erp-mobile build);
  // other expo subcommands prove nothing here.
  ["expo", /^export(?:\s|$)/],
]);
const HANDLED_HEADS = new Set([
  "node", "bun", "deno", "tsx", "ts-node", "sh", "bash", "dash",
  "zsh", "ksh", "ash", "python", "python3", "perl", "ruby", "php",
  "lua", "Rscript",
]);
// A recognised name in an information, listing, collection, dry-run
// or skip mode runs no check, however real the tool is (gate
// 8279236263 F2 and its siblings: `tsc --showConfig`,
// `pytest --collect-only`, `vitest --version`, `turbo run test
// --dry-run`, `mvn test -DskipTests` all exit 0 checking nothing).
const RECOGNISED_INFO_ONLY =
  /(?:^|\s)(?:--print-config|--inspect-config|--show[Cc]onfig|--listFilesOnly|--collect-only|--co|--setup-plan|--fixtures|--markers|--cache-show|--list-tests|--listTests|--list|--dry-run|--dry|--graph|--no-run|--env-info|--init)(?:=|\s|$)/;
const infoOnlyProvesNothing = (name, rest) => {
  if (RECOGNISED_INFO_ONLY.test(rest)) return true;
  const has = (re) => re.test(rest);
  switch (name) {
    case "eslint": return has(/(?:^|\s)-v(?:\s|$)/);
    case "vitest": return has(/(?:^|\s)-v(?:\s|$)/);
    case "pytest": case "mocha": case "oxlint":
      return has(/(?:^|\s)-V(?:\s|$)/);
    case "make":
      return has(/(?:^|\s)(?:-n|-q|-t|--just-print|--question|--touch)(?:\s|$)/);
    case "rake":
      return has(/(?:^|\s)(?:-n|-T|--tasks|--where)(?:\s|$)/);
    case "gradle":
      return has(/(?:^|\s)(?:-m|--exclude-task(?:=|\s+)(?:test|check)\b|-x\s*(?:test|check)\b)/);
    case "mvn":
      return has(/-D(?:skipTests|skipITs|maven\.test\.skip)(?!=false\b)/);
    case "go": return has(/(?:^|\s)-list(?:=|\s|$)/);
    case "expo": return has(/(?:^|\s)(?:--help|-h|--version|-v)(?:\s|$)/);
    default: return false;
  }
};
// ESLint proves work only with an actual lint target: flags and
// their values alone (`--print-config x`, `--fix`, `--config x`,
// `--stdin`) lint no file in the package.
const ESLINT_VALUE_FLAGS = new Set([
  "-c", "--config", "--ext", "-f", "--format", "--ignore-path",
  "--ignore-pattern", "--max-warnings", "-o", "--output-file",
  "--parser", "--plugin", "--resolve-plugins-relative-to", "--rule",
  "--stdin-filename", "--cache-file", "--cache-location", "--flag",
]);
const eslintProvesNothing = (rest) => {
  const tokens = shellTokens(rest);
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t === "--") return tokens[i + 1] == null;
    if (!t.startsWith("-")) return false;
    if (!t.includes("=") && ESLINT_VALUE_FLAGS.has(t)) i += 1;
  }
  return true;
};
const unknownBareProvesNothing = (text, pkgDir) => {
  // Quoted assignment values (`FOO='a b' vitest run`) are not the
  // command; drop them before the prefix grammar runs.
  const cleaned = text
    .replace(/(^|\s)[A-Za-z_]\w*=(?:'[^']*'|"[^"]*")(?=\s|$)/g, "$1")
    .trim();
  const m = new RegExp(String.raw`^${PREFIX}(\S+)(?:\s+([\s\S]*))?$`)
    .exec(cleaned.replace(/(?:\s+\d*>>?\s*\S+)+$/, ""));
  if (!m) return false;
  const [, command, rest = ""] = m;
  const name = command.split("/").pop();
  if (HANDLED_HEADS.has(name)) return false;
  if (["npm", "pnpm", "yarn", "bun"].includes(name))
    return !/(?:--filter|--filter-prod|--prefix|--cwd|--dir|-C|-r|--recursive|--workspace(?:-root|s)?|-w|-F)(?:=|\s)/.test(rest) ||
      !/(?:^|\s)(?:run|run-script)\s+\S/.test(rest);
  if (command.includes("/")) {
    const p = join(pkgDir, command);
    if (existsSync(p) && statSync(p).isFile()) return false;
  }
  if (!RECOGNISED_BARE.has(name)) return true;
  if (infoOnlyProvesNothing(name, rest)) return true;
  if (name === "eslint") return eslintProvesNothing(rest);
  const sub = RECOGNISED_BARE.get(name);
  return sub != null && !sub.test(rest.trim());
};
const isNoopSegment = (text, pkgDir) =>
  NOOP_SEGMENT.test(text) || nodeTestProvesNothing(text, pkgDir) ||
  fileRunnerProvesNothing(text, pkgDir) ||
  unknownBareProvesNothing(text, pkgDir);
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
  // A trailing `&` leaves no following segment for splitSegments to
  // tag, so it is caught on the raw text (`vitest run &`).
  if (/(?:^|[^&>])&\s*$/.test(v.trim()))
    return "& backgrounds the real command";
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
// Same-package script aliases resolve to their leaf script
// (gate 8272373043 F3): `test: "pnpm run test:unit"` is judged by
// what `test:unit` runs, recursively, for every manager spelling
// (`run`/`run-script`, shorthand `pnpm test:unit`/`yarn test:unit`,
// `npm test`). A cycle or an alias naming no script in the same
// manifest fails closed. Cross-package delegation (`--filter`,
// `--prefix <dir>`, `--cwd <dir>`, `-r`, `--workspace`) is left
// alone: the target package's own script is checked in its own
// manifest. Extra arguments after the alias name are appended to
// the leaf, so `pnpm run test:unit -- --passWithNoTests` cannot
// smuggle an empty-run flag past the leaf classification.
const MANAGER_HEAD = new RegExp(
  String.raw`^${PREFIX}${CMD}(npm|pnpm|yarn|bun)\s+(.*)$`);
const CROSS_FLAGS = new Set([
  "-r", "--recursive", "--workspace-root", "-w", "--workspace",
  "--workspaces", "--filter", "-F", "--filter-prod",
]);
const DIR_FLAGS = new Set(["--prefix", "--cwd", "-C", "--dir"]);
const BOOLEAN_FLAGS = new Set([
  "--silent", "-s", "--if-present", "--ignore-scripts", "--parallel",
  "--stream", "--aggregate-output", "--reporter-hide-prefix",
  "--use-node-version", "--node-options",
]);
const delegationTarget = (text) => {
  const m = MANAGER_HEAD.exec(text);
  if (!m) return null;
  const manager = m[1];
  const tokens = shellTokens(m[2]);
  let i = 0;
  const skipFlags = () => {
    while (i < tokens.length && tokens[i].startsWith("-")) {
      const [flag, inline] = tokens[i].split(/=(.*)/s).filter(Boolean);
      if (CROSS_FLAGS.has(flag)) return "cross";
      if (DIR_FLAGS.has(flag)) {
        const value = inline ?? tokens[i + 1];
        if (value !== "." && value !== "./") return "cross";
        i += inline ? 1 : 2;
        continue;
      }
      if (BOOLEAN_FLAGS.has(flag) || inline) { i += 1; continue; }
      // Unknown flag: it may consume one value token (never `run`).
      i += tokens[i + 1] && !tokens[i + 1].startsWith("-") &&
        tokens[i + 1] !== "run" && tokens[i + 1] !== "run-script" ? 2 : 1;
    }
    return null;
  };
  if (skipFlags() === "cross") return null;
  let script = null;
  if (tokens[i] === "run" || tokens[i] === "run-script") {
    i += 1;
    if (skipFlags() === "cross") return null;
    script = tokens[i];
    if (!script) return null; // bare run: already an empty-run no-op
    i += 1;
  } else if (manager === "npm" &&
      ["test", "start", "stop", "restart"].includes(tokens[i])) {
    script = tokens[i]; i += 1;
  } else if ((manager === "pnpm" || manager === "yarn") &&
      tokens[i] && (tokens[i].includes(":") || tokens[i] === "test")) {
    script = tokens[i]; i += 1;
  } else return null;
  const args = tokens.slice(i);
  return { script, args: args[0] === "--" ? args.slice(1) : args };
};
const expandScript = (value, scripts, chain) => {
  const parts = splitSegments(value);
  if (parts.length === 0) return { text: value };
  const out = [];
  for (const part of parts) {
    // A quoted manager (`'pnpm' run test:unit`) still delegates;
    // the original segment text is kept for non-delegations so
    // substitution evidence survives for the masking check.
    const target = delegationTarget(normalizeSegment(part.text));
    const prefix = part.operator ? `${part.operator} ` : "";
    if (!target) { out.push(prefix + part.text); continue; }
    if (chain.includes(target.script))
      return { error: `script alias cycle (${[...chain, target.script].join(" -> ")}) never reaches a real command` };
    const leaf = scripts?.[target.script];
    if (leaf == null)
      return { error: `script alias ${JSON.stringify(target.script)} names no script in the same package.json` };
    const expanded = expandScript(leaf, scripts, [...chain, target.script]);
    if (expanded.error) return expanded;
    out.push(prefix + expanded.text +
      (target.args.length ? ` ${target.args.join(" ")}` : ""));
  }
  return { text: out.join(" ") };
};
for (const f of pkgs) {
  const pkg = JSON.parse(readFileSync(f, "utf8"));
  const rel = relative(root, f);
  if (!pkg.scripts?.test && !rel.startsWith("scripts/fixtures/"))
    errors.push(`${rel} (${pkg.name}): no test script — silently absent from the root test run; add a real test script or a labelled placeholder with an allowlist entry`);
  // Checked keys include the `test:*` kin (and build/lint/
  // typecheck variants): a placeholder hiding in `test:unit`
  // presents as proof exactly like one in `test`.
  const checkedKeys = Object.keys(pkg.scripts ?? {})
    .filter((k) => /^(?:build|lint|typecheck|test)(?::.+)?$/.test(k))
    .sort((a, b) => a.localeCompare(b));
  for (const k of checkedKeys) {
    const v = pkg.scripts?.[k];
    if (v == null) continue;
    if (!v.trim()) {
      // An empty test script outside fixtures already reported as missing.
      if (!(k === "test" && v === "" && !rel.startsWith("scripts/fixtures/")))
        errors.push(`${rel} (${pkg.name}): blank ${k} script runs nothing and reads as proof: ${JSON.stringify(v)}`);
      continue;
    }
    const expanded = expandScript(v, pkg.scripts, [k]);
    if (expanded.error) {
      errors.push(`${rel} (${pkg.name}): ${k} script alias fails closed (${expanded.error}): ${v}`);
      continue;
    }
    const ev = expanded.text;
    const shown = ev === v ? v : `${v} (expands to: ${ev})`;
    const parts = splitSegments(ev)
      .map((part) => ({ ...part, text: normalizeSegment(part.text) }));
    if (parts.length === 0) {
      // Comment-only (or operator-only): the shell runs nothing, and a
      // label inside a comment is not a labelled placeholder.
      errors.push(`${rel} (${pkg.name}): comment-only ${k} script runs nothing and reads as proof: ${shown}`);
      continue;
    }
    const masking = maskingShape(ev, parts, dirname(f));
    if (masking) {
      errors.push(`${rel} (${pkg.name}): ${k} script can present as proof without running it (${masking}): ${shown}`);
      continue;
    }
    if (!isNoop(parts, dirname(f))) continue;
    if (!/placeholder/.test(ev) && !/placeholder/.test(v))
      errors.push(`${rel} (${pkg.name}): unlabelled no-op ${k} script reads as proof and proves nothing: ${shown}`);
    else if (ALLOW[pkg.name]) seen.add(pkg.name);
    else errors.push(`${rel} (${pkg.name}): placeholder ${k} script not allowlisted: ${shown}`);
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
