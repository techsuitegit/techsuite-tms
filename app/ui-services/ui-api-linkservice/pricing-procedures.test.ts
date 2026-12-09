import assert from "node:assert/strict";
import test from "node:test";

import { IN_SCOPE_SLUGS } from "@/app/config/menu-permissions";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import {
  DEFAULT_ACCESS_SEQUENCE,
  EMPTY_CONDITION,
  EMPTY_PRICING_PROCEDURE,
  EMPTY_PRICING_RULE,
  TRUCK_TYPES,
  isStaleVersionError,
  mapPricingProcedure,
  validatePricingProcedureForm,
} from "@/app/ui-services/ui-api-linkservice/pricing-procedures";

test("pricing-procedures slug is in IN_SCOPE_SLUGS", () => {
  assert.equal(IN_SCOPE_SLUGS.includes("pricing-procedures"), true);
  assert.equal(IN_SCOPE_SLUGS.includes("pricing-procedure"), false);
  assert.equal(IN_SCOPE_SLUGS.includes("not-a-master"), false);
});

test("mapPricingProcedure binds API names rather than database columns", () => {
  const record = mapPricingProcedure({
    id: "pp-1",
    code: "PP-ROAD-01",
    name: "Road Access",
    accessSequence: DEFAULT_ACCESS_SEQUENCE,
    active: true,
    rules: [
      {
        code: "R1",
        priority: 10,
        join: "AND",
        amount: 125.5,
        conditions: [{ variable: "TRUCK_TYPE", operator: "EQ", value: "BOBTAIL_LPG" }],
      },
    ],
    validFrom: "2026-04-01T00:00:00.000Z",
    validTo: null,
    reason: "New record",
    changeNote: "note",
    status: "DRAFT",
    versionNo: 1,
    externalId: null,
  });
  assert.equal(record.code, "PP-ROAD-01");
  assert.equal(record.accessSequence, DEFAULT_ACCESS_SEQUENCE);
  assert.equal(record.active, true);
  assert.equal(record.validFrom, "2026-04-01");
  assert.equal(record.validTo, "");
  assert.equal(record.versionNo, "1");
  assert.equal(record.rules[0]?.amount, "125.5");
  assert.equal(record.rules[0]?.conditions[0]?.variable, "TRUCK_TYPE");
});

test("mandatory fields block save", () => {
  const errors = validatePricingProcedureForm({
    ...EMPTY_PRICING_PROCEDURE,
    code: "",
    name: "",
    accessSequence: "",
    validFrom: "",
    reason: "",
    status: "",
    versionNo: "",
    rules: [],
  });
  assert.equal(errors.code, "Procedure Code is required.");
  assert.equal(errors.name, "Procedure Name is required.");
  assert.equal(errors.accessSequence, "Access Sequence is required.");
  assert.equal(errors.validFrom, "Valid From is required.");
  assert.equal(errors.reason, "Reason for Change is required.");
  assert.equal(errors.status, "Status is required.");
  assert.equal(errors.versionNo, "Version No. is required.");
  assert.equal(errors.rules, "Add at least one rule.");
});

test("NULL operator hides condition value requirement", () => {
  const errors = validatePricingProcedureForm({
    ...EMPTY_PRICING_PROCEDURE,
    code: "PP-ROAD-01",
    name: "Road Access",
    rules: [
      {
        ...EMPTY_PRICING_RULE,
        amount: "10",
        conditions: [{ variable: "CUSTOMER_NAME", operator: "NULL", value: "" }],
      },
    ],
  });
  assert.deepEqual(errors, {});
});

test("condition value is required unless operator is NULL", () => {
  const errors = validatePricingProcedureForm({
    ...EMPTY_PRICING_PROCEDURE,
    code: "PP-ROAD-01",
    name: "Road Access",
    rules: [
      {
        ...EMPTY_PRICING_RULE,
        amount: "10",
        conditions: [{ ...EMPTY_CONDITION, value: "" }],
      },
    ],
  });
  assert.equal(errors["rules.0.conditions.0.value"], "Condition value is required unless operator is NULL.");
});

test("truck type enum matches vehicle class values", () => {
  assert.deepEqual([...TRUCK_TYPES], [
    "BOBTAIL_LPG",
    "BOBTAIL_REFINED",
    "TRANSPORT_TRACTOR",
    "TANK_TRAILER",
    "CYLINDER_TRUCK",
  ]);
});

test("rule codes must be unique per procedure", () => {
  const errors = validatePricingProcedureForm({
    ...EMPTY_PRICING_PROCEDURE,
    code: "PP-ROAD-01",
    name: "Road Access",
    rules: [
      { ...EMPTY_PRICING_RULE, code: "R1", amount: "10", conditions: [{ ...EMPTY_CONDITION }] },
      { ...EMPTY_PRICING_RULE, code: "r1", amount: "20", conditions: [{ ...EMPTY_CONDITION }] },
    ],
  });
  assert.equal(errors["rules.1.code"], "Rule code must be unique per procedure.");
});

test("409 STALE_VERSION is detected for form reload", () => {
  assert.equal(
    isStaleVersionError(new MdmClientError("record changed by another user", 409, "STALE_VERSION")),
    true,
  );
  assert.equal(isStaleVersionError(new MdmClientError("forbidden", 403)), false);
});
