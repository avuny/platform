import pino, {
  type DestinationStream,
  type Logger,
  type LoggerOptions,
} from "pino"

// Fail-closed (#162, programme #136 decision 2): an unset NODE_ENV
// is NOT development. Permissive behaviour (pretty transport, debug
// level) requires explicit development; the entry validates env via
// parseEnv before constructing its logger from typed config.
const env = process.env.NODE_ENV ?? "production"
const isDev = env === "development"
const isTest = env === "test"

const level =
  process.env.LOG_LEVEL ?? (isTest ? "silent" : isDev ? "debug" : "info")

const baseOptions: LoggerOptions = {
  level,
  base: { service: process.env.SERVICE_NAME ?? "avuny-api", env },
  timestamp: pino.stdTimeFunctions.isoTime,
  // Both keys: create-log.ts logs under `error`, pino convention is
  // `err`; without the `error` serializer an Error serialises to {}
  // (#292, parent #136).
  serializers: {
    err: pino.stdSerializers.err,
    error: pino.stdSerializers.err,
  },
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "password",
      "token",
      "code",
      "otp",
      "identifier",
      "to",
      "link",
      "email",
      "phone",
      "*.password",
      "*.token",
      "*.accessToken",
      "*.refreshToken",
      "*.otp",
      "*.code",
      "*.identifier",
      "*.to",
      "*.link",
      "*.email",
      "*.phone",
      "*.*.password",
      "*.*.token",
      "*.*.accessToken",
      "*.*.refreshToken",
      "*.*.otp",
      "*.*.code",
      "*.*.identifier",
      "*.*.to",
      "*.*.link",
      "*.*.email",
      "*.*.phone",
    ],
    censor: "[redacted]",
  },
  ...(isDev && {
    transport: {
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "SYS:HH:MM:ss",
        ignore: "service,env",
      },
    },
  }),
}

export function createLogger(
  overrides: LoggerOptions = {},
  destination?: DestinationStream
): Logger {
  return destination
    ? pino({ ...baseOptions, ...overrides }, destination)
    : pino({ ...baseOptions, ...overrides })
}

export const logger = createLogger()

export type { Logger }
