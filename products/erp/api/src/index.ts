export {
  createErpApiApp, type ErpApiApp, type ErpApiOtpSignUpDeps,
} from "./app.js";
// Server entry (runtime binding, env secrets, drizzle store) lands
// with the migration after Khaled approves the schema draft; secrets
// come from the environment, never from code or this package.
