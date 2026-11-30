import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { BLOCK, StatutoryBlock, basisFor, blockCodes, raiseStatutory } from "./governance-blocks";
import { bandFor, needsCountersign, registryMismatch, reviewDate, validateRaiseText } from "./governance-rules";

describe("G1 block registry", () => {
  it("raiseStatutory accepts exactly two parameters", () => {
    assert.equal(raiseStatutory.length, 2);
    assert.equal(StatutoryBlock.length, 3);
  });

  it("refuses a statutory block with the registered basis and no override slot", () => {
    assert.throws(
      () => raiseStatutory(BLOCK.VEHICLE_FITNESS_EXPIRED, { plate: "TN 20 AK 5517" }),
      (error: unknown) => {
        assert.ok(error instanceof StatutoryBlock);
        assert.equal(error.code, "VEHICLE_FITNESS_EXPIRED");
        assert.equal(error.basis, basisFor("VEHICLE_FITNESS_EXPIRED"));
        assert.equal(Object.hasOwn(error, "force"), false);
        return true;
      },
    );
  });

  it("keeps the enum and a published registry in agreement", () => {
    assert.deepEqual(registryMismatch(blockCodes(), blockCodes()), []);
    assert.match(registryMismatch(["VEHICLE_FITNESS_EXPIRED"], blockCodes()).join(" "), /enum without row/);
    assert.match(registryMismatch([...blockCodes(), "MADE_UP"], blockCodes()).join(" "), /row without enum/);
  });

  it("requires a second signature unless the raiser can approve and the block does not force one", () => {
    assert.equal(needsCountersign(false, false), true);
    assert.equal(needsCountersign(true, false), false);
    assert.equal(needsCountersign(true, true), true);
  });

  it("reports every short field together and refuses a late review date", () => {
    const errors = validateRaiseText({ grounds: "short", reference: "x", what: "too short", pattern: null });
    assert.deepEqual(errors.map((error) => error.code), ["GROUNDS_TOO_SHORT", "REFERENCE_REQUIRED", "WHAT_TOO_SHORT"]);
    const late = reviewDate("2026-11-30", "2027-02-01", 30);
    assert.ok("error" in late && late.error.code === "REVIEW_TOO_LATE");
  });

  it("bands an expiry from that obligation's own windows", () => {
    assert.equal(bandFor(-1, 30, 7), "EXPIRED");
    assert.equal(bandFor(3, 30, 7), "ESCALATION");
    assert.equal(bandFor(12, 30, 7), "WARNING");
    assert.equal(bandFor(40, 30, 7), "CLEAR");
  });
});
