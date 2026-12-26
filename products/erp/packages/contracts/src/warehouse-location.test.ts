import { describe, expect, it } from "vitest"

import {
  WAREHOUSE_LOCATION_BULK_MAX_NODES,
  WAREHOUSE_LOCATION_DIMENSION_REGEX,
  WAREHOUSE_LOCATION_PURPOSES,
  WAREHOUSE_LOCATION_TYPES,
  WAREHOUSE_LOCATION_VOLUME_REGEX,
  WAREHOUSE_LOCATION_WEIGHT_REGEX,
  WarehouseLocationErrorCode,
  buildFullCode,
  countBulkNodes,
  defaultFlags,
  isPlacementAllowed,
  isStockableType,
  isTypeAllowedInWarehouse,
  planBulkCreate,
  resolveFlags,
  suggestNextCode,
  validateBulkLevelInputs,
  validateBulkLevels,
  validateFlags,
} from "./warehouse-location.js"

/** Characterisation against books warehouse-location contracts at 825aa272. */
describe("warehouse-location constants", () => {
  it("keeps books types, purposes and bulk cap", () => {
    expect(WAREHOUSE_LOCATION_TYPES).toEqual([
      "zone",
      "area",
      "dock",
      "aisle",
      "rack",
      "bay",
      "level",
      "shelf",
      "bin",
      "virtual_bin",
    ])
    expect(WAREHOUSE_LOCATION_PURPOSES).toHaveLength(8)
    expect(WAREHOUSE_LOCATION_BULK_MAX_NODES).toBe(5000)
  })

  it("measure patterns reject zero and overflow their numeric columns", () => {
    expect(WAREHOUSE_LOCATION_DIMENSION_REGEX.test("1200.50")).toBe(true)
    expect(WAREHOUSE_LOCATION_DIMENSION_REGEX.test("0")).toBe(false)
    expect(WAREHOUSE_LOCATION_DIMENSION_REGEX.test("123456789")).toBe(false)
    expect(WAREHOUSE_LOCATION_WEIGHT_REGEX.test("10.125")).toBe(true)
    expect(WAREHOUSE_LOCATION_WEIGHT_REGEX.test("10.1234")).toBe(false)
    expect(WAREHOUSE_LOCATION_VOLUME_REGEX.test("1.2345")).toBe(true)
    expect(WAREHOUSE_LOCATION_VOLUME_REGEX.test("0.0000")).toBe(false)
  })

  it("error codes are their own i18n keys", () => {
    for (const [key, value] of Object.entries(WarehouseLocationErrorCode))
      expect(value).toBe(key)
  })
})

describe("placement", () => {
  it("allows roots of any type and skipped levels", () => {
    expect(isPlacementAllowed(null, "bin")).toBe(true)
    expect(isPlacementAllowed("zone", "bin")).toBe(true)
  })
  it("rejects equal or lower ranks", () => {
    expect(isPlacementAllowed("bin", "aisle")).toBe(false)
    expect(isPlacementAllowed("level", "shelf")).toBe(false)
    expect(isPlacementAllowed("rack", "rack")).toBe(false)
  })
})

describe("warehouse type rules", () => {
  it("keeps virtual_bin in virtual warehouses only", () => {
    expect(isTypeAllowedInWarehouse("physical", "virtual_bin")).toBe(false)
    expect(isTypeAllowedInWarehouse("virtual", "virtual_bin")).toBe(true)
    expect(isTypeAllowedInWarehouse("virtual", "aisle")).toBe(false)
    expect(isTypeAllowedInWarehouse("virtual", "area")).toBe(true)
    expect(isTypeAllowedInWarehouse("physical", "bin")).toBe(true)
  })

  it("stockable types exclude structural containers", () => {
    expect(isStockableType("bin")).toBe(true)
    expect(isStockableType("zone")).toBe(false)
    expect(isStockableType("rack")).toBe(false)
  })
})

