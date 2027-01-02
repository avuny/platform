// Capture config: the only thing an app supplies to the harness.
//
// The split is deliberate. The harness owns the emulator, the run and
// the artifact layout; the app owns what is captured (cells), how it is
// reached (Maestro flows), what data it needs (seed) and how it is built.
// Nothing here may name an app: a config that only works for one app is
// a config that has not been made reusable yet.

export const LOCALES = ["en", "ar"] as const;
export const SCHEMES = ["light", "dark"] as const;

export type CaptureLocale = (typeof LOCALES)[number];
export type CaptureScheme = (typeof SCHEMES)[number];

/**
 * One leg of a multi-phase cell. A journey whose later steps depend on
 * something produced mid-flow (a one-time code sent to a capture sink, a
 * seeded record id) cannot be one Maestro flow: the driver has no way to
 * read host state between steps. So a cell may split into phases run in
 * order against the same installed app, with an optional host `hook`
 * command before a phase. The hook runs at the repo root with CELL_NAME,
 * CELL_LOCALE and CELL_SCHEME set; every `KEY=value` line it prints to
 * stdout is passed to that phase's flow as Maestro env. Hook stdout is
 * never echoed to the job log, because it may carry a secret (a code);
 * hook stderr is the place for diagnostics, and a non-zero hook exit
 * fails the cell rather than letting it capture a partial journey.
 */
export interface CapturePhase {
  /** Maestro flow path, relative to the app directory. */
  readonly flow: string;
  /** Optional host command run before this phase (see above). */
  readonly hook?: string;
}

export interface CaptureCell {
  /** Stable artifact directory and filename stem. kebab-case. */
  readonly name: string;
  /** Locale the cell shows. A label for the index and the reviewer. */
  readonly locale: CaptureLocale;
  /** Colour scheme the cell shows. A label for the index. */
  readonly scheme: CaptureScheme;
  /** Maestro flow path, relative to the app directory. */
  readonly flow: string;
  /**
   * Strings the flow must assert on the device before it takes the
   * screenshot. This is what makes the locale and scheme labels mean
   * something: the index prints them from the config, and the only thing
   * that turns a label into a fact is the flow asserting that state on
   * the running app.
   */
  readonly expect: readonly string[];
  /**
   * Optional multi-phase split of this cell (see CapturePhase). When
   * present, the first phase's flow must be `flow` itself, so the cell
   * still names one entry flow and the phases cannot drift from it.
   * Absent means the single `flow` is the whole cell.
   */
  readonly phases?: readonly CapturePhase[];
}

/** Every flow a cell runs, in order: its phases, or its single flow. */
export const cellPhases = (cell: CaptureCell): readonly CapturePhase[] =>
  cell.phases ?? [{ flow: cell.flow }];

/**
 * The `phases` CLI line for one phase: hook, tab, flow. A phase with no
 * hook prints `-`, never an empty field: the runner reads the line with
 * bash `IFS=$'\t' read`, and tab is IFS whitespace, so a leading empty
 * field collapses — the flow lands in the hook variable, the flow
 * variable stays empty, and the phase is silently skipped (every #447
 * capture run to head 0db0a3e skipped phase 1 this way, so no cell ever
 * submitted its email and the hook timed out on an empty outbox). The
 * runner maps `-` back to no hook.
 */
export const phaseLine = (phase: CapturePhase): string =>
  `${phase.hook ?? "-"}\t${phase.flow}`;

export interface CaptureConfig {
  /** pnpm filter of the app, e.g. "@avuny/erp-mobile". */
  readonly app: string;
  /** App directory, repo-relative. */
  readonly appDir: string;
  /** Android application id the APK installs as. */
  readonly packageName: string;
  /** Built APK path, repo-relative. */
  readonly apkPath: string;
  /** Commands run at the repo root before prebuild (workspace deps). */
  readonly build: readonly string[];
  /** Commands run inside the app directory to produce the native project. */
  readonly prebuild: readonly string[];
  /** Gradle task that builds the APK. Defaults to assembleRelease. */
  readonly gradleTask: string;
  /** Optional command run once before the cells, with CAPTURE_ARTIFACTS set. */
  readonly seed?: string;
  /**
   * The text the app shows on a launch with its data cleared - what the cold
   * start is measured to. It belongs in the config rather than the runner or
   * a cell's `expect`: after `pm clear` the app comes up in its default
   * locale, so an Arabic cell's own expect string is not on that screen at
   * all, and a hardcoded string in the reusable runner would name one app's
   * screen in a script that is meant to know nothing about it.
   */
  readonly coldStartText?: string;
  /** The capture list. Order is the order the run drives them. */
  readonly cells: readonly CaptureCell[];
}

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class CaptureConfigError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`invalid capture config:\n- ${problems.join("\n- ")}`);
    this.name = "CaptureConfigError";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

