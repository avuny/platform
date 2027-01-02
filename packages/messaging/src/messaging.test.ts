import { mkdtemp, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it, vi } from "vitest"
import { CaptureMessageSender } from "./capture-message-sender.js"
import { ConsoleMessageSender } from "./console-message-sender.js"
import { ChannelMessageSender } from "./channel-message-sender.js"
import { otpPurposeLabel } from "./otp-purpose-label.js"
import type { MessageSender } from "./port.js"
import { ResendEmailSender } from "./resend-email-sender.js"
import { asCaptureOutbox, resolveMessageSender } from "./resolve-message-sender.js"
import { WhatsAppMessageSender } from "./whatsapp-message-sender.js"
import {
  DEFAULT_PROVIDER_TIMEOUT_MS,
  resolveProviderTimeoutMs,
} from "./provider-fetch.js"

const otp = {
  to: "User@Example.com",
  type: "email" as const,
  code: "123456",
  purpose: "SIGN_UP",
}

describe("capture sink", () => {
  it("records otp/security/invitation and reads back lastOtp case-insensitively", async () => {
    const sender = new CaptureMessageSender()
    await sender.sendOtp(otp)
    await sender.sendSecurityNotice({
      to: otp.to,
      type: "email",
      event: "password_reset",
    })
    await sender.sendInvitation({
      to: otp.to,
      type: "email",
      orgName: "Acme",
      link: "https://app.example/accept?token=tok-1",
      expiresAt: new Date("2026-12-29T00:00:00Z"),
    })
    expect(sender.all().map((m) => m.kind)).toEqual([
      "otp",
      "security-notice",
      "invitation",
    ])
    expect(sender.lastOtp("user@example.com")).toBe("123456")
    expect(sender.lastInvitation(otp.to).token).toBe("tok-1")
    const inv = sender.all()[2]
    expect(inv?.kind === "invitation" && inv.expiresAt).toBe(
      "2026-12-29T00:00:00.000Z"
    )
  })

  it("lastOtp throws naming what was captured", async () => {
    const sender = new CaptureMessageSender()
    await expect(async () => sender.lastOtp("none@example.com")).rejects.toThrow(
      /Captured so far: nothing/
    )
  })

  it("appends JSONL to the outbox file for out-of-process suites", async () => {
    const dir = await mkdtemp(join(tmpdir(), "messaging-"))
    const file = join(dir, "nested", "outbox.jsonl")
    const sender = new CaptureMessageSender(file)
    await sender.sendOtp(otp)
    const lines = (await readFile(file, "utf8")).trim().split("\n")
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({
      kind: "otp",
      code: "123456",
    })
  })
})

