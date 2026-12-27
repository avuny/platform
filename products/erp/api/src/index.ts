import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  createDrizzleAuthStore,
  createDrizzleOtpStore,
  createDrizzleSignUpStore,
} from "@avuny/erp-db";
import { createLogger } from "@avuny/logger";
import {
  ResendEmailSender,
  resolveMessageSender,
  type MessageSender,
} from "@avuny/messaging";
import { createErpApiApp, type ErpApiApp } from "./app.js";
import { parseEnv, type ErpApiConfig } from "./env.js";

export {
  createErpApiApp,
  type ErpApiApp,
  type ErpApiAppOptions,
  type ErpApiOtpSignUpDeps,
} from "./app.js";
export {
  parseEnv,
  EnvValidationError,
  APP_ENVS,
  type AppEnv,
  type ErpApiConfig,
} from "./env.js";

// Deployable Cloudflare Worker entry (issue #162 slice 7B, programme
// #136 decision 4; Khaled ruling 27 Dec 2026: Worker runtime, books
// `apps/server` shape cleaned, Wrangler-deployable).
//
// Composition order is the fail-closed contract: parseEnv first
// (refuses startup naming variables, never values), logger built
// from validated config, stores wired on one pg Pool, OTP/sign-up
// deps required — there is no silent sign-in-only mode in the
// deployed entry. Secrets arrive as Worker secrets; nothing secret
// lives in wrangler vars or code.
//
// Named dependency: `pg` + `drizzle-orm/node-postgres` under
// `nodejs_compat` (the auth drizzle stores are typed
// NodePgDatabase; books-shaped default confirmed delta 199).
// Removal condition: a Neon/Hyperdrive client ruling replaces the
// Pool construction here and drops the compat flag if nothing else
// needs it.
//
// Live phone delivery has no provider config named yet, so the
// phone adapter refuses loudly (the OTP challenge is voided by the
// route layer) instead of silently swallowing codes; email goes
// through Resend. Naming WhatsApp env is a follow-on ruling, not
// invented here.

const refusingPhoneSender: MessageSender = {
  sendOtp: async () => {
    throw new Error(
      "live phone OTP delivery is not configured (no provider env named)",
    );
  },
};

export function createWorkerApp(
  env: Record<string, string | undefined>,
): ErpApiApp {
  const config: ErpApiConfig = parseEnv(env);
  const logger = createLogger({
    level: config.logLevel,
    base: { service: "avuny-erp-api", env: config.appEnv },
  });
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 5,
    statement_timeout: 10_000,
  });
  const db = drizzle(pool);
  const sender = resolveMessageSender({
    mode: config.messageSenderMode,
    nodeEnv: config.appEnv,
    hasLiveCredentials: Boolean(config.resendApiKey && config.emailFrom),
    logger,
    live:
      config.messageSenderMode === "live"
        ? {
            email: new ResendEmailSender({
              apiKey: config.resendApiKey as string,
              from: config.emailFrom as string,
            }),
            phone: refusingPhoneSender,
          }
        : undefined,
  });
  return createErpApiApp(
    {
      store: createDrizzleAuthStore(db as never),
      keys: {
        identifierHmacKey: config.keys.identifierHmacKey,
        keyVersion: config.keys.keyVersion,
        accessTokenKey: config.keys.accessTokenKey,
        accessTokenKid: config.keys.accessTokenKid,
      },
    },
    {
      nodeEnv: config.appEnv,
      allowedOrigins: [...config.allowedOrigins],
    },
    {
      otpStore: createDrizzleOtpStore(db as never),
      signUpStore: createDrizzleSignUpStore(db as never),
      delivery: {
        send: ({ to, code, purpose, lang }) =>
          sender.sendOtp({
            to,
            type: to.includes("@") ? "email" : "phone",
            code,
            purpose,
            lang,
          }),
      },
      keys: {
        otpSecret: config.keys.otpSecret,
        keyVersion: config.keys.keyVersion,
        proofSecret: config.keys.proofSecret,
        proofKid: config.keys.proofKid,
      },
    },
    { docsEnabled: config.docsEnabled, logger },
  );
}

// One composition per isolate: Worker env bindings are stable for
// the isolate's life, so the first fetch builds the app (and throws
// on invalid env — the refusal is the startup failure) and later
// fetches reuse it. A failed build is not cached, so a fixed secret
// recovers without a redeploy of code.
let cached: ErpApiApp | undefined;

export default {
  async fetch(
    request: Request,
    env: Record<string, string | undefined>,
    ctx: { waitUntil(promise: Promise<unknown>): void },
  ): Promise<Response> {
    cached ??= createWorkerApp(env);
    return cached.app.fetch(request, env, ctx as never);
  },
};