const asStringList = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const out: string[] = [];
  for (const item of value) {
    const text = asString(item);
    if (text === undefined) return undefined;
    out.push(text);
  }
  return out;
};

/**
 * Validate a parsed JSON value into a CaptureConfig. Throws
 * CaptureConfigError listing every problem, not just the first, so one
 * run of the workflow reports the whole list.
 */
export const parseCaptureConfig = (value: unknown): CaptureConfig => {
  const problems: string[] = [];
  if (!isRecord(value)) {
    throw new CaptureConfigError(["config must be a JSON object"]);
  }

  const app = asString(value.app);
  if (app === undefined) problems.push("app: required non-empty string");

  const appDir = asString(value.appDir);
  if (appDir === undefined) problems.push("appDir: required non-empty string");
  else if (appDir.startsWith("/") || appDir.includes("..")) {
    problems.push("appDir: must be repo-relative with no '..'");
  }

  const packageName = asString(value.packageName);
  if (packageName === undefined) problems.push("packageName: required non-empty string");
  else if (!/^[A-Za-z][\w]*(\.[A-Za-z][\w]*)+$/.test(packageName)) {
    problems.push(`packageName: "${packageName}" is not an Android application id`);
  }

  const apkPath = asString(value.apkPath);
  if (apkPath === undefined) problems.push("apkPath: required non-empty string");
  else if (apkPath.startsWith("/") || apkPath.includes("..")) {
    problems.push("apkPath: must be repo-relative with no '..'");
  }

  const build = asStringList(value.build);
  if (build === undefined) problems.push("build: array of commands (may be empty)");

  const prebuild = asStringList(value.prebuild);
  if (prebuild === undefined) problems.push("prebuild: array of commands (may be empty)");

  let gradleTask = "assembleRelease";
  if (value.gradleTask !== undefined) {
    const parsed = asString(value.gradleTask);
    if (parsed === undefined) problems.push("gradleTask: must be a non-empty string when present");
    else gradleTask = parsed;
  }

  let seed: string | undefined;
  if (value.seed !== undefined) {
    seed = asString(value.seed);
    if (seed === undefined) problems.push("seed: must be a non-empty string when present");
  }

  const coldStartText = value.coldStartText === undefined ? undefined : asString(value.coldStartText);
  if (value.coldStartText !== undefined && coldStartText === undefined) {
    problems.push("coldStartText: must be a non-empty string when present");
  }
  const cells: CaptureCell[] = [];
  if (!Array.isArray(value.cells) || value.cells.length === 0) {
    problems.push("cells: at least one cell is required");
  } else {
    const seen = new Set<string>();
    value.cells.forEach((raw, index) => {
      const at = `cells[${index}]`;
      if (!isRecord(raw)) {
        problems.push(`${at}: must be an object`);
        return;
      }
      const name = asString(raw.name);
      if (name === undefined) problems.push(`${at}.name: required`);
      else if (!KEBAB.test(name)) problems.push(`${at}.name: "${name}" is not kebab-case`);
      else if (seen.has(name)) problems.push(`${at}.name: duplicate "${name}"`);
      else seen.add(name);

      const locale = asString(raw.locale);
      if (locale === undefined || !LOCALES.includes(locale as CaptureLocale)) {
        problems.push(`${at}.locale: must be one of ${LOCALES.join(", ")}`);
      }

      const scheme = asString(raw.scheme);
      if (scheme === undefined || !SCHEMES.includes(scheme as CaptureScheme)) {
        problems.push(`${at}.scheme: must be one of ${SCHEMES.join(", ")}`);
      }

      const flow = asString(raw.flow);
      if (flow === undefined) problems.push(`${at}.flow: required`);
      else if (flow.startsWith("/") || flow.includes("..")) {
        problems.push(`${at}.flow: must be relative to the app dir with no '..'`);
      }

      const expectStrings = asStringList(raw.expect);
      if (expectStrings === undefined || expectStrings.length === 0) {
        problems.push(
          `${at}.expect: at least one string the flow asserts on the device (locale and scheme are labels until the flow proves them)`,
        );
      }

      let phases: CapturePhase[] | undefined;
      if (raw.phases !== undefined) {
        if (!Array.isArray(raw.phases) || raw.phases.length === 0) {
          problems.push(`${at}.phases: at least one phase is required when present`);
        } else {
          phases = [];
          raw.phases.forEach((rawPhase, phaseIndex) => {
            const phaseAt = `${at}.phases[${phaseIndex}]`;
            if (!isRecord(rawPhase)) {
              problems.push(`${phaseAt}: must be an object`);
              return;
            }
            const phaseFlow = asString(rawPhase.flow);
            if (phaseFlow === undefined) problems.push(`${phaseAt}.flow: required`);
            else if (phaseFlow.startsWith("/") || phaseFlow.includes("..")) {
              problems.push(`${phaseAt}.flow: must be relative to the app dir with no '..'`);
            }
            let hook: string | undefined;
            if (rawPhase.hook !== undefined) {
              hook = asString(rawPhase.hook);
              if (hook === undefined) {
                problems.push(`${phaseAt}.hook: must be a non-empty string when present`);
              } else if (phaseIndex === 0) {
                // A hook hands mid-flow state to a later phase; before
                // the entry phase there is no state to hand over, and
                // silently running it would mask a misplaced hook.
                problems.push(`${phaseAt}.hook: not allowed on the first phase`);
              } else if (/[\t\r\n]/.test(hook)) {
                // The CLI hands phases to the runner as tab-separated
                // lines; a tab or newline in the hook would corrupt
                // that framing instead of failing at parse time.
                problems.push(`${phaseAt}.hook: must not contain a tab or newline`);
              }
            }
            if (phaseFlow !== undefined) {
              phases?.push({ flow: phaseFlow, ...(hook === undefined ? {} : { hook }) });
            }
          });
          // The entry flow is named twice (cell.flow and phases[0].flow)
          // so existing single-flow readers keep working; the two must
          // agree, or the index and the run would name different flows.
          if (flow !== undefined && phases[0] !== undefined && phases[0].flow !== flow) {
            problems.push(
              `${at}.phases[0].flow: must equal ${at}.flow ("${flow}"), got "${phases[0].flow}"`,
            );
          }
          if (phases.length !== raw.phases.length) phases = undefined;
        }
      }

      if (
        name !== undefined &&
        locale !== undefined &&
        scheme !== undefined &&
        flow !== undefined &&
        expectStrings !== undefined &&
        expectStrings.length > 0
      ) {
        cells.push({
          name,
          locale: locale as CaptureLocale,
          scheme: scheme as CaptureScheme,
          flow,
          expect: expectStrings,
          ...(phases === undefined ? {} : { phases }),
        });
      }
    });
  }

  // Every locale x scheme pair must be covered. A capture set that
  // silently drops Arabic or dark is the exact gap this harness exists
  // to close, so it fails the config rather than the review.
  if (cells.length > 0) {
    for (const locale of LOCALES) {
      for (const scheme of SCHEMES) {
        const found = cells.some((cell) => cell.locale === locale && cell.scheme === scheme);
        if (!found) problems.push(`cells: missing the ${locale}/${scheme} cell`);
      }
    }
  }

  if (problems.length > 0) throw new CaptureConfigError(problems);

  return {
    app: app as string,
    appDir: appDir as string,
    packageName: packageName as string,
    apkPath: apkPath as string,
    build: build as string[],
    prebuild: prebuild as string[],
    gradleTask,
    ...(seed === undefined ? {} : { seed }),
    ...(coldStartText === undefined ? {} : { coldStartText }),
    cells,
  };
};

export const parseCaptureConfigJson = (text: string): CaptureConfig => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new CaptureConfigError([`config is not valid JSON: ${(error as Error).message}`]);
  }
  return parseCaptureConfig(parsed);
};
