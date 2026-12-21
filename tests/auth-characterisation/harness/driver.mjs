import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

/**
 * Target driver interface (plan 8.1): one suite, a driver per target.
 * Every driver provides: request(), lastOtp(), shiftTime(), auditRows(),
 * seed(), reset(). Books and ERP differ only inside the driver.
 *
 * Books driver (S0, measured against the local rig in README.md):
 * - HTTP against AUTH_CHAR_BASE_URL (must include the /api base path).
 * - OTP codes from the capture outbox file, never from the database.
 * - Time-shifting, audit reads and state seeding (suspension, duplicate
 *   identifier) via psql against AUTH_CHAR_DATABASE_URL, a direct Postgres
 *   URL for the dedicated test database. psql ships with Postgres; the
 *   suite stays dependency-free.
 * - reset() truncates only the auth tables of a test-named database.
 *   The full fresh-database reset is the rig step (books test-support cli).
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
  async function request(method, path, { body, token, headers, ip, baseUrl } = {}) {
    const res = await fetch(new URL(`${baseUrl ?? base}${path}`), {
      method,
      headers: {
        "content-type": "application/json",
        // Mobile platform: refresh token in the body instead of a cookie,
        // so cases can present/rotate/reuse it explicitly.
        "x-client-platform": "mobile",
        // Non-production books reads x-forwarded-for as the client IP;
        // cases pass a distinct IP per throttle bucket.
        ...(ip ? { "x-forwarded-for": ip } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-JSON body kept raw */ }
    return { status: res.status, json, text, headers: res.headers };
  }
  return { target: env.AUTH_CHAR_TARGET, base, request };
}

/** SQL string literal for values the suite itself generated (ids, emails, IPs). */
export const lit = (value) => `'${String(value).replaceAll("'", "''")}'`;

