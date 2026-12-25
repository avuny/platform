import { describe, expect, it } from "vitest";
import { expandIpv6, throttleIpKey } from "./rules.js";

// Plan 4.2: an IPv6 address is throttled by its /64, not by the address
// as written. The earlier implementation took the first four
// colon-separated parts, which is only right for a fully expanded
// address; these cases are the ones that were wrong, and they are here
// so a future rewrite has to keep them right.
describe("throttleIpKey", () => {
  it("groups a fully expanded address by its /64", () => {
    expect(throttleIpKey("2001:0db8:0000:0000:0000:0000:0000:0001")).toBe("2001:db8:0:0::/64");
  });

  it("puts two spellings of one address in one bucket", () => {
    const expanded = throttleIpKey("2001:0db8:0000:0000:0000:0000:0000:0001");
    const compressed = throttleIpKey("2001:db8::1");
    const upper = throttleIpKey("2001:DB8::1");
    expect(compressed).toBe(expanded);
    expect(upper).toBe(expanded);
  });

  it("puts two hosts in one /64 in one bucket, and different /64s apart", () => {
    expect(throttleIpKey("2001:db8:0:0::1")).toBe(throttleIpKey("2001:db8:0:0:ffff::9"));
    expect(throttleIpKey("2001:db8:0:0::1")).not.toBe(throttleIpKey("2001:db8:0:1::1"));
  });

  it("groups a compressed loopback and a compressed all-zero prefix without inventing a key", () => {
    expect(throttleIpKey("::1")).toBe("0:0:0:0::/64");
    expect(throttleIpKey("::")).toBe("0:0:0:0::/64");
  });

  it("groups an IPv4-mapped address by its IPv4 value", () => {
    expect(throttleIpKey("::ffff:192.0.2.5")).toBe("192.0.2.5");
    expect(throttleIpKey("::ffff:192.0.2.5")).toBe(throttleIpKey("192.0.2.5"));
  });

  it("ignores a zone id", () => {
    expect(throttleIpKey("fe80::1%eth0")).toBe(throttleIpKey("fe80::1"));
  });

  it("leaves IPv4 untouched", () => {
    expect(throttleIpKey("203.0.113.7")).toBe("203.0.113.7");
    expect(throttleIpKey(" 203.0.113.7 ")).toBe("203.0.113.7");
  });

  it("gives an unparseable value its own literal key rather than a shared one", () => {
    expect(throttleIpKey("not:an:address")).toBe("not:an:address");
    expect(throttleIpKey("2001:db8::1::2")).toBe("2001:db8::1::2");
  });
});

describe("expandIpv6", () => {
  it("expands compression, a full form, and an embedded IPv4 tail", () => {
    expect(expandIpv6("::1")).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(expandIpv6("2001:db8:0:0:0:0:0:1")).toEqual([0x2001, 0xdb8, 0, 0, 0, 0, 0, 1]);
    expect(expandIpv6("::ffff:192.0.2.5")).toEqual([0, 0, 0, 0, 0, 0xffff, 0xc000, 0x0205]);
  });

  it("refuses anything that is not one address", () => {
    expect(expandIpv6("192.0.2.5")).toBeNull();
    expect(expandIpv6("2001:db8::1::2")).toBeNull();
    expect(expandIpv6("2001:db8:0:0:0:0:0")).toBeNull();
    expect(expandIpv6("2001:db8:0:0:0:0:0:0:1")).toBeNull();
    expect(expandIpv6("gggg::1")).toBeNull();
    expect(expandIpv6("::ffff:192.0.2.300")).toBeNull();
  });
});
