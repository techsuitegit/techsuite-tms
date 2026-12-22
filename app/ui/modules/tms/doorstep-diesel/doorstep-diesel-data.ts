export const DOORSTEP_DIESEL_COLUMNS = [
  { key: "vehicle", label: "Vehicle" },
  { key: "compartments", label: "Compartments" },
  { key: "dispensing", label: "Dispensing" },
  { key: "meterStamping", label: "Meter stamping" },
  { key: "pesoLicence", label: "PESO licence" },
  { key: "gps", label: "GPS" },
  { key: "driver", label: "Driver" },
  { key: "compartmentCalibration", label: "Compartment calibration" },
] as const;

export type DoorstepDieselRecord = {
  id: string;
  vehicle: string;
  compartments: string;
  dispensing: string;
  meterStamping: string;
  pesoLicence: string;
  gps: string;
  driver: string;
  compartmentCalibration: string;
  status: string;
};

export function doorstepCellValue(
  row: DoorstepDieselRecord,
  key: (typeof DOORSTEP_DIESEL_COLUMNS)[number]["key"],
) {
  return row[key] || "—";
}