describe("resolveMessageSender", () => {
  it("refuses capture in production", () => {
    expect(() =>
      resolveMessageSender({ mode: "capture", nodeEnv: "production" })
    ).toThrow(/refused in production/)
  })

  it("refuses console in production (named divergence from books)", () => {
    expect(() =>
      resolveMessageSender({ mode: "console", nodeEnv: "production" })
    ).toThrow(/refused in production/)
  })

  it("defaults: production live, credentials live, else console", () => {
    const live = { email: new CaptureMessageSender(), phone: new CaptureMessageSender() }
    expect(
      resolveMessageSender({ nodeEnv: "production", live })
    ).toBeInstanceOf(ChannelMessageSender)
    expect(
      resolveMessageSender({ nodeEnv: "development", hasLiveCredentials: true, live })
    ).toBeInstanceOf(ChannelMessageSender)
    expect(resolveMessageSender({ nodeEnv: "development" }).constructor.name).toBe(
      "ConsoleMessageSender"
    )
  })

  it("keeps the plaintext outbox off without an explicit local/test opt-in", () => {
    expect(() =>
      resolveMessageSender({
        mode: "capture",
        nodeEnv: "test",
        outboxFile: "/tmp/outbox.jsonl",
      })
    ).toThrow(/MESSAGE_OUTBOX_OPT_IN/)
  })

  it("refuses an outbox path that is neither a gitignored .e2e directory nor a temp path", () => {
    expect(() =>
      resolveMessageSender({
        mode: "capture",
        nodeEnv: "test",
        outboxFile: "/repo/products/erp/outbox.jsonl",
        outboxOptIn: true,
      })
    ).toThrow(/gitignored "\.e2e" directory or the OS temp directory/)
  })

  it("refuses traversal that only looks like a temp or .e2e path", () => {
    for (const outboxFile of [
      "/tmp/../repo/products/erp/api/.env.example",
      "/repo/products/erp/web/.e2e/../../api/.env.example",
      "/repo/products/erp/web/.e2e/../../../tracked.jsonl",
      "..\\..\\repo\\outbox.jsonl",
    ]) {
      expect(() =>
        resolveMessageSender({
          mode: "capture",
          nodeEnv: "test",
          outboxFile,
          outboxOptIn: true,
        })
      ).toThrow(
        /gitignored "\.e2e" directory or the OS temp directory|must be an absolute path/
      )
    }
  })

  it("refuses the outbox in production even with the opt-in", () => {
    expect(() =>
      resolveMessageSender({
        mode: "capture",
        nodeEnv: "production",
        outboxFile: "/tmp/outbox.jsonl",
        outboxOptIn: true,
      })
    ).toThrow(/refused in production/)
  })

  it("writes the outbox only with the opt-in and a safe path", () => {
    const inE2e = resolveMessageSender({
      mode: "capture",
      nodeEnv: "test",
      outboxFile: "/repo/products/erp/web/.e2e/outbox.jsonl",
      outboxOptIn: true,
    })
    expect(asCaptureOutbox(inE2e)).toBeInstanceOf(CaptureMessageSender)
    const inTemp = resolveMessageSender({
      mode: "capture",
      nodeEnv: "development",
      outboxFile: "/tmp/outbox.jsonl",
      outboxOptIn: true,
    })
    expect(asCaptureOutbox(inTemp)).toBeInstanceOf(CaptureMessageSender)
  })

  it("capture outside production, unknown mode and live-without-adapters throw", () => {
    const sender = resolveMessageSender({ mode: "capture", nodeEnv: "test" })
    expect(asCaptureOutbox(sender)).toBeInstanceOf(CaptureMessageSender)
    expect(() => resolveMessageSender({ mode: "smoke-signal" })).toThrow(
      /Unknown MESSAGE_SENDER_MODE/
    )
    expect(() => resolveMessageSender({ mode: "live" })).toThrow(/adapters/)
    expect(() =>
      asCaptureOutbox(resolveMessageSender({ mode: "console" }))
    ).toThrow(/MESSAGE_SENDER_MODE=capture/)
  })
})

describe("capture outbox symlink safety", () => {
  it("refuses a symlinked parent directory and writes nothing outside", async () => {
    const { mkdtemp, mkdir, symlink, readdir } = await import("node:fs/promises")
    const { tmpdir } = await import("node:os")
    const { join } = await import("node:path")
    const base = await mkdtemp(join(tmpdir(), "outbox-symlink-"))
    const ignored = join(base, ".e2e")
    const outside = join(base, "outside")
    await mkdir(outside, { recursive: true })
    await symlink(outside, ignored)
    const sender = resolveMessageSender({
      mode: "capture",
      nodeEnv: "test",
      outboxFile: join(ignored, "outbox.jsonl"),
      outboxOptIn: true,
    })
    await expect(
      sender.sendOtp({
        to: "capture@example.test",
        type: "email",
        code: "123456",
        purpose: "SIGN_UP",
      })
    ).rejects.toThrow(/symbolic link/)
    expect(await readdir(outside)).toEqual([])
  })

  it("refuses a symlinked outbox file", async () => {
    const { mkdtemp, mkdir, symlink, writeFile, readFile } = await import(
      "node:fs/promises"
    )
    const { tmpdir } = await import("node:os")
    const { join } = await import("node:path")
    const base = await mkdtemp(join(tmpdir(), "outbox-file-link-"))
    const dir = join(base, ".e2e")
    await mkdir(dir, { recursive: true })
    const real = join(base, "tracked.jsonl")
    await writeFile(real, "")
    await symlink(real, join(dir, "outbox.jsonl"))
    const sender = resolveMessageSender({
      mode: "capture",
      nodeEnv: "test",
      outboxFile: join(dir, "outbox.jsonl"),
      outboxOptIn: true,
    })
    await expect(
      sender.sendOtp({
        to: "capture@example.test",
        type: "email",
        code: "123456",
        purpose: "SIGN_UP",
      })
    ).rejects.toThrow(/ELOOP|symbolic link/)
    expect(await readFile(real, "utf8")).toBe("")
  })
})

