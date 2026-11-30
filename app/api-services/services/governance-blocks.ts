/** The only block-code list. A service must not invent a code that is not here. */

export const BLOCK = Object.freeze({
  REQUAL_EXPIRED: "REQUAL_EXPIRED",
  PESO_TRANSPORT_EXPIRED: "PESO_TRANSPORT_EXPIRED",
  VEHICLE_FITNESS_EXPIRED: "VEHICLE_FITNESS_EXPIRED",
  BATCH_QA_UNSIGNED: "BATCH_QA_UNSIGNED",
  CARDLOCK_UNMATCHED: "CARDLOCK_UNMATCHED",
  DELIVERY_NO_PROOF: "DELIVERY_NO_PROOF",
  FILL_REQUIRES_SERIAL: "FILL_REQUIRES_SERIAL",
  DRIVER_DL_EXPIRED: "DRIVER_DL_EXPIRED",
  DRIVER_DG_ENDORSEMENT_ABSENT: "DRIVER_DG_ENDORSEMENT_ABSENT",
  DRIVER_DG_ENDORSEMENT_EXPIRED: "DRIVER_DG_ENDORSEMENT_EXPIRED",
  VEHICLE_REGISTRATION_EXPIRED: "VEHICLE_REGISTRATION_EXPIRED",
  VEHICLE_INSURANCE_EXPIRED: "VEHICLE_INSURANCE_EXPIRED",
  VEHICLE_PUC_EXPIRED: "VEHICLE_PUC_EXPIRED",
  VEHICLE_PERMIT_EXPIRED: "VEHICLE_PERMIT_EXPIRED",
  VEHICLE_LM_STAMPING_EXPIRED: "VEHICLE_LM_STAMPING_EXPIRED",
  PRETRIP_CRITICAL_FAIL: "PRETRIP_CRITICAL_FAIL",
  GVW_EXCEEDED: "GVW_EXCEEDED",
  VEHICLE_DG_CLASS_NOT_LICENSED: "VEHICLE_DG_CLASS_NOT_LICENSED",
  SITE_SAFETY_NOT_CONFIRMED: "SITE_SAFETY_NOT_CONFIRMED",
} as const);

export type BlockCode = (typeof BLOCK)[keyof typeof BLOCK];

const BASIS: Record<string, string> = {
  REQUAL_EXPIRED: "Gas Cylinder Rules",
  PESO_TRANSPORT_EXPIRED: "Petroleum Rules — the movement itself is unlawful",
  VEHICLE_FITNESS_EXPIRED: "Motor Vehicles Act — the vehicle may not be on the road",
  BATCH_QA_UNSIGNED: "Nobody is accountable for an unsigned release",
  CARDLOCK_UNMATCHED: "Billing a fleet for fuel that may not be theirs",
  DELIVERY_NO_PROOF: "There is no proof the fuel arrived",
  FILL_REQUIRES_SERIAL: "D-08 cannot be evaluated per cylinder",
  DRIVER_DL_EXPIRED: "The driver may not take the vehicle on the road",
  DRIVER_DG_ENDORSEMENT_ABSENT: "The driver is not endorsed to carry the load",
  DRIVER_DG_ENDORSEMENT_EXPIRED: "The hazard endorsement has lapsed",
  VEHICLE_REGISTRATION_EXPIRED: "The vehicle registration has expired",
  VEHICLE_LM_STAMPING_EXPIRED: "Legal Metrology stamping has lapsed",
  PRETRIP_CRITICAL_FAIL: "A failed critical pre-trip item",
  GVW_EXCEEDED: "Laden mass exceeds the permitted gross vehicle weight",
  VEHICLE_DG_CLASS_NOT_LICENSED: "The vehicle is not licensed for this dangerous-goods class",
  SITE_SAFETY_NOT_CONFIRMED: "Site safety checks are not confirmed",
};

export function basisFor(code: string): string {
  return BASIS[code] ?? "No statutory basis is registered for this block";
}

export function blockCodes(): string[] {
  return Object.values(BLOCK);
}

/** Raised for a statutory block. Two constructor arguments reach this function: code and detail. */
export class StatutoryBlock extends Error {
  readonly code: BlockCode;
  readonly basis: string;
  readonly detail: Record<string, unknown>;

  constructor(code: BlockCode, basis: string, detail: Record<string, unknown>) {
    super(basis);
    this.name = "StatutoryBlock";
    this.code = code;
    this.basis = basis;
    this.detail = detail;
  }
}

/** Two parameters. There is no force, override, allow, or reason argument. */
export function raiseStatutory(code: BlockCode, detail: Record<string, unknown>): never {
  throw new StatutoryBlock(code, basisFor(code), detail);
}
