"use client";

import { create } from "zustand";

type MdmQueryState = {
  versions: Record<string, number>;
  invalidate: (...keys: string[]) => void;
};

export const useMdmQueryStore = create<MdmQueryState>((set) => ({
  versions: {},
  invalidate: (...keys) =>
    set((state) => {
      const versions = { ...state.versions };
      for (const key of keys) {
        versions[key] = (versions[key] ?? 0) + 1;
      }
      return { versions };
    }),
}));

export function invalidateFeeQueries() {
  useMdmQueryStore.getState().invalidate("mdm", "fees", "overview", "approvals");
}

export function invalidateZoneQueries() {
  useMdmQueryStore.getState().invalidate("mdm", "zones", "overview", "approvals");
}

export function invalidateDriverQueries() {
  useMdmQueryStore.getState().invalidate("mdm", "drivers", "overview", "approvals", "compliance");
}

export function invalidatePricingQueries() {
  useMdmQueryStore.getState().invalidate("mdm", "pricing-procedures", "overview", "approvals");
}

export function invalidatePtlQueries() {
  useMdmQueryStore.getState().invalidate("mdm", "ptl-thresholds", "overview", "approvals");
}

export function invalidateDgRestrictionQueries() {
  useMdmQueryStore
    .getState()
    .invalidate("mdm", "dgRestrictionZones", "overview", "approvals", "planningFeed");
}

export function invalidateDivisionQueries() {
  useMdmQueryStore.getState().invalidate("mdm", "divisions", "overview", "approvals");
}
