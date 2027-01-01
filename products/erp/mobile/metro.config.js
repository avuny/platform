// Expo Metro config, books apps/mobile shape minus the dropped
// offline store (no PowerSync inline-requires blocklist, no .sql).
const { getDefaultConfig } = require("expo/metro-config");
const { withUniwindConfig } = require("uniwind/metro");

const config = getDefaultConfig(__dirname);

// Monorepo: resolve workspace packages (@avuny/*) from the repo root.
config.watchFolders = [__dirname, `${__dirname}/../../..`];
config.resolver = {
  ...config.resolver,
  nodeModulesPaths: [`${__dirname}/node_modules`, `${__dirname}/../../../node_modules`],
};

// withUniwindConfig MUST be the outermost wrapper.
module.exports = withUniwindConfig(config, {
  cssEntryFile: "./global.css",
  dtsFile: "./uniwind-types.d.ts",
});
