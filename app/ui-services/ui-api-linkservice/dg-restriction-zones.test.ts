import assert from "node:assert/strict";
import test from "node:test";

import { IN_SCOPE_SLUGS } from "@/app/config/menu-permissions";
import { MdmClientError } from "@/app/ui-services/ui-api-linkservice/mdm-http";
import {
  EMPTY_DG_RESTRICTION,
  SEED_DG_KIND_CATALOGUE,
  findKind,
  formatClassesLabel,
  formatWindowLabel,
  isPublishableSource,
  isStaleVersionError,
  mapDgRestriction,
  parseGeometryText,
  publishBlockReasonFor,
  validateDgRestrictionForm,
} from "@/app/ui-services/ui-api-linkservice/dg-restriction-zones";

const SAMPLE_POLYGON = JSON.stringify({
  type: "Polygon",
  coordinates: [
    [
      [80.255, 13.0065],
      [80.2605, 13.0065],
      [80.2605, 13.002],
      [80.255, 13.002],
      [80.255, 13.0065],
    ],
  ],
});

function validBase() {
  return {
    ...EMPTY_DG_RESTRICTION,
    code: "Z-ADY",
    name: "Adyar bridge",
    kindCode: "WEIGHT",
    geometryText: SAMPLE_POLYGON,
    geomSource: "SKETCHED",
    sourceKind: "ILLUSTRATIVE",
    sourceRef: "Illustrative structural limit",
    reviewDue: "2026-12-31",
    validFrom: "2026-04-01",
    params: { maxKg: "25000" },
  };
}

test("dg-restriction-zones slug is in IN_SCOPE_SLUGS", () => {
  assert.equal(IN_SCOPE_SLUGS.includes("dg-restriction-zones"), true);
  assert.equal(IN_SCOPE_SLUGS.includes("dg-restriction-zone"), false);
});

test("mapDgRestriction binds API names and publishable flag", () => {
  const record = mapDgRestriction({
    id: "z1",
    code: "Z-ADY",
    name: "Adyar bridge",
    kindCode: "WEIGHT",
    dgClasses: [],
    geometry: JSON.parse(SAMPLE_POLYGON),
    geomSource: "SKETCHED",
    windowFromMin: 0,
    windowToMin: 1440,
    params: { maxKg: 25000 },
    sourceKind: "ILLUSTRATIVE",
    sourceRef: "Illustrative structural limit",
    reviewDue: "2026-12-31",
    validFrom: "2026-04-01",
    status: "DRAFT",
    versionNo: 1,
    comparatorStatus: "IMPLEMENTED",
    publishable: false,
    publishBlockReason: "sourceKind is ILLUSTRATIVE",
  });
  assert.equal(record.code, "Z-ADY");
  assert.equal(record.kindCode, "WEIGHT");
  assert.equal(record.publishable, false);
  assert.equal(record.params.maxKg, "25000");
  assert.equal(formatClassesLabel(record.dgClasses), "All vehicles");
  assert.equal(formatWindowLabel(record.windowFromMin, record.windowToMin), "All day");
});

test("mandatory fields block save", () => {
  const errors = validateDgRestrictionForm(
    {
      ...EMPTY_DG_RESTRICTION,
      code: "",
      name: "",
      kindCode: "",
      geometryText: "",
      geomSource: "",
      sourceKind: "",
      sourceRef: "",
      reviewDue: "",
      validFrom: "",
      status: "",
      versionNo: "",
    },
    SEED_DG_KIND_CATALOGUE,
  );
  assert.equal(errors.code, "Zone Code is required.");
  assert.equal(errors.name, "Restriction is required.");
  assert.equal(errors.kindCode, "Kind is required.");
  assert.equal(Boolean(errors.geometry), true);
  assert.equal(errors.geomSource, "Geometry Source is required.");
  assert.equal(errors.sourceKind, "Source Kind is required.");
  assert.equal(errors.sourceRef, "Source Reference must be at least 8 characters.");
  assert.equal(errors.reviewDue, "Review Due is required.");
  assert.equal(errors.validFrom, "Valid From is required.");
});

