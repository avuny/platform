export {
  createErpApiApp, type ErpApiApp, type ErpApiAppOptions,
  type ErpApiOtpSignUpDeps,
} from "./app.js";
export {
  parseEnv, EnvValidationError, APP_ENVS,
  type AppEnv, type ErpApiConfig,
} from "./env.js";
// Server entry (runtime binding, env secrets, drizzle store) lands
// with the migration after Khaled approves the schema draft; secrets
// come from the environment, never from code or this package.
