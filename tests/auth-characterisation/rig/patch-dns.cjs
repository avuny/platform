/**
 * S0 rig: resolve db.localtest.me to 127.0.0.1 without public DNS
 * (the egress proxy must not see it; also add db.localtest.me to NO_PROXY).
 * Load via NODE_OPTIONS="--require <abs path>/patch-dns.cjs" in every
 * books process (server, test-support cli).
 */
const dns = require("node:dns");
const originalLookup = dns.lookup;
dns.lookup = function (hostname, options, callback) {
  if (hostname === "db.localtest.me") {
    if (typeof options === "function") {
      callback = options;
      options = {};
    }
    if (options && options.all) {
      return process.nextTick(callback, null, [{ address: "127.0.0.1", family: 4 }]);
    }
    return process.nextTick(callback, null, "127.0.0.1", 4);
  }
  return originalLookup.call(this, hostname, options, callback);
};
