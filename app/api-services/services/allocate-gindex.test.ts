import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { BRANCH_INDEX } from "./allocate-gindex";

describe("allocate-gindex", () => {
  it("exports shared branch index codes", () => {
    assert.equal(BRANCH_INDEX.VERSION, "BVER");
    assert.equal(BRANCH_INDEX.AUDIT, "BAUD");
    assert.equal(BRANCH_INDEX.QUAL_RUN, "QRUN");
    assert.equal(BRANCH_INDEX.RANK_RUN, "RRUN");
    assert.equal(BRANCH_INDEX.RANK_SCORE, "ORS");
    assert.equal(BRANCH_INDEX.PRICING_RULE_CONDITION, "PRCN");
  });
});
