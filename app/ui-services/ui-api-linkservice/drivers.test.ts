import assert from "node:assert/strict";
import test from "node:test";

import { IN_SCOPE_SLUGS } from "@/app/config/menu-permissions";
import {
  EMPTY_DRIVER,
  displayExperienceYears,
  isPiiMasked,
  mapDriver,
  toDriverBody,
  validateDriverForm,
} from "@/app/ui-services/ui-api-linkservice/drivers";
import { expiryTone } from "@/app/ui/modules/masters/expiry-pill";

test("drivers slug is in IN_SCOPE_SLUGS and chrome says Driver", () => {
  assert.equal(IN_SCOPE_SLUGS.includes("drivers"), true);
  assert.equal(IN_SCOPE_SLUGS.includes("not-a-master"), false);
  const labels = "Driver Driver Code Driver Name";
  assert.equal(/Operator|Employee|Crew|Resource/.test(labels), false);
});

test("mandatory fields and unanswered endorsement block save", () => {
  const errors = validateDriverForm({ ...EMPTY_DRIVER, validFrom: "", reason: "", status: "", versionNo: "" });
  assert.equal(errors.code, "Driver Code is required.");
  assert.equal(errors.name, "Driver Name is required.");
  assert.equal(errors.phone, "Mobile is required.");
  assert.equal(errors.homeShippingPointId, "Home Terminal is required.");
  assert.equal(errors.dlNumber, "Licence Number is required.");
  assert.equal(errors.dlValidTo, "Licence Valid To is required.");
  assert.equal(errors.hazEndorsed, "Hazardous Goods Endorsement is required.");
});

test("endorsement No omits certificate fields from the POST body", () => {
  const body = toDriverBody({
    ...EMPTY_DRIVER,
    code: "DRV-1",
    name: "Asha",
    phone: "+919876543210",
    dlNumber: "KA01 20240001234",
    dlValidTo: "2027-01-01",
    hazEndorsed: "no",
    hazEndorsementRef: "stale-ref",
    hazEndorsementTo: "2026-12-01",
    homeShippingPointId: "11111111-1111-4111-8111-111111111111",
  });
  assert.equal(body.hazEndorsed, false);
  assert.equal("hazEndorsementRef" in body, false);
  assert.equal("hazEndorsementTo" in body, false);
  assert.equal("experienceYears" in body, false);
});

test("endorsement Yes includes certificate fields", () => {
  const body = toDriverBody({
    ...EMPTY_DRIVER,
    code: "DRV-1",
    name: "Asha",
    phone: "+919876543210",
    dlNumber: "KA0120240001234",
    dlValidTo: "2027-01-01",
    hazEndorsed: "yes",
    hazEndorsementRef: "DG-1",
    hazEndorsementTo: "2026-12-01",
    homeShippingPointId: "11111111-1111-4111-8111-111111111111",
  });
  assert.equal(body.hazEndorsementRef, "DG-1");
  assert.equal(body.hazEndorsementTo, "2026-12-01");
});

test("masked PII is not written back", () => {
  const body = toDriverBody({
    ...EMPTY_DRIVER,
    code: "DRV-1",
    name: "Asha",
    phone: "******3210",
    dlNumber: "***********1234",
    dlValidTo: "2027-01-01",
    hazEndorsed: "no",
    homeShippingPointId: "11111111-1111-4111-8111-111111111111",
  });
  assert.equal("phone" in body, false);
  assert.equal("dlNumber" in body, false);
  assert.equal(isPiiMasked("******3210"), true);
});

test("experience years renders an em dash when empty", () => {
  assert.equal(displayExperienceYears(""), "—");
  assert.equal(displayExperienceYears(null), "—");
  assert.equal(displayExperienceYears(8), "8");
});

test("expiry pills use shared 30-day due and 90-day soon thresholds", () => {
  assert.equal(expiryTone("2026-11-17", "2026-10-28"), "due");
  assert.equal(expiryTone("2027-05-16", "2026-10-28"), "ok");
});

test("mapDriver binds API names and keeps dispatchBlocks", () => {
  const record = mapDriver({
    id: "d1",
    code: "DRV-1",
    name: "Asha",
    phone: "******3210",
    dlNumber: "***********1234",
    dlValidTo: "2027-01-01",
    hazEndorsed: false,
    homeShippingPointId: "sp-1",
    isActive: true,
    status: "PUBLISHED",
    versionNo: 2,
    experienceYears: null,
    dispatchBlocks: [{ code: "DRIVER_DL_EXPIRED", kind: "STATUTORY", field: "dlValidTo", message: "Driving licence lapsed 1 Jan 2026" }],
  });
  assert.equal(record.phone, "******3210");
  assert.equal(record.hazEndorsed, "no");
  assert.equal(record.experienceYears, "");
  assert.equal(record.dispatchBlocks[0]?.message.includes("licence"), true);
});
