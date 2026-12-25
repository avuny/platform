import { z } from "@avuny/zod";

/**
 * Validated env for the ERP API composition root (issue #162 slice
 * 7A, programme #136 decisions 1-2).
 *
 * Shape taken from books `apps/server/src/api/config.ts`: one zod
 * schema, `parseEnv(env)` takes the env object (this module never
 * reads `process.env`), parsed once at startup. Named divergences
 * from books, all fail-closed:
 * - `APP_ENV` is required with no default (books `NODE_ENV`
 *   defaulted to `development`, so an unset env was the permissive
 *   branch). Permissive behaviour requires explicit `development`.
 * - `MESSAGE_SENDER_MODE` / `LOG_LEVEL` live inside the schema
 *   (books read them outside it, so a typo fell through silently);
 *   console/capture senders are refused outside development/test.
 * - `RESEND_API_KEY` / `EMAIL_FROM` are required only when the
 *   sender mode resolves live (books required them unconditionally,
 *   making console mode unreachable without dummy secrets).
 * - No lazy proxy, no `import "dotenv/config"`: the entry parses
 *   explicitly and passes typed config down. Consumers receive
 *   typed booleans, never raw env strings.
 *
 * Keyring secret names belong to programme Issue 6 and are not
 * invented here; they join this schema when that ruling lands.
 */

export const APP_ENVS = ["development", "test", "staging", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

const boolFromEnv = (name: string) =>
  z
    .enum(["true", "false"], {
      error: `${name} must be "true" or "false"`,
    })
    .transform((value) => value === "true");

const postgresUrl = (name: string) =>
  z
    .string({ error: `${name} is required` })
    .refine(
      (value) => {
        try {
          const url = new URL(value);
          return url.protocol === "postgres:" || url.protocol === "postgresql:";
        } catch {
          return false;
        }
      },
      { error: `${name} must be a postgres:// connection URL` },
    );

const originList = z
  .string()
  .transform((value) =>
    value
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
  )
  .refine(
    (origins) =>
      origins.every((origin) => {
        try {
          return new URL(origin).origin === origin;
        } catch {
          return false;
        }
      }),
    { error: "ALLOWED_ORIGINS must be comma-separated exact origins" },
  );

const envSchema = z
  .object({
    APP_ENV: z.enum(APP_ENVS, {
      error: `APP_ENV is required and must be one of ${APP_ENVS.join("|")}`,
    }),
    DATABASE_URL: postgresUrl("DATABASE_URL"),
    ALLOWED_ORIGINS: originList.optional(),
    MESSAGE_SENDER_MODE: z.enum(["console", "live", "capture"], {
      error: "MESSAGE_SENDER_MODE is required (console|live|capture)",
    }),
    RESEND_API_KEY: z.string().min(1).optional(),
    EMAIL_FROM: z.string().min(1).optional(),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    DOCS_ENABLED: boolFromEnv("DOCS_ENABLED").default(false),
    TRUSTED_PROXY: boolFromEnv("TRUSTED_PROXY").default(false),
    // CLI/deploy-only (programme #136 decision 1): optional in the
    // runtime entry, required by the CLI that uses them. No other
    // database URL names exist.
    DATABASE_URL_MIGRATE: postgresUrl("DATABASE_URL_MIGRATE").optional(),
    DATABASE_URL_READONLY: postgresUrl("DATABASE_URL_READONLY").optional(),
    SEED_ACTOR: z.string().min(1).optional(),
    GIT_SHA: z.string().min(1).optional(),
    MIGRATION_CONFIRM: z.string().min(1).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV !== "development" && !env.ALLOWED_ORIGINS?.length) {
      ctx.addIssue({
        code: "custom",
        path: ["ALLOWED_ORIGINS"],
        message:
          "ALLOWED_ORIGINS is required non-empty outside development",
      });
    }
    if (
      env.MESSAGE_SENDER_MODE !== "live" &&
      env.APP_ENV !== "development" &&
      env.APP_ENV !== "test"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["MESSAGE_SENDER_MODE"],
        message:
          "MESSAGE_SENDER_MODE console/capture is refused outside development/test",
      });
    }
    if (env.MESSAGE_SENDER_MODE === "live") {
      if (!env.RESEND_API_KEY) {
        ctx.addIssue({
          code: "custom",
          path: ["RESEND_API_KEY"],
          message: "RESEND_API_KEY is required when MESSAGE_SENDER_MODE=live",
        });
      }
      if (!env.EMAIL_FROM) {
        ctx.addIssue({
          code: "custom",
          path: ["EMAIL_FROM"],
          message: "EMAIL_FROM is required when MESSAGE_SENDER_MODE=live",
        });
      }
    }
  });

export interface ErpApiConfig {
  appEnv: AppEnv;
  databaseUrl: string;
  allowedOrigins: readonly string[];
  messageSenderMode: "console" | "live" | "capture";
  resendApiKey?: string;
  emailFrom?: string;
  logLevel: string;
  /** Typed booleans for consumers; never raw env strings (#136 d.2). */
  isDevelopment: boolean;
  secureCookies: boolean;
  docsEnabled: boolean;
  trustedProxy: boolean;
}

/**
 * Startup refusal naming the offending variables, never their
 * values, so the error is safe to log verbatim.
 */
export class EnvValidationError extends Error {
  readonly variables: readonly string[];

  constructor(variables: readonly string[], detail: string) {
    super(`Refusing to start: invalid environment — ${detail}`);
    this.name = "EnvValidationError";
    this.variables = variables;
  }
}

export function parseEnv(
  env: Record<string, string | undefined>,
): ErpApiConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const variables = [
      ...new Set(
        result.error.issues.map((issue) => String(issue.path[0] ?? "env")),
      ),
    ];
    const detail = result.error.issues
      .map((issue) => issue.message)
      .join("; ");
    throw new EnvValidationError(variables, detail);
  }
  const parsed = result.data;
  return Object.freeze({
    appEnv: parsed.APP_ENV,
    databaseUrl: parsed.DATABASE_URL,
    allowedOrigins: Object.freeze(parsed.ALLOWED_ORIGINS ?? []),
    messageSenderMode: parsed.MESSAGE_SENDER_MODE,
    resendApiKey: parsed.RESEND_API_KEY,
    emailFrom: parsed.EMAIL_FROM,
    logLevel: parsed.LOG_LEVEL,
    isDevelopment: parsed.APP_ENV === "development",
    secureCookies: parsed.APP_ENV !== "development",
    docsEnabled: parsed.DOCS_ENABLED,
    trustedProxy: parsed.TRUSTED_PROXY,
  });
}
