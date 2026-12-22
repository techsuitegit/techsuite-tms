import type { DoorstepDieselRecord } from "@/app/ui/modules/tms/doorstep-diesel/doorstep-diesel-data";
import { listDrivers } from "@/app/ui-services/ui-api-linkservice/drivers";
import { listMaterials } from "@/app/ui-services/ui-api-linkservice/materials";
import {
  apiUrl,
  asRecord,
  dateValue,
  listItems,
  requestMdm,
  textValue,
} from "@/app/ui-services/ui-api-linkservice/mdm-http";

const VEHICLES_URL = apiUrl("v1/mdm/vehicles");

function compartmentLabel(
  value: unknown,
  materialById: Map<string, string>,
) {
  if (!Array.isArray(value) || value.length === 0) return "";
  const parts = value
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) => {
      const material = materialById.get(textValue(item.materialId)) || textValue(item.materialId);
      const volume = textValue(item.volume);
      return [material, volume].filter(Boolean).join(" ");
    })
    .filter(Boolean);
  if (!parts.length) return String(value.length);
  return `${parts.length} · ${parts.join(", ")}`;
}

function mapDoorstepVehicle(
  item: Record<string, unknown>,
  materialById: Map<string, string>,
  driverById: Map<string, string>,
): DoorstepDieselRecord {
  const driverId = textValue(item.defaultDriverId) || textValue(item.driverId);
  return {
    id: textValue(item.id),
    vehicle: textValue(item.plate) || textValue(item.code),
    compartments: compartmentLabel(item.compartments, materialById),
    dispensing: textValue(item.dispensing) || textValue(item.dispensingStatus),
    meterStamping: textValue(item.meterStamping) || textValue(item.meterStamp) || dateValue(item.meterStampingDate),
    pesoLicence: dateValue(item.permitExpiry) || textValue(item.permitNo),
    gps: textValue(item.gpsDeviceId) || textValue(item.gps),
    driver:
      textValue(item.driverName) ||
      driverById.get(driverId) ||
      textValue(item.driverCode) ||
      driverId,
    compartmentCalibration:
      textValue(item.compartmentCalibration) || dateValue(item.calibrationDate) || textValue(item.calibration),
    status: textValue(item.status) || "PUBLISHED",
  };
}

function isDoorstepVehicle(item: Record<string, unknown>) {
  const hazmat = textValue(item.hazmatClass).toUpperCase();
  const vehicleClass = textValue(item.vehicleClass).toUpperCase();
  return (
    hazmat === "CLASS_3" ||
    hazmat === "3" ||
    vehicleClass === "BOBTAIL_REFINED" ||
    vehicleClass === "TANK_TRAILER"
  );
}

export async function listDoorstepDiesel(token: string): Promise<DoorstepDieselRecord[]> {
  const parsed = await requestMdm(
    token,
    `${VEHICLES_URL}?page=1&pageSize=100&sort=code`,
    { method: "GET" },
    "Unable to load doorstep diesel vehicles.",
    "Unable to reach the vehicle service.",
  );
  const [materials, drivers] = await Promise.all([
    listMaterials(token).catch(() => []),
    listDrivers(token).catch(() => []),
  ]);
  const materialById = new Map(materials.map((item) => [item.id, item.code || item.name]));
  const driverById = new Map(drivers.map((item) => [item.id, item.name || item.code]));
  const items = listItems(parsed);
  const diesel = items.filter(isDoorstepVehicle);
  return (diesel.length ? diesel : items)
    .map((item) => mapDoorstepVehicle(item, materialById, driverById))
    .filter((item) => item.id);
}
