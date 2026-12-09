import assert from "node:assert/strict";
import test from "node:test";

import { IN_SCOPE_SLUGS } from "@/app/config/menu-permissions";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import {
  EMPTY_DIVISION,
  isStaleVersionError,
  mapDivision,
  validateDivisionForm,
} from "@/app/ui-services/ui-api-linkservice/divisions";

test("divisions slug is in IN_SCOPE_SLUGS", () => {
  assert.equal(IN_SCOPE_SLUGS.includes("divisions"), true);
  assert.equal(IN_SCOPE_SLUGS.includes("division"), false);
  assert.equal(IN_SCOPE_SLUGS.includes("not-a-master"), false);
});

test("mapDivision binds API names rather than database columns", () => {
  const record = mapDivision({
    id: "div-1",
    code: "DIV-CHE",
    name: "Chennai Division",
    legalEntityId: "33333333-3333-4333-8333-333333333333",
    zoneId: "zone-south",
    searchTerm1: "CHENNAI",
    postalCode: "600001",
    city: "Chennai",
    country: "IN",
    region: "Tamil Nadu",
    timeZone: "Asia/Kolkata",
    standardMethod: "Road",
    validFrom: "2026-04-01T00:00:00.000Z",
    validTo: null,
    reason: "New record",
    changeNote: "note",
    status: "DRAFT",
    versionNo: 1,
    externalId: null,
    updatedAt: "2026-04-02T12:00:00.000Z",
  });
  assert.equal(record.code, "DIV-CHE");
  assert.equal(record.legalEntityId, "33333333-3333-4333-8333-333333333333");
  assert.equal(record.zoneId, "zone-south");
  assert.equal(record.postalCode, "600001");
  assert.equal(record.validFrom, "2026-04-01");
  assert.equal(record.validTo, "");
  assert.equal(record.updatedAt, "2026-04-02");
  assert.equal(record.versionNo, "1");
});

test("mandatory fields block save", () => {
  const errors = validateDivisionForm({
    ...EMPTY_DIVISION,
    code: "",
    name: "",
    legalEntityId: "",
    zoneId: "",
    postalCode: "",
    city: "",
    country: "",
    timeZone: "",
    validFrom: "",
    reason: "",
    status: "",
    versionNo: "",
  });
  assert.equal(errors.code, "Division Code is required.");
  assert.equal(errors.name, "Division Name is required.");
  assert.equal(errors.legalEntityId, "Legal Entity is required.");
  assert.equal(errors.zoneId, "Zone is required.");
  assert.equal(errors.postalCode, "Postal Code is required.");
  assert.equal(errors.city, "City is required.");
  assert.equal(errors.country, "Country / Region is required.");
  assert.equal(errors.timeZone, "Time Zone is required.");
  assert.equal(errors.validFrom, "Valid From is required.");
  assert.equal(errors.reason, "Reason for Change is required.");
  assert.equal(errors.status, "Status is required.");
  assert.equal(errors.versionNo, "Version No. is required.");
});

test("valid division form passes", () => {
  const ok = validateDivisionForm({
    ...EMPTY_DIVISION,
    code: "DIV-CHE",
    name: "Chennai Division",
    legalEntityId: "33333333-3333-4333-8333-333333333333",
    zoneId: "zone-south",
    postalCode: "600001",
    city: "Chennai",
    country: "IN",
    timeZone: "Asia/Kolkata",
  });
  assert.deepEqual(ok, {});
});

test("invalid email and phone are blocked", () => {
  const errors = validateDivisionForm({
    ...EMPTY_DIVISION,
    code: "DIV-CHE",
    name: "Chennai Division",
    legalEntityId: "33333333-3333-4333-8333-333333333333",
    zoneId: "zone-south",
    postalCode: "600001",
    city: "Chennai",
    country: "IN",
    timeZone: "Asia/Kolkata",
    email: "not-an-email",
    telephone: "123",
  });
  assert.equal(errors.email, "E-Mail is invalid.");
  assert.equal(errors.telephone, "telephone is invalid.");
});

test("409 STALE_VERSION is detected for form reload", () => {
  assert.equal(
    isStaleVersionError(new MdmClientError("record changed by another user", 409, "STALE_VERSION")),
    true,
  );
  assert.equal(isStaleVersionError(new MdmClientError("forbidden", 403)), false);
});