function booksDriver(env) {
  const http = httpDriver(env);
  const outboxFile = env.AUTH_CHAR_OUTBOX_FILE;
  const databaseUrl = env.AUTH_CHAR_DATABASE_URL;
  const failedSendBaseUrl = env.AUTH_CHAR_FAILED_SEND_BASE_URL;

  function outbox() {
    if (!outboxFile || !existsSync(outboxFile)) {
      throw new Error("AUTH_CHAR_OUTBOX_FILE missing: start books with MESSAGE_SENDER_MODE=capture and MESSAGE_OUTBOX_FILE set");
    }
    return readFileSync(outboxFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  }

  /** Run one SQL statement via psql; returns trimmed stdout. Throws on error. */
  function db(sql) {
    if (!databaseUrl) {
      throw new Error("AUTH_CHAR_DATABASE_URL is required for time-shifting/audit/seeding (direct Postgres URL of the test database)");
    }
    return execFileSync(
      env.AUTH_CHAR_PSQL ?? "psql",
      [databaseUrl, "-v", "ON_ERROR_STOP=1", "-qAt", "-c", sql],
      { encoding: "utf8" },
    ).trim();
  }

  /** Run SQL expected to return one JSON value; returns it parsed. */
  function dbJson(sql) {
    const out = db(sql);
    return out ? JSON.parse(out) : null;
  }

  return {
    ...http,
    db,
    dbJson,
    failedSendBaseUrl,

    /** Latest OTP delivered to identifier (optionally for one purpose), from the capture outbox. */
    lastOtp(identifier, purpose) {
      const to = identifier.trim().toLowerCase();
      const otp = outbox()
        .filter((m) => m.kind === "otp" && String(m.to).toLowerCase() === to && (!purpose || m.purpose === purpose))
        .at(-1);
      if (!otp) throw new Error(`No OTP delivered to ${identifier}${purpose ? ` for ${purpose}` : ""} in outbox`);
      return otp.code;
    },

    /** How many OTPs were delivered to identifier (suppression checks). */
    otpDeliveries(identifier, purpose) {
      const to = identifier.trim().toLowerCase();
      return outbox().filter(
        (m) => m.kind === "otp" && String(m.to).toLowerCase() === to && (!purpose || m.purpose === purpose),
      ).length;
    },

    /**
     * Move stored timestamps into the past instead of waiting.
     * spec: { kind, seconds, identifier?, purpose?, challengeId?, ip? }
     * kinds: otp-created (cooldown/hourly), otp-expires, signin-failures (throttle window)
     */
    shiftTime({ kind, seconds, identifier, purpose, challengeId, ip }) {
      const interval = `interval '${Number(seconds)} seconds'`;
      if (kind === "otp-created") {
        db(`UPDATE otps SET created_at = created_at - ${interval}
            WHERE identifier = ${lit(identifier)} AND purpose = ${lit(purpose)}`);
      } else if (kind === "otp-expires") {
        db(`UPDATE otps SET expires_at = now() - ${interval} WHERE id = ${lit(challengeId)}`);
      } else if (kind === "signin-failures") {
        db(`UPDATE audit_events SET occurred_at = occurred_at - ${interval}
            WHERE event_type = 'auth.sign_in' AND outcome = 'failure' AND ip_address = ${lit(ip)}::inet`);
      } else {
        throw new Error(`shiftTime: unknown kind ${kind}`);
      }
    },

    /** Audit rows, newest last. Filter by subject user and/or event type. */
    auditRows({ subjectUserId, eventType } = {}) {
      const where = [
        subjectUserId ? `subject_user_id = ${lit(subjectUserId)}` : null,
        eventType ? `event_type = ${lit(eventType)}` : null,
      ].filter(Boolean);
      return dbJson(
        `SELECT coalesce(json_agg(row_to_json(t) ORDER BY t.occurred_at), '[]'::json) FROM (
           SELECT event_type, outcome, actor_user_id, subject_user_id, session_id,
                  identifier_hmac, ip_address::text AS ip_address, metadata, occurred_at
           FROM audit_events ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
         ) t`,
      );
    },

    /**
     * Seed a user through the public sign-up flow (send-otp -> verify ->
     * sign-up). Returns { identifier, password, user, tokens }.
     */
    async seed({ identifier, password, name = "Char User", ip }) {
      const send = await http.request("POST", "/auth/sign-up/send-otp", { body: { identifier }, ip });
      if (send.status !== 202) throw new Error(`seed send-otp ${send.status} ${send.text}`);
      const code = this.lastOtp(identifier, "SIGN_UP");
      const verify = await http.request("POST", "/otp/verify", {
        body: { challengeId: send.json.data.challengeId, code }, ip,
      });
      if (verify.status !== 200) throw new Error(`seed verify ${verify.status} ${verify.text}`);
      const signUp = await http.request("POST", "/auth/sign-up", {
        body: { identifier, name, password, verificationToken: verify.json.data.verificationToken }, ip,
      });
      if (signUp.status !== 201) throw new Error(`seed sign-up ${signUp.status} ${signUp.text}`);
      return { identifier, password, user: signUp.json.data.user, tokens: signUp.json.data.tokens };
    },

    /**
     * Auth-table reset for reruns against the dedicated test database.
     * Refuses any database whose name does not contain test/e2e. The full
     * schema+migrations+reference reset stays the rig step (README.md).
     */
    reset() {
      const name = db("SELECT current_database()");
      if (!/(^|[_-])(test|e2e)($|[_-])/i.test(name)) {
        throw new Error(`reset refused: database "${name}" is not test-named`);
      }
      db("TRUNCATE audit_events, otps, sessions, user_identifiers, users CASCADE");
      if (outboxFile && existsSync(outboxFile)) writeFileSync(outboxFile, "");
    },
  };
}

function erpDriver(env) {
  const http = httpDriver(env);
  const notYet = (name) => () => {
    throw new Error(`erp driver ${name}: ERP auth does not exist until S1; suite asserts divergence-log behaviour from S1 on`);
  };
  return { ...http, lastOtp: notYet("lastOtp"), shiftTime: notYet("shiftTime"), auditRows: notYet("auditRows"), seed: notYet("seed"), reset: notYet("reset") };
}
