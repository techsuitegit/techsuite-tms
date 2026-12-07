export type MenuChildItem = {
  key: string;
  href: string;
  label: string;
};

export type MenuNavItem = {
  key: string;
  label: string;
  href?: string;
  children?: MenuChildItem[];
};

export const MASTER_MENU_ITEMS: MenuChildItem[] = [
  { key: "ShippingPoint", href: "/masters/shipping-point", label: "Shipping Point" },
  { key: "CostCenter", href: "/masters/cost-center", label: "Cost Center" },
  { key: "StorageTank", href: "/masters/storage-tank", label: "Storage Tank" },
  { key: "Terminal", href: "/masters/terminal", label: "Terminal" },
  { key: "Material", href: "/masters/material", label: "Material" },
  { key: "Truck", href: "/masters/truck", label: "Truck" },
  { key: "Cylinder", href: "/masters/cylinder", label: "Cylinder" },
  { key: "Telemetry", href: "/masters/telemetry", label: "Telemetry" },
  { key: "Haulier", href: "/masters/haulier", label: "Haulier" },
  { key: "VendorSupplier", href: "/masters/vendor-supplier", label: "Vendor / Supplier" },
  { key: "Uom", href: "/masters/uom", label: "UOM" },
  { key: "RankingWeightSets", href: "/masters/ranking-weight-sets", label: "Ranking Weight Sets" },
];

export const TMS_MENU_ITEMS: MenuChildItem[] = [
  { key: "Order", href: "/tms/order", label: "Order" },
  { key: "OrderQualification", href: "/tms/order-qualification", label: "Order Qualification" },
  { key: "OverrideRegister", href: "/tms/override-register", label: "Override Register" },
  { key: "RankingAndPrioritisation", href: "/operations/ranking", label: "Ranking and Prioritisation" },

  { key: "StockAndReservation", href: "/tms/stock-and-reservation", label: "Stock and Reservation" },
  { key: "PlannerCommand", href: "/tms/planner-command", label: "Planner Command" },
  { key: "LoadBuilding", href: "/tms/load-building", label: "Load Building" },
  { key: "RouteCommand", href: "/tms/route-command", label: "Route Command" },
  { key: "TankMonitoring", href: "/tms/tank-monitoring", label: "Tank Monitoring" },
  { key: "HaulierSettlement", href: "/tms/haulier-settlement", label: "Haulier Settlement" },
  { key: "DriverSettlement", href: "/tms/driver-settlement", label: "Driver Settlement" },
  { key: "PricingAndRateCare", href: "/tms/pricing-and-rate-care", label: "Pricing and Rate care" },
  { key: "DoorstepDiesel", href: "/tms/doorstep-diesel", label: "Doorstep Diesel" },
  { key: "CommandCentre", href: "/tms/command-centre", label: "Command Centre" },
];

export const MENU_NAV_ITEMS: MenuNavItem[] = [
  { key: "Dashboard", href: "/dashboard", label: "Dashboard" },
  { key: "MapPointers", href: "/map-pointers", label: "Map & Pointers" },
  { key: "Masters", label: "Masters", children: MASTER_MENU_ITEMS },
  { key: "Tms", label: "TMS", children: TMS_MENU_ITEMS },
];

export const MENU_PERMISSION_KEYS = ["Dashboard", "MapPointers", "Masters", "Tms"] as const;

export type MenuPermissionKey = (typeof MENU_PERMISSION_KEYS)[number];

export const MENU_PERMISSION_ITEMS = MENU_NAV_ITEMS.filter(
  (item): item is MenuNavItem & { href: string } => Boolean(item.href),
);

export function masterLabelForSlug(slug: string): string | null {
  return MASTER_MENU_ITEMS.find((item) => item.href === `/masters/${slug}`)?.label ?? null;
}

export function tmsLabelForSlug(slug: string): string | null {
  return TMS_MENU_ITEMS.find((item) => item.href === `/tms/${slug}`)?.label ?? null;
}

export function isMenuAllowed(_permission: unknown, _key: MenuPermissionKey): boolean {
  return true;
}

export function isPathAllowed(_pathname: string, _permission: unknown): boolean {
  return true;
}

export function firstAllowedPath(_permission: unknown): string | null {
  return "/dashboard";
}
