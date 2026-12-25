import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "./env.js";

// Boot-fails-on-bad-env probe (issue #162 slice 7A criterion):
// invalid or missing required env refuses startup naming the
// variable, never the value; permissive behaviour needs explicit
// APP_ENV=development.

const validDev = {
  APP_ENV: "development",
  DATABASE_URL: "postgres://app:secret@localhost:5432/erp",
  MESSAGE_SENDER_MODE: "console",
};

const validProd = {
  APP_ENV: "production",
  DATABASE_URL: "postgres://app:secret@db.internal:5432/erp",
  ALLOWED_ORIGINS: "https://erp.example.com,https://admin.example.com",
  MESSAGE_SENDER_MODE: "live",
  RESEND_API_KEY: "re_live_example",
  EMAIL_FROM: "noreply@example.com",
};

describe("parseEnv", () => {
  it("parses a valid development env with fail-closed defaults", () => {
    const config = parseEnv(validDev);
    expect(config.appEnv).toBe("development");
    expect(config.isDevelopment).toBe(true);
    expect(config.secureCookies).toBe(false);
    expect(config.docsEnabled).toBe(false);
    expect(config.trustedProxy).toBe(false);
    expect(config.logLevel).toBe("info");
    expect(config.allowedOrigins).toEqual([]);
  });

  it("parses a valid production env into typed booleans", () => {
    const config = parseEnv(validProd);
    expect(config.secureCookies).toBe(true);
    expect(config.allowedOrigins).toEqual([
      "https://erp.example.com",
      "https://admin.example.com",
    ]);
    expect(config.messageSenderMode).toBe("live");
  });

  it("refuses to start when APP_ENV is unset (no permissive default)", () => {
    const env: Record<string, string | undefined> = { ...validDev };
    delete env.APP_ENV;
    expect(() => parseEnv(env)).toThrow(EnvValidationError);
    expect(() => parseEnv(env)).toThrow(/APP_ENV/);
  });

  it("refuses an unknown APP_ENV", () => {
    expect(() => parseEnv({ ...validDev, APP_ENV: "prod" })).toThrow(
      /APP_ENV/,
    );
  });

  it("refuses a missing or non-postgres DATABASE_URL without echoing it", () => {
    expect(() => parseEnv({ ...validDev, DATABASE_URL: undefined })).toThrow(
      /DATABASE_URL/,
    );
    let message = "";
    try {
      parseEnv({ ...validDev, DATABASE_URL: "mysql://u:p@host/db" });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("DATABASE_URL");
    expect(message).not.toContain("mysql://");
  });

  it("requires ALLOWED_ORIGINS outside development, exact origins only", () => {
    const env: Record<string, string | undefined> = { ...validProd };
    delete env.ALLOWED_ORIGINS;
    expect(() => parseEnv(env)).toThrow(/ALLOWED_ORIGINS/);
    expect(() =>
      parseEnv({ ...validProd, ALLOWED_ORIGINS: "https://erp.example.com/path" }),
    ).toThrow(/ALLOWED_ORIGINS/);
    expect(() => parseEnv({ ...validProd, ALLOWED_ORIGINS: "*" })).toThrow(
      /ALLOWED_ORIGINS/,
    );
  });

  it("refuses console/capture senders in staging and production", () => {
    expect(() =>
      parseEnv({ ...validProd, MESSAGE_SENDER_MODE: "console" }),
    ).toThrow(/MESSAGE_SENDER_MODE/);
    expect(() =>
      parseEnv({
        ...validProd,
        APP_ENV: "staging",
        MESSAGE_SENDER_MODE: "capture",
      }),
    ).toThrow(/MESSAGE_SENDER_MODE/);
  });

  it("requires provider credentials only when the sender is live", () => {
    const env: Record<string, string | undefined> = { ...validProd };
    delete env.RESEND_API_KEY;
    delete env.EMAIL_FROM;
    expect(() => parseEnv(env)).toThrow(/RESEND_API_KEY/);
    expect(() => parseEnv(env)).toThrow(/EMAIL_FROM/);
    // Console mode needs no dummy secrets (books divergence, named).
    expect(parseEnv(validDev).resendApiKey).toBeUndefined();
  });

  it("refuses a typo'd MESSAGE_SENDER_MODE instead of falling through", () => {
    expect(() =>
      parseEnv({ ...validDev, MESSAGE_SENDER_MODE: "smoke-signal" }),
    ).toThrow(/MESSAGE_SENDER_MODE/);
  });

  it("refuses non-boolean DOCS_ENABLED / TRUSTED_PROXY values", () => {
    expect(() => parseEnv({ ...validDev, DOCS_ENABLED: "yes" })).toThrow(
      /DOCS_ENABLED/,
    );
    expect(parseEnv({ ...validDev, DOCS_ENABLED: "true" }).docsEnabled).toBe(
      true,
    );
  });

  it("names every offending variable in one refusal", () => {
    let error: EnvValidationError | undefined;
    try {
      parseEnv({});
    } catch (caught) {
      error = caught as EnvValidationError;
    }
    expect(error).toBeInstanceOf(EnvValidationError);
    expect(error?.variables).toEqual(
      expect.arrayContaining(["APP_ENV", "DATABASE_URL", "MESSAGE_SENDER_MODE"]),
    );
  });
});
