import assert from "node:assert/strict";
import test from "node:test";

import { IN_SCOPE_SLUGS } from "@/app/config/menu-permissions";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import {
  EMPTY_ZONE,
  isStaleVersionError,
  mapZone,
  validateZoneForm,
} from "@/app/ui-services/ui-api-linkservice/zones";

test("zones slug is in IN_SCOPE_SLUGS", () => {
  assert.equal(IN_SCOPE_SLUGS.includes("zones"), true);
  assert.equal(IN_SCOPE_SLUGS.includes("not-a-master"), false);
});

test("mapZone binds API names rather than database columns", () => {
  const record = mapZone({
    id: "zone-1",
    code: "Z-SOUTH",
    name: "South Zone",
    description: "Geographical grouping of divisions.",
    validFrom: "2026-04-01T00:00:00.000Z",
    validTo: null,
    reason: "New record",
    changeNote: "note",
    status: "PUBLISHED",
    versionNo: 2,
    externalId: null,
    updatedAt: "2026-04-02T12:00:00.000Z",
  });
  assert.equal(record.code, "Z-SOUTH");
  assert.equal(record.name, "South Zone");
  assert.equal(record.description, "Geographical grouping of divisions.");
  assert.equal(record.validFrom, "2026-04-01");
  assert.equal(record.validTo, "");
  assert.equal(record.updatedAt, "2026-04-02");
  assert.equal(record.versionNo, "2");
});

test("mandatory fields block save", () => {
  const errors = validateZoneForm({ ...EMPTY_ZONE, validFrom: "", reason: "", status: "", versionNo: "" });
  assert.equal(errors.code, "Zone Code is required.");
  assert.equal(errors.name, "Zone Name is required.");
  assert.equal(errors.validFrom, "Valid From is required.");
  assert.equal(errors.reason, "Reason for Change is required.");
  assert.equal(errors.status, "Status is required.");
  assert.equal(errors.versionNo, "Version No. is required.");
});

test("zone code must be unique uppercase pattern", () => {
  const errors = validateZoneForm({ ...EMPTY_ZONE, code: "south zone", name: "South" });
  assert.equal(Boolean(errors.code), true);
  const ok = validateZoneForm({ ...EMPTY_ZONE, code: "Z-SOUTH", name: "South Zone" });
  assert.deepEqual(ok, {});
});

test("409 STALE_VERSION is detected for form reload", () => {
  assert.equal(isStaleVersionError(new MdmClientError("record changed by another user", 409, "STALE_VERSION")), true);
  assert.equal(isStaleVersionError(new MdmClientError("forbidden", 403)), false);
});