describe("channel router", () => {
  it("routes by type; missing optional method is skipped, not thrown", async () => {
    const email: MessageSender = { sendOtp: vi.fn(async () => {}) }
    const phone: MessageSender = { sendOtp: vi.fn(async () => {}) }
    const router = new ChannelMessageSender({ email, phone })
    await router.sendOtp(otp)
    await router.sendOtp({ ...otp, type: "phone", to: "+201000000000" })
    await router.sendSecurityNotice({ to: otp.to, type: "email", event: "x" })
    await router.sendInvitation({
      to: otp.to,
      type: "phone",
      orgName: "Acme",
      link: "https://app.example/?token=t",
      expiresAt: new Date(),
    })
    expect(email.sendOtp).toHaveBeenCalledTimes(1)
    expect(phone.sendOtp).toHaveBeenCalledTimes(1)
  })

  it("send failure propagates (consumer voids the challenge)", async () => {
    const failing: MessageSender = {
      sendOtp: vi.fn(async () => {
        throw new Error("provider down")
      }),
    }
    const router = new ChannelMessageSender({ email: failing, phone: failing })
    await expect(router.sendOtp(otp)).rejects.toThrow("provider down")
  })
})

describe("provider adapters (injected fetch)", () => {
  it("whatsapp otp: digits-only phone, template body+button code", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }))
    const sender = new WhatsAppMessageSender(
      {
        accessToken: "test-token",
        phoneNumberId: "123",
        otpTemplateName: "otp_tpl",
        apiVersion: "v23.0",
        defaultLang: "en",
      },
      fetchFn as unknown as typeof fetch
    )
    await sender.sendOtp({ ...otp, type: "phone", to: "+20 100-000-0000" })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://graph.facebook.com/v23.0/123/messages")
    const body = JSON.parse(String(init.body))
    expect(body.to).toBe("201000000000")
    expect(body.template.components[0].parameters[0].text).toBe("123456")
  })

  it("whatsapp failure throws with status; invitation without credentials warns and returns", async () => {
    const fetchFn = vi.fn(async () => new Response("nope", { status: 401 }))
    const sender = new WhatsAppMessageSender(
      {
        accessToken: "test-token",
        phoneNumberId: "123",
        otpTemplateName: "otp_tpl",
        apiVersion: "v23.0",
        defaultLang: "en",
      },
      fetchFn as unknown as typeof fetch
    )
    await expect(
      sender.sendOtp({ ...otp, type: "phone" })
    ).rejects.toThrow(/WhatsApp request failed \(401\)/)

    const unconfigured = new WhatsAppMessageSender(
      {
        accessToken: "",
        phoneNumberId: "",
        otpTemplateName: "",
        apiVersion: "",
        defaultLang: "en",
      },
      fetchFn as unknown as typeof fetch
    )
    await unconfigured.sendInvitation({
      to: "+201000000000",
      type: "phone",
      orgName: "Acme",
      link: "https://app.example/?token=t",
      expiresAt: new Date(),
    })
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it("resend otp: provider API shape, html escaped, failure throws", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }))
    const sender = new ResendEmailSender(
      { apiKey: "test-key", from: "noreply@example.com" },
      fetchFn as unknown as typeof fetch
    )
    await sender.sendOtp({ ...otp, code: "<123>" })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://api.resend.com/emails")
    const body = JSON.parse(String(init.body))
    expect(body.to).toEqual([otp.to])
    expect(body.html).toContain("&lt;123&gt;")
    expect(body.html).toContain("sign-up")

    const failing = new ResendEmailSender(
      { apiKey: "test-key", from: "noreply@example.com" },
      vi.fn(async () => new Response("bad", { status: 422 })) as unknown as typeof fetch
    )
    await expect(failing.sendOtp(otp)).rejects.toThrow(/Resend email failed \(422\)/)
  })
})