describe("flags", () => {
  it("defaults bins to stockable and follows purpose", () => {
    expect(defaultFlags("bin", "storage")).toEqual({
      isStockable: true,
      isPickable: true,
      isReceivable: true,
    })
    expect(defaultFlags("bin", "quarantine")).toEqual({
      isStockable: true,
      isPickable: false,
      isReceivable: true,
    })
    expect(defaultFlags("aisle", "storage")).toEqual({
      isStockable: false,
      isPickable: false,
      isReceivable: false,
    })
  })
  it("rejects stockable containers and orphan capabilities", () => {
    expect(
      validateFlags("rack", {
        isStockable: true,
        isPickable: false,
        isReceivable: false,
      })
    ).toBe("WAREHOUSE_LOCATION_NOT_STOCKABLE_TYPE")
    expect(
      validateFlags("bin", {
        isStockable: false,
        isPickable: true,
        isReceivable: false,
      })
    ).toBe("WAREHOUSE_LOCATION_FLAGS_INVALID")
  })
  it("lets explicit values override defaults", () => {
    const r = resolveFlags({
      type: "shelf",
      purpose: "storage",
      isStockable: true,
      isPickable: false,
    })
    expect(r).toEqual({
      ok: true,
      flags: { isStockable: true, isPickable: false, isReceivable: true },
    })
  })
})

describe("codes", () => {
  it("builds full codes", () => {
    expect(buildFullCode(null, "A-01")).toBe("A-01")
    expect(buildFullCode("A-01/R-01", "BIN-04")).toBe("A-01/R-01/BIN-04")
  })
  it("suggests the next free code", () => {
    expect(suggestNextCode("BIN-", [], 2)).toBe("BIN-01")
    expect(suggestNextCode("BIN-", ["BIN-01", "bin-07", "BIN-X"], 2)).toBe(
      "BIN-08"
    )
  })
  it("increments suffixes beyond Number.MAX_SAFE_INTEGER losslessly", () => {
    expect(suggestNextCode("BIN-", ["BIN-9007199254740992"], 2)).toBe(
      "BIN-9007199254740993"
    )
  })
  it("never suggests a code violating the code invariants", () => {
    // "-01" fails the code pattern; no valid suggestion exists.
    expect(suggestNextCode("-", [], 2)).toBe("")
    // A 32-digit sibling would yield a 33-character code.
    expect(suggestNextCode("", ["9".repeat(32)], 2)).toBe("")
  })
})

