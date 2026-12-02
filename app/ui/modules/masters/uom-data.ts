export type UomRecord = {
  id: string;
  code: string;
  name: string;
  isBase: "Yes" | "No";
  factorToBase: string;
  decimalPlaces: string;
  rounding: string;
  dimensions: string;
  validFrom: string;
  validTo: string;
  reason: string;
  changeNote: string;
  status: "Active" | "Inactive";
  versionNo: string;
  externalId: string;
};

export const EMPTY_UOM: Omit<UomRecord, "id"> = {
  code: "",
  name: "",
  isBase: "No",
  factorToBase: "1",
  decimalPlaces: "0",
  rounding: "HALF_UP",
  dimensions: "",
  validFrom: "",
  validTo: "",
  reason: "",
  changeNote: "",
  status: "Active",
  versionNo: "1",
  externalId: "",
};

export const UOM_COLUMNS = [
  { key: "code", label: "code" },
  { key: "name", label: "name" },
  { key: "isBase", label: "isBase" },
  { key: "factorToBase", label: "factorToBase" },
  { key: "decimalPlaces", label: "decimalPlaces" },
  { key: "rounding", label: "rounding" },
  { key: "dimensions", label: "dimensions" },
  { key: "validFrom", label: "validFrom" },
  { key: "validTo", label: "validTo" },
  { key: "reason", label: "reason" },
  { key: "changeNote", label: "changeNote" },
  { key: "status", label: "status" },
  { key: "versionNo", label: "versionNo" },
  { key: "externalId", label: "externalId" },
] as const;

export const DUMMY_UOMS: UomRecord[] = [
  {
    id: "uom-l",
    code: "L",
    name: "Litre",
    isBase: "Yes",
    factorToBase: "1",
    decimalPlaces: "2",
    rounding: "HALF_UP",
    dimensions: "VOLUME",
    validFrom: "2026-01-01",
    validTo: "",
    reason: "New record",
    changeNote: "Base volume unit",
    status: "Active",
    versionNo: "1",
    externalId: "EXT-UOM-L",
  },
  {
    id: "uom-kl",
    code: "KL",
    name: "Kilolitre",
    isBase: "No",
    factorToBase: "1000",
    decimalPlaces: "3",
    rounding: "HALF_UP",
    dimensions: "VOLUME",
    validFrom: "2026-01-01",
    validTo: "",
    reason: "New record",
    changeNote: "",
    status: "Active",
    versionNo: "1",
    externalId: "EXT-UOM-KL",
  },
  {
    id: "uom-kg",
    code: "KG",
    name: "Kilogram",
    isBase: "Yes",
    factorToBase: "1",
    decimalPlaces: "2",
    rounding: "COMMERCIAL",
    dimensions: "MASS",
    validFrom: "2026-01-01",
    validTo: "",
    reason: "New record",
    changeNote: "",
    status: "Inactive",
    versionNo: "2",
    externalId: "EXT-UOM-KG",
  },
];

export const UOM_ROUNDINGS = ["HALF_UP", "DOWN", "COMMERCIAL"] as const;
export const UOM_DIMENSIONS = ["", "VOLUME", "MASS", "COUNT", "TIME"] as const;
export const CHANGE_REASONS = ["Correction", "New record", "Regulatory update", "Commercial change"] as const;