describe("provider timeout + sanitised errors (#277)", () => {
  const secretBody =
    "key=test-key token=test-token code=123456 link=https://app.example/?token=sekret"

  it("resend: abort signal attached; failure body never reaches the error", async () => {
    const okFetch = vi.fn(async () => new Response("{}", { status: 200 }))
    const sender = new ResendEmailSender(
      { apiKey: "test-key", from: "noreply@example.com" },
      okFetch as unknown as typeof fetch
    )
    await sender.sendOtp(otp)
    const [, init] = okFetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.signal).toBeInstanceOf(AbortSignal)

    const failing = new ResendEmailSender(
      { apiKey: "test-key", from: "noreply@example.com" },
      vi.fn(
        async () => new Response(secretBody, { status: 422 })
      ) as unknown as typeof fetch
    )
    const error = await failing.sendOtp(otp).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe("Resend email failed (422)")
    expect((error as Error).message).not.toContain("sekret")
    expect((error as Error).message).not.toContain("test-key")
  })

  it("whatsapp: failure body sanitised; fallback log carries no link", async () => {
    const failing = new WhatsAppMessageSender(
      {
        accessToken: "test-token",
        phoneNumberId: "123",
        otpTemplateName: "otp_tpl",
        apiVersion: "v23.0",
        defaultLang: "en",
      },
      vi.fn(
        async () => new Response(secretBody, { status: 401 })
      ) as unknown as typeof fetch
    )
    const error = await failing
      .sendOtp({ ...otp, type: "phone" })
      .catch((e: unknown) => e)
    expect((error as Error).message).toBe("WhatsApp request failed (401)")
    expect((error as Error).message).not.toContain("test-token")

    const warns: unknown[] = []
    const unconfigured = new WhatsAppMessageSender(
      {
        accessToken: "",
        phoneNumberId: "",
        otpTemplateName: "",
        apiVersion: "",
        defaultLang: "en",
      },
      vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch,
      { info: () => {}, debug: () => {}, warn: (...args: unknown[]) => { warns.push(args) } }
    )
    await unconfigured.sendInvitation({
      to: "+201000000000",
      type: "phone",
      orgName: "Acme",
      link: "https://app.example/?token=sekret",
      expiresAt: new Date(),
    })
    expect(JSON.stringify(warns)).not.toContain("sekret")
    expect(JSON.stringify(warns)).not.toContain("app.example")
  })

  it("hung provider rejects on timeout even if fetch ignores the signal", async () => {
    let seenSignal: AbortSignal | undefined
    const hanging = vi.fn((_url: string, init: RequestInit) => {
      seenSignal = init.signal ?? undefined
      return new Promise<Response>(() => {})
    })
    const sender = new ResendEmailSender(
      { apiKey: "test-key", from: "noreply@example.com", timeoutMs: 5 },
      hanging as unknown as typeof fetch
    )
    await expect(sender.sendOtp(otp)).rejects.toThrow(
      "Resend request timed out after 5ms"
    )
    expect(seenSignal?.aborted).toBe(true)

    const whatsapp = new WhatsAppMessageSender(
      {
        accessToken: "test-token",
        phoneNumberId: "123",
        otpTemplateName: "otp_tpl",
        apiVersion: "v23.0",
        defaultLang: "en",
        timeoutMs: 5,
      },
      hanging as unknown as typeof fetch
    )
    await expect(
      whatsapp.sendInvitation({
        to: "+201000000000",
        type: "phone",
        orgName: "Acme",
        link: "https://app.example/?token=sekret",
        expiresAt: new Date(),
      })
    ).rejects.toThrow("WhatsApp request timed out after 5ms")
  })

  it("network failure and invalid timeout are sanitised", async () => {
    const sender = new ResendEmailSender(
      { apiKey: "test-key", from: "noreply@example.com" },
      vi.fn(async () => {
        throw new Error(`dial failed ${secretBody}`)
      }) as unknown as typeof fetch
    )
    const error = await sender.sendOtp(otp).catch((e: unknown) => e)
    expect((error as Error).message).toBe(
      "Resend request failed: network error"
    )

    const invalid = new ResendEmailSender(
      { apiKey: "test-key", from: "noreply@example.com", timeoutMs: 0 },
      vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch
    )
    await expect(invalid.sendOtp(otp)).rejects.toThrow(
      "Provider timeout must be a positive number of milliseconds"
    )
  })

  it("default timeout is the #136 decision-11 5s, no override needed", () => {
    expect(DEFAULT_PROVIDER_TIMEOUT_MS).toBe(5_000)
    expect(resolveProviderTimeoutMs()).toBe(5_000)
    expect(resolveProviderTimeoutMs(250)).toBe(250)
  })

  it("whatsapp otp: hung provider rejects on timeout at that call site too", async () => {
    const hanging = vi.fn(
      () => new Promise<Response>(() => {})
    )
    const sender = new WhatsAppMessageSender(
      {
        accessToken: "test-token",
        phoneNumberId: "123",
        otpTemplateName: "otp_tpl",
        apiVersion: "v23.0",
        defaultLang: "en",
        timeoutMs: 5,
      },
      hanging as unknown as typeof fetch
    )
    await expect(
      sender.sendOtp({ ...otp, type: "phone" })
    ).rejects.toThrow("WhatsApp request timed out after 5ms")
  })
})