describe("bulk generation", () => {
  const levels = [
    { type: "aisle" as const, prefix: "A-", start: 1, count: 4, pad: 2 },
    { type: "rack" as const, prefix: "R-", start: 1, count: 10, pad: 2 },
    { type: "bin" as const, prefix: "BIN-", start: 1, count: 6, pad: 2 },
  ]
  it("counts the cross-product", () => {
    expect(countBulkNodes(levels)).toBe(4 + 40 + 240)
  })
  it("flags oversized requests", () => {
    expect(
      countBulkNodes([
        { ...levels[0]!, count: 100 },
        { ...levels[1]!, count: 100 },
      ])
    ).toBe(Infinity)
  })
  it("plans parents before children and restarts numbering per parent", () => {
    const plan = planBulkCreate(levels)
    expect(plan).toHaveLength(284)
    expect(plan[0]).toMatchObject({ parentIndex: null, code: "A-01", level: 0 })
    const firstRack = plan[4]!
    expect(firstRack).toMatchObject({ parentIndex: 0, code: "R-01", level: 1 })
    expect(
      plan.every((n) => n.parentIndex === null || n.parentIndex < n.index)
    ).toBe(true)
    expect(
      plan.filter((n) => n.type === "rack" && n.code === "R-01")
    ).toHaveLength(4)
  })
  it("rejects fractional counts in counter and planner alike", () => {
    const fractional = [{ ...levels[0]!, count: 3.5 }]
    expect(countBulkNodes(fractional)).toBe(Infinity)
    expect(planBulkCreate(fractional)).toEqual([])
    expect(countBulkNodes([{ ...levels[0]!, count: 0.5 }])).toBe(Infinity)
  })
  it("never plans a code violating the code invariants", () => {
    // Prefix pattern accepts "-", but "-01" fails the code pattern.
    expect(
      planBulkCreate([{ ...levels[0]!, prefix: "-", count: 1 }])
    ).toEqual([])
    // 24-char prefix + 9-digit suffix exceeds the 32-char code limit.
    expect(
      validateBulkLevelInputs([
        { ...levels[0]!, prefix: "A".repeat(24), start: 999999999, count: 1, pad: 1 },
      ])
    ).toBe(false)
    // Lowercase prefixes normalise like suggestNextCode.
    expect(planBulkCreate([{ ...levels[2]!, prefix: "bin", count: 1 }])[0]?.code).toBe("BIN01")
    expect(validateBulkLevelInputs(levels)).toBe(true)
  })
  it("rejects unsafe-integer starts that would emit duplicate codes", () => {
    const unsafe = [
      { ...levels[0]!, start: 9007199254740992, count: 2 },
    ]
    expect(validateBulkLevelInputs(unsafe)).toBe(false)
    expect(planBulkCreate(unsafe)).toEqual([])
    // A safe start whose last suffix crosses the safe range also fails.
    expect(
      validateBulkLevelInputs([
        { ...levels[0]!, start: Number.MAX_SAFE_INTEGER, count: 2 },
      ])
    ).toBe(false)
    expect(countBulkNodes([{ ...levels[0]!, count: 9007199254740992 }])).toBe(
      Infinity
    )
  })
  it("enforces the bulk caps in the gate, counter and planner alike", () => {
    // Books bulkLevelSchema bounds: start/count <= 5000, levels 1..7.
    const startOver = [{ ...levels[0]!, prefix: "A-", start: 5001, count: 1 }]
    expect(validateBulkLevelInputs(startOver)).toBe(false)
    expect(planBulkCreate(startOver)).toEqual([])
    expect(countBulkNodes(startOver)).toBe(Infinity)
    const countOver = [{ ...levels[0]!, count: 2_000_000 }]
    expect(validateBulkLevelInputs(countOver)).toBe(false)
    expect(planBulkCreate(countOver)).toEqual([])
    expect(countBulkNodes(countOver)).toBe(Infinity)
    const tooManyLevels = Array.from({ length: 8 }, () => ({
      ...levels[0]!,
      count: 1,
    }))
    expect(validateBulkLevelInputs(tooManyLevels)).toBe(false)
    expect(planBulkCreate(tooManyLevels)).toEqual([])
    expect(countBulkNodes(tooManyLevels)).toBe(Infinity)
    expect(validateBulkLevelInputs([])).toBe(false)
    expect(countBulkNodes([])).toBe(Infinity)
    // Total over the cap, each level individually within bounds.
    const totalOver = [
      { ...levels[0]!, count: 100 },
      { ...levels[1]!, count: 100 },
    ]
    expect(validateBulkLevelInputs(totalOver)).toBe(false)
    expect(planBulkCreate(totalOver)).toEqual([])
  })
  it("counter fails closed whenever the planner would plan nothing", () => {
    for (const invalid of [
      [{ ...levels[0]!, prefix: "-", count: 3 }],
      [{ ...levels[0]!, pad: 9, count: 3 }],
      [{ ...levels[0]!, start: -1, count: 3 }],
    ]) {
      expect(planBulkCreate(invalid)).toEqual([])
      expect(countBulkNodes(invalid)).toBe(Infinity)
    }
  })
  it("requires strictly increasing ranks from the parent", () => {
    expect(validateBulkLevels("zone", levels)).toBe(true)
    expect(validateBulkLevels("rack", levels)).toBe(false)
    expect(validateBulkLevels(null, [levels[2]!, levels[0]!])).toBe(false)
  })
})