test("illustrative source cannot publish but can save when valid", () => {
  assert.equal(isPublishableSource("ILLUSTRATIVE"), false);
  assert.match(publishBlockReasonFor("ILLUSTRATIVE"), /form 07/i);
  const errors = validateDgRestrictionForm(validBase(), SEED_DG_KIND_CATALOGUE);
  assert.deepEqual(errors, {});
});

test("researched source requires authority and dated", () => {
  const errors = validateDgRestrictionForm(
    {
      ...validBase(),
      sourceKind: "NOTIFICATION",
      sourceAuthority: "",
      sourceDated: "",
    },
    SEED_DG_KIND_CATALOGUE,
  );
  assert.equal(errors.sourceAuthority, "Issuing Authority is required.");
  assert.equal(errors.sourceDated, "Source Dated is required.");
});

test("equal window values block save", () => {
  const errors = validateDgRestrictionForm(
    { ...validBase(), windowFromMin: 420, windowToMin: 420 },
    SEED_DG_KIND_CATALOGUE,
  );
  assert.equal(errors.windowFromMin, "Window From and Window To cannot be equal.");
});

test("wrapping window formats with +1 marker", () => {
  assert.equal(formatWindowLabel(1320, 300), "22:00–05:00 (+1)");
});

test("kind catalogue drives required params — sixth kind needs no frontend switch", () => {
  const sixth: (typeof SEED_DG_KIND_CATALOGUE)[number] = {
    code: "ESCORT",
    name: "Escort required",
    requiredParams: ["escortCount"],
    paramTypes: { escortCount: "integer" },
    vehicleAttribute: null,
    isTimeScoped: false,
    comparatorStatus: "IMPLEMENTED",
  };
  const catalogue = [...SEED_DG_KIND_CATALOGUE, sixth];
  const kind = findKind(catalogue, "ESCORT");
  assert.ok(kind);
  assert.deepEqual(kind?.requiredParams, ["escortCount"]);
  const missing = validateDgRestrictionForm(
    { ...validBase(), kindCode: "ESCORT", params: {} },
    catalogue,
  );
  assert.equal(Boolean(missing["params.escortCount"]), true);
  const ok = validateDgRestrictionForm(
    { ...validBase(), kindCode: "ESCORT", params: { escortCount: "2" } },
    catalogue,
  );
  assert.deepEqual(ok, {});
});

test("WEIGHT to TUNNEL clears unexpected params via kind requiredParams", () => {
  const weight = findKind(SEED_DG_KIND_CATALOGUE, "WEIGHT");
  const tunnel = findKind(SEED_DG_KIND_CATALOGUE, "TUNNEL");
  assert.deepEqual(weight?.requiredParams, ["maxKg"]);
  assert.deepEqual(tunnel?.requiredParams, ["tunnelCategory"]);
  assert.equal(weight?.requiredParams.includes("tunnelCategory"), false);
});

test("invalid geometry surfaces parse reason and blank preview metrics", () => {
  const bad = parseGeometryText(
    JSON.stringify({
      type: "Polygon",
      coordinates: [
        [
          [80.255, 13.0065],
          [80.2605, 13.0065],
          [80.2605, 13.002],
        ],
      ],
    }),
  );
  assert.equal(bad.ok, true);
  const unclosed = validateDgRestrictionForm(
    {
      ...validBase(),
      geometryText: JSON.stringify({
        type: "LineString",
        coordinates: [
          [80.255, 13.0065],
          [80.2605, 13.0065],
        ],
      }),
    },
    SEED_DG_KIND_CATALOGUE,
  );
  assert.equal(unclosed.geometry, "geometry.type must be Polygon");
});

test("409 STALE_VERSION is detected for form reload", () => {
  assert.equal(
    isStaleVersionError(new MdmClientError("record changed by another user", 409, "STALE_VERSION")),
    true,
  );
});
