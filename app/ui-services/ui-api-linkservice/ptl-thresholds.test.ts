import assert from "node:assert/strict";
import test from "node:test";

import { IN_SCOPE_SLUGS } from "@/app/config/menu-permissions";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import {
  EMPTY_PTL_THRESHOLD,
  PTL_BELOW_ACTIONS,
  PTL_BELOW_ACTION_LABELS,
  isStaleVersionError,
  mapPtlThreshold,
  parseMinLoadPct,
  validatePtlThresholdForm,
} from "@/app/ui-services/ui-api-linkservice/ptl-thresholds";

test("ptl-thresholds slug is in IN_SCOPE_SLUGS", () => {
  assert.equal(IN_SCOPE_SLUGS.includes("ptl-thresholds"), true);
  assert.equal(IN_SCOPE_SLUGS.includes("ptl-load-threshold"), false);
  assert.equal(IN_SCOPE_SLUGS.includes("not-a-master"), false);
});

test("mapPtlThreshold binds API names rather than database columns", () => {
  const record = mapPtlThreshold({
    id: "ptl-1",
    code: "PTL-LPG",
    vehicleClass: "BOBTAIL_LPG",
    minLoadPct: 85,
    belowAction: "WARN_REASON",
    urgentExempt: true,
    overrideRole: "PLANNER",
    validFrom: "2026-04-01T00:00:00.000Z",
    validTo: null,
    reason: "New record",
    changeNote: "note",
    status: "DRAFT",
    versionNo: 1,
    externalId: null,
    updatedAt: "2026-04-02T12:00:00.000Z",
  });
  assert.equal(record.code, "PTL-LPG");
  assert.equal(record.vehicleClass, "BOBTAIL_LPG");
  assert.equal(record.minLoadPct, "85");
  assert.equal(record.belowAction, "WARN_REASON");
  assert.equal(record.urgentExempt, true);
  assert.equal(record.validFrom, "2026-04-01");
  assert.equal(record.validTo, "");
  assert.equal(record.updatedAt, "2026-04-02");
  assert.equal(record.versionNo, "1");
});

test("mandatory fields block save", () => {
  const errors = validatePtlThresholdForm({
    ...EMPTY_PTL_THRESHOLD,
    code: "",
    minLoadPct: "",
    belowAction: "",
    overrideRole: "",
    validFrom: "",
    reason: "",
    status: "",
    versionNo: "",
  });
  assert.equal(errors.code, "Rule Code is required.");
  assert.equal(errors.minLoadPct, "Minimum Load % must be a number from 1 to 100.");
  assert.equal(errors.belowAction, "Below threshold action is required.");
  assert.equal(errors.overrideRole, "Override authority is required.");
  assert.equal(errors.validFrom, "Valid From is required.");
  assert.equal(errors.reason, "Reason for Change is required.");
  assert.equal(errors.status, "Status is required.");
  assert.equal(errors.versionNo, "Version No. is required.");
});

test("minimum load percent is 1 to 100", () => {
  assert.equal(parseMinLoadPct("0"), null);
  assert.equal(parseMinLoadPct("101"), null);
  assert.equal(parseMinLoadPct("85"), 85);
  const ok = validatePtlThresholdForm({
    ...EMPTY_PTL_THRESHOLD,
    code: "PTL-LPG",
    minLoadPct: "85",
  });
  assert.deepEqual(ok, {});
});

test("ALLOW_SILENT is not offered in UI below-action options", () => {
  assert.equal(PTL_BELOW_ACTIONS.includes("ALLOW_SILENT" as never), false);
  assert.deepEqual([...PTL_BELOW_ACTIONS], ["WARN_REASON", "BLOCK_UNLESS_URGENT", "BLOCK"]);
  assert.equal(PTL_BELOW_ACTION_LABELS.WARN_REASON, "Warn and require reason");
  assert.equal(PTL_BELOW_ACTION_LABELS.BLOCK_UNLESS_URGENT, "Block unless urgent");
  assert.equal(PTL_BELOW_ACTION_LABELS.BLOCK, "Block — no exception");
});

test("409 STALE_VERSION is detected for form reload", () => {
  assert.equal(
    isStaleVersionError(new MdmClientError("record changed by another user", 409, "STALE_VERSION")),
    true,
  );
  assert.equal(isStaleVersionError(new MdmClientError("forbidden", 403)), false);
});
