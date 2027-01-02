import { AsyncLocalStorage } from "node:async_hooks";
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
import {
  createErpDispatcher,
  DISPATCHER_INVOKE_PATH,
  type ErpDispatcher,
} from "./jobs/dispatcher-composition.js";

export {
  createErpApiApp,
  type ErpApiApp,
  type ErpApiAppOptions,
  type ErpApiOtpSignUpDeps,
} from "./app.js";
export {
  createErpDispatcher,
  type ErpDispatcher,
} from "./jobs/dispatcher-composition.js";
export {
  parseEnv,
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

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

const requestCtxStore = new AsyncLocalStorage<WorkerExecutionContext>();

// Every promise handed to `waitUntil` is caught here and logged through
// the composition's sanitized logger before it is tracked or forwarded,
// so a raw rejection from a route scheduler that bypasses
// `scheduleAfterResponse` (account issuance: forgot-password / re-auth)
// is observable instead of silently rejected. Tasks scheduled through
// `scheduleAfterResponse` already catch their own errors, so they never
// reach this catch and are not logged twice.
export function createTrackedExecutionContext(
  ctx: WorkerExecutionContext,
  logger: ReturnType<typeof createLogger>,
): { ctx: WorkerExecutionContext; pending: Promise<unknown>[] } {
  const pending: Promise<unknown>[] = [];
  const trackedCtx: WorkerExecutionContext = {
    waitUntil(promise) {
      const tracked = Promise.resolve(promise).catch((error) => {
        logger.error(
          { err: error instanceof Error ? error.message : String(error) },
          "Worker background task failed",
        );
      });
      pending.push(tracked);
      ctx.waitUntil(tracked);
    },
  };
  return { ctx: trackedCtx, pending };
}

export interface WorkerComposition {
  app: ErpApiApp;
  dispatcher: ErpDispatcher;
  logger: ReturnType<typeof createLogger>;
  close: () => Promise<void>;
}

// Convenience helper for callers that only need the app. It discards the
// composition's `close` handle, so a caller that creates apps repeatedly
// must use `createWorkerComposition` and close each composition itself.
export function createWorkerApp(
  env: Record<string, string | undefined>,
): ErpApiApp {
  return createWorkerComposition(env).app;
}

export function createWorkerComposition(
  env: Record<string, string | undefined>,
): WorkerComposition {
  const config: ErpApiConfig = parseEnv(env);
  const logger = createLogger({
    level: config.logLevel,
    base: { service: "avuny-erp-api", env: config.appEnv },
  });
  const pool = new Pool({
    connectionString: config.databaseUrl,
    // #130 decision 5: one connection per invocation by default. This
    // composition is per fetch/scheduled invocation, so a higher cap
    // would multiply across concurrent invocations.
    max: 1,
    statement_timeout: 10_000,
  });
  const db = drizzle(pool);
  const sender = resolveMessageSender({
    mode: config.messageSenderMode,
    nodeEnv: config.appEnv,
    hasLiveCredentials: Boolean(config.resendApiKey && config.emailFrom),
    // Capture-sink outbox file for out-of-process e2e suites (#83
    // persisted tier, #50 session proof): the capture sender
    // appends one JSON line per message to MESSAGE_OUTBOX_FILE so
    // the Playwright waitForOtp reader can see the code. Read from
    // the raw env record, not parseEnv config: it is a test-harness
    // path, not deployable configuration, and resolveMessageSender
    // only honours it in capture mode, which parseEnv already
    // refuses outside development/test. Unset keeps the in-memory
    // sink exactly as before.
    outboxFile: env.MESSAGE_OUTBOX_FILE,
    // Owner ruling (khni, platform #420 comment 8309182237): the
    // plaintext OTP sink is local/test only, explicit opt-in, never
    // default and never production. Without the flag the capture
    // sender keeps messages in memory and resolveMessageSender
    // refuses the file rather than writing codes by accident.
    outboxOptIn: env.MESSAGE_OUTBOX_OPT_IN === "true",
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
  const app = createErpApiApp(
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
        send: async ({ to, code, purpose, lang }) => {
          try {
            await sender.sendOtp({
              to,
              type: to.includes("@") ? "email" : "phone",
              code,
              purpose,
              lang,
            });
          } catch (error) {
            logger.error(
              { err: error instanceof Error ? error.message : String(error), purpose },
              "OTP delivery failed",
            );
            throw error;
          }
        },
      },
      scheduleAfterResponse: (task) => {
        const ctx = requestCtxStore.getStore();
        const run = task().catch((error) => {
          logger.error(
            { err: error instanceof Error ? error.message : String(error) },
            "OTP post-response task failed",
          );
        });
        if (ctx) {
          ctx.waitUntil(run);
        } else {
          void run;
        }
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
  // Jobs dispatcher on the same Pool (#140 slice 11C0): cron entry +
  // authenticated internal invoke. Registry/scheduled/relay are
  // empty until the first handlers, schedules and outbox consumer
  // land in their own slices; the pass still reclaims and claims.
  const dispatcher = createErpDispatcher({
    executor: pool,
    invokeSecret: config.dispatcherInvokeSecret,
    logger,
  });
  return { app, dispatcher, logger, close: () => pool.end() };
}

// Per-request composition in Cloudflare Workers: pg.Pool TCP sockets
// belong to the request I/O context that opened them, so caching a
// Pool across requests in workerd causes subsequent requests to hang
// when reusing an idle socket from an earlier request.
export default {
  async fetch(
    request: Request,
    env: Record<string, string | undefined>,
    ctx: WorkerExecutionContext,
  ): Promise<Response> {
    const composition = createWorkerComposition(env);
    const { ctx: trackedCtx, pending } = createTrackedExecutionContext(
      ctx,
      composition.logger,
    );
    try {
      // Internal dispatcher invoke (#140 decision 7): intercepted
      // before the app so it never enters the OpenAPI surface; the
      // composition authenticates fail-closed and only runs one pass.
      if (new URL(request.url).pathname === DISPATCHER_INVOKE_PATH) {
        return await composition.dispatcher.invoke(request);
      }
      return await requestCtxStore.run(trackedCtx, () =>
        composition.app.app.fetch(request, env, trackedCtx as never),
      );
    } finally {
      ctx.waitUntil(
        Promise.allSettled(pending).then(() => composition.close()),
      );
    }
  },
  // Workers Cron Trigger, minute cadence (wrangler.jsonc triggers;
  // #140 decision 7). A failed pass throws so the invocation outcome
  // is the alert signal; the next minute is the retry.
  async scheduled(
    controller: { cron: string },
    env: Record<string, string | undefined>,
  ): Promise<void> {
    const composition = createWorkerComposition(env);
    try {
      await composition.dispatcher.scheduled(controller);
    } finally {
      await composition.close();
    }
  },
};
