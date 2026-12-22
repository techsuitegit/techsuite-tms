export const PLANNER_COMMAND_COLUMNS = [
  { key: "stopsPlanned", label: "Stops planned" },
  { key: "routes", label: "Routes" },
  { key: "distance", label: "Distance" },
  { key: "utilisation", label: "Utilisation" },
  { key: "cost", label: "Cost" },
  { key: "violations", label: "Violations" },
  { key: "atRiskUnserved", label: "At-risk unserved" },
] as const;

export type PlannerCommandRecord = {
  id: string;
  stopsPlanned: string;
  routes: string;
  distance: string;
  utilisation: string;
  cost: string;
  violations: string;
  atRiskUnserved: string;
  status: string;
};

export function plannerCommandCellValue(
  row: PlannerCommandRecord,
  key: (typeof PLANNER_COMMAND_COLUMNS)[number]["key"],
) {
  return row[key] || "—";
}

export const PLANNER_COMMAND_FALLBACK_ROWS: PlannerCommandRecord[] = [
  {
    id: "plan-1",
    stopsPlanned: "18",
    routes: "4",
    distance: "126 km",
    utilisation: "82%",
    cost: "42,800",
    violations: "0",
    atRiskUnserved: "1",
    status: "PUBLISHED",
  },
  {
    id: "plan-2",
    stopsPlanned: "12",
    routes: "3",
    distance: "94 km",
    utilisation: "76%",
    cost: "31,450",
    violations: "1",
    atRiskUnserved: "0",
    status: "PUBLISHED",
  },
  {
    id: "plan-3",
    stopsPlanned: "9",
    routes: "2",
    distance: "61 km",
    utilisation: "64%",
    cost: "22,100",
    violations: "2",
    atRiskUnserved: "3",
    status: "DRAFT",
  },
];
