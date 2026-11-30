"use client";

import { useEffect, useState } from "react";

import { DUMMY_COST_CENTERS, type CostCenterRecord } from "@/app/ui/modules/masters/cost-center-data";
import { DUMMY_CYLINDERS, type CylinderRecord } from "@/app/ui/modules/masters/cylinder-data";
import { createDummyRecordStore } from "@/app/ui/modules/masters/dummy-record-store";
import { DUMMY_HAULIERS, type HaulierRecord } from "@/app/ui/modules/masters/haulier-data";
import { DUMMY_MATERIALS, type MaterialRecord } from "@/app/ui/modules/masters/material-data";
import { DUMMY_STORAGE_TANKS, type StorageTankRecord } from "@/app/ui/modules/masters/storage-tank-data";
import { DUMMY_TELEMETRY, type TelemetryRecord } from "@/app/ui/modules/masters/telemetry-data";
import { DUMMY_TRUCKS, type TruckRecord } from "@/app/ui/modules/masters/truck-data";
import { DUMMY_VENDORS, type VendorRecord } from "@/app/ui/modules/masters/vendor-data";

export const costCenterStore = createDummyRecordStore<CostCenterRecord>("tms-dummy-cost-centers", DUMMY_COST_CENTERS);
export const storageTankStore = createDummyRecordStore<StorageTankRecord>("tms-dummy-storage-tanks", DUMMY_STORAGE_TANKS);
export const materialStore = createDummyRecordStore<MaterialRecord>("tms-dummy-materials", DUMMY_MATERIALS);
export const truckStore = createDummyRecordStore<TruckRecord>("tms-dummy-trucks", DUMMY_TRUCKS);
export const cylinderStore = createDummyRecordStore<CylinderRecord>("tms-dummy-cylinders", DUMMY_CYLINDERS);
export const telemetryStore = createDummyRecordStore<TelemetryRecord>("tms-dummy-telemetry", DUMMY_TELEMETRY);
export const haulierStore = createDummyRecordStore<HaulierRecord>("tms-dummy-hauliers", DUMMY_HAULIERS);
export const vendorStore = createDummyRecordStore<VendorRecord>("tms-dummy-vendors", DUMMY_VENDORS);

export function useStoredRows<T extends { id: string }>(store: { list: () => T[] }, seed: T[]) {
  const [rows, setRows] = useState(seed);
  useEffect(() => {
    setRows(store.list());
  }, [store]);
  return [rows, setRows] as const;
}
