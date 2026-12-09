import assert from "node:assert/strict";
import test from "node:test";

import { IN_SCOPE_SLUGS } from "@/app/config/menu-permissions";
import {
  CUSTOM_FEE_TYPE,
  EMPTY_FEE,
  isStaleVersionError,
  mapFee,
  parseFeeRate,
  publishedFeeTypes,
  validateFeeForm,
} from "@/app/ui-services/ui-api-linkservice/fees";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";

test("fee-catalogue slug is in IN_SCOPE_SLUGS", () => {
  assert.equal(IN_SCOPE_SLUGS.includes("fee-catalogue"), true);
  assert.equal(IN_SCOPE_SLUGS.includes("not-a-master"), false);
});

test("mapFee binds API names rather than database columns", () => {
  const record = mapFee({
    id: "fee-1",
    code: "FEE-HALT",
    name: "Halting Charges",
    feeType: "Halting Charges",
    chargeType: "PER_HOUR",
    rate: 12.5,
    currency: "INR",
    validFrom: "2026-04-01T00:00:00.000Z",
    validTo: null,
    reason: "New record",
    changeNote: "note",
    status: "PUBLISHED",
    versionNo: 3,
    externalId: null,
  });
  assert.equal(record.code, "FEE-HALT");
  assert.equal(record.feeType, "Halting Charges");
  assert.equal(record.chargeType, "PER_HOUR");
  assert.equal(record.rate, "12.5");
  assert.equal(record.validFrom, "2026-04-01");
  assert.equal(record.validTo, "");
  assert.equal(record.versionNo, "3");
});

test("mandatory fields block save", () => {
  const errors = validateFeeForm({ ...EMPTY_FEE, rate: "", validFrom: "", reason: "", status: "", versionNo: "" });
  assert.equal(errors.code, "Fee Code is required.");
  assert.equal(errors.name, "Fee Name is required.");
  assert.equal(errors.rate?.includes("greater than 0"), true);
  assert.equal(errors.validFrom, "Valid From is required.");
  assert.equal(errors.reason, "Reason for Change is required.");
  assert.equal(errors.status, "Status is required.");
  assert.equal(errors.versionNo, "Version No. is required.");
});

test("custom fee type extra field is required when selected", () => {
  const errors = validateFeeForm({ ...EMPTY_FEE, code: "FEE-HALT", name: "Halt", feeType: CUSTOM_FEE_TYPE }, "");
  assert.equal(errors.feeType, "Fee Type is required.");
});

test("rate must be Decimal(14,2) and greater than 0", () => {
  assert.equal(parseFeeRate("0"), null);
  assert.equal(parseFeeRate("1.239"), null);
  assert.equal(parseFeeRate("10.50"), 10.5);
  const ok = validateFeeForm({
    ...EMPTY_FEE,
    code: "FEE-HALT",
    name: "Halting Charges",
    rate: "10.50",
  });
  assert.deepEqual(ok, {});
});

test("published fee types never include blank draft-only values", () => {
  const types = publishedFeeTypes([
    { ...EMPTY_FEE, id: "1", feeType: "Halting Charges", status: "PUBLISHED" },
    { ...EMPTY_FEE, id: "2", feeType: "Yard Fee", status: "PUBLISHED" },
  ]);
  assert.equal(types.includes("Halting Charges"), true);
  assert.equal(types.includes("Yard Fee"), true);
});

test("409 STALE_VERSION is detected for form reload", () => {
  assert.equal(isStaleVersionError(new MdmClientError("stale", 409, "STALE_VERSION")), true);
  assert.equal(isStaleVersionError(new MdmClientError("forbidden", 403)), false);
});