describe("otpPurposeLabel (books spec ported)", () => {
  it("never returns a raw enum key", () => {
    for (const purpose of [
      "SIGN_UP",
      "ADD_IDENTIFIER",
      "UPDATE_IDENTIFIER",
      "FORGET_PASSWORD",
      "OTHER",
    ]) {
      expect(otpPurposeLabel(purpose)).not.toMatch(/[A-Z]_[A-Z]|^[A-Z]+$/)
    }
  })
  it("words sign-up and password reset plainly", () => {
    expect(otpPurposeLabel("SIGN_UP")).toBe("sign-up")
    expect(otpPurposeLabel("FORGET_PASSWORD")).toBe("password reset")
  })
})

describe("console sender message hygiene (#162)", () => {
  it("keeps OTP code, recipient and link out of the message string", async () => {
    const calls: Array<{ fields: unknown; message: string }> = []
    const sender = new ConsoleMessageSender({
      info: (fields, message) => calls.push({ fields, message }),
      warn: () => undefined,
      debug: () => undefined,
    })
    await sender.sendOtp(otp)
    await sender.sendInvitation({
      to: otp.to,
      type: "email",
      orgName: "Acme",
      link: "https://app.example/accept?token=secret-token",
      expiresAt: new Date("2026-12-29T00:00:00Z"),
    })
    for (const call of calls) {
      expect(call.message).not.toContain("123456")
      expect(call.message).not.toContain(otp.to)
      expect(call.message).not.toContain("secret-token")
    }
    // Structured fields must not carry them either: the payload
    // Pino emits is the leak surface (owner review, PR #175).
    for (const call of calls) {
      const payload = JSON.stringify(call.fields)
      expect(payload).not.toContain("123456")
      expect(payload).not.toContain(otp.to)
      expect(payload).not.toContain("secret-token")
    }
  })
})
