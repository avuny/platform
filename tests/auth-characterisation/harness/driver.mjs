import { readFileSync, existsSync } from "node:fs";

/**
 * Target driver interface (plan 8.1): one suite, a driver per target.
 * Every driver provides: request(), lastOtp(), shiftTime(), auditRows(),
 * seed(), reset(). Books and ERP differ only inside the driver.
 */
export function createDriver(env = process.env) {
  const target = env.AUTH_CHAR_TARGET;
  if (!target) return null;
  if (target === "books") return booksDriver(env);
  if (target === "erp") return erpDriver(env);
  throw new Error(`Unknown AUTH_CHAR_TARGET: ${target}`);
}

function httpDriver(env) {
  const base = env.AUTH_CHAR_BASE_URL;
  if (!base) throw new Error("AUTH_CHAR_BASE_URL is required with a target");
  return {
    target: env.AUTH_CHAR_TARGET,
    base,
    async request(method, path, { body, token, headers } = {}) {
      const res = await fetch(new URL(path, base), {
        method,
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* non-JSON body kept raw */ }
      return { status: res.status, json, text, headers: res.headers };
    },
  };
}

function booksDriver(env) {
  const http = httpDriver(env);
  const outboxFile = env.AUTH_CHAR_OUTBOX_FILE;
  return {
    ...http,
    /** Latest OTP delivered to identifier, from the capture outbox file.
     *  Books: MESSAGE_SENDER_MODE=capture + MESSAGE_OUTBOX_FILE. */
    lastOtp(identifier) {
      if (!outboxFile || !existsSync(outboxFile)) {
        throw new Error("AUTH_CHAR_OUTBOX_FILE missing: start books with MESSAGE_SENDER_MODE=capture and MESSAGE_OUTBOX_FILE set");
      }
      const to = identifier.trim().toLowerCase();
      const messages = readFileSync(outboxFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
      const otp = messages.filter((m) => m.kind === "otp" && String(m.to).toLowerCase() === to).at(-1);
      if (!otp) throw new Error(`No OTP delivered to ${identifier} in outbox`);
      return otp.code;
    },
    async shiftTime() {
      throw new Error("shiftTime: edit timestamps in the test database (AUTH_CHAR_DATABASE_URL) — implemented with the first time-dependent case against a named books instance");
    },
    async auditRows() {
      throw new Error("auditRows: read audit_events from the test database — implemented with the first audit case against a named books instance");
    },
    async seed() { throw new Error("seed: via public sign-up flow in cases; direct seeding lands with named instance"); },
    async reset() { throw new Error("reset: fresh test database per run; implemented with named instance"); },
  };
}

function erpDriver(env) {
  const http = httpDriver(env);
  const notYet = (name) => () => {
    throw new Error(`erp driver ${name}: ERP auth does not exist until S1; suite asserts divergence-log behaviour from S1 on`);
  };
  return { ...http, lastOtp: notYet("lastOtp"), shiftTime: notYet("shiftTime"), auditRows: notYet("auditRows"), seed: notYet("seed"), reset: notYet("reset") };
}
