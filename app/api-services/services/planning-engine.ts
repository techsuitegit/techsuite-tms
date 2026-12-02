/**
 * M05 planning engine. Pure: no database, no clock except instants the caller
 * passes in. Distance comes from a matrix argument — this file never measures
 * a road itself.
 */

export type DistanceMatrix = {
  km(fromId: string, toId: string): number;
  minutes(fromId: string, toId: string): number;
};

export type Coord = { id: string; x: number; y: number };

export type RuleClass = "STATUTORY" | "COMMERCIAL";

export type RuleHit = {
  rule: string;
  name: string;
  klass: RuleClass;
  msg: string;
};

export type PlanningPolicyNumbers = {
  averageSpeedKmh: number;
  loadingHours: number;
  defaultServiceMinutes: number;
  costPerKm: number;
  costPerHour: number;
  co2ePerKm: number | null;
  fillTargetPct: number;
  maxStopsPerRoute: number;
  clusterRadiusKm: number;
  maxRouteHours: number;
  ptlMinUtilisation: number;
  tripsPerShift: number;
  tripTurnaroundMinutes: number;
  firstDepartureHour: number;
  secondDepartureHour: number;
  riskBonusCriticalKm: number;
  riskBonusHighKm: number;
};

export type PoolStop = {
  orderId: string;
  rank: number;
  qtyKl: number;
  x: number;
  y: number;
  dgClass: string | null;
  productGroup: string | null;
  riskBand: string | null;
  density15c: number;
  value: number;
};

export type FleetTruck = {
  id: string;
  capacityKl: number;
  hazmatClass: string | null;
  homeTerminalId: string;
};

export type BuiltRoute = {
  vehicleId: string;
  terminalId: string;
  tripNo: number;
  orderIds: string[];
  departureHour: number;
};

export type AutoPlanResult = {
  routes: BuiltRoute[];
  unassigned: string[];
  unsourceable: string[];
  lockedRespected: number;
  manualRespected: number;
};

const TWO_OPT_GUARD = 60;

export function cluster(stopIds: string[], k: number, coords: Map<string, Coord>): string[][] {
  if (k < 2 || k > 8) throw new Error("K_OUT_OF_RANGE");
  const ids = stopIds.slice().sort();
  if (ids.length <= k) return ids.map((id) => [id]);
  const pts = ids.map((id) => {
    const c = coords.get(id);
    return c ?? { id, x: 0, y: 0 };
  });
  let cent = range(k).map((i) => pts[Math.floor((i * pts.length) / k)]!);
  let groups: number[][] = cent.map(() => []);
  for (let it = 0; it < 14; it++) {
    groups = cent.map(() => []);
    pts.forEach((p, idx) => {
      let best = 0;
      let bd = Infinity;
      cent.forEach((c, ci) => {
        const d = Math.hypot(c!.x - p.x, c!.y - p.y);
        if (d < bd) {
          bd = d;
          best = ci;
        }
      });
      groups[best]!.push(idx);
    });
    cent = groups.map((g, i) => (g.length ? centroid(g.map((idx) => pts[idx]!)) : cent[i]!));
  }
  return groups.filter((g) => g.length).map((g) => g.map((i) => ids[i]!));
}

/** 2-opt. Accepts a candidate only when it is strictly shorter. Never lengthens. */
export function twoOpt(terminalId: string, stopIds: string[], matrix: DistanceMatrix, locked: ReadonlySet<string> = new Set()): string[] {
  if (stopIds.length < 3) return stopIds.slice();
  const pinnedAt = new Map<number, string>();
  const free: string[] = [];
  stopIds.forEach((id, index) => {
    if (locked.has(id)) pinnedAt.set(index, id);
    else free.push(id);
  });
  const sequenced = twoOptFree(terminalId, free, matrix);
  const out = new Array<string>(stopIds.length);
  for (const [index, id] of pinnedAt) out[index] = id;
  let cursor = 0;
  for (let i = 0; i < out.length; i++) {
    if (!out[i]) out[i] = sequenced[cursor++]!;
  }
  return out;
}

function twoOptFree(terminalId: string, stopIds: string[], matrix: DistanceMatrix): string[] {
  if (stopIds.length < 3) return stopIds.slice();
  const len = (seq: string[]) => lengthKm(terminalId, seq, matrix);
  let best = stopIds.slice();
  let bestLen = len(best);
  const initialLen = bestLen;
  let improved = true;
  let guard = 0;
  while (improved && guard++ < TWO_OPT_GUARD) {
    improved = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const cand = best.slice(0, i).concat(best.slice(i, j + 1).reverse(), best.slice(j + 1));
        const candLen = len(cand);
        if (candLen < bestLen - 1e-6) {
          best = cand;
          bestLen = candLen;
          improved = true;
        }
      }
    }
  }
  if (bestLen > initialLen + 1e-6) {
    throw new Error("2-opt lengthened a route");
  }
  return best;
}

export function lengthKm(terminalId: string, stopIds: string[], matrix: DistanceMatrix): number {
  let d = 0;
  let prev = terminalId;
  for (const id of stopIds) {
    d += matrix.km(prev, id);
    prev = id;
  }
  return d + matrix.km(prev, terminalId);
}

/** Index at which `stopId` should be inserted. Locked stops keep their relative order. */
export function bestInsertion(
  terminalId: string,
  stopIds: string[],
  stopId: string,
  matrix: DistanceMatrix,
): number {
  let bestI = stopIds.length;
  let bestD = Infinity;
  for (let i = 0; i <= stopIds.length; i++) {
    const seq = stopIds.slice(0, i).concat(stopId, stopIds.slice(i));
    const d = lengthKm(terminalId, seq, matrix);
    if (d < bestD) {
      bestD = d;
      bestI = i;
    }
  }
  return bestI;
}

export function ladenWeightKg(tareKg: number, stops: Array<{ qtyKl: number; density15c: number }>): number {
  const cargo = stops.reduce((sum, stop) => sum + stop.qtyKl * stop.density15c, 0);
  return Math.round(tareKg + cargo);
}

export type TimelineRow = {
  what: string;
  atMinutes: number;
  endMinutes: number;
  kind: "load" | "ok" | "early" | "late" | "return";
};

export function timeline(input: {
  departureMinutes: number;
  loadingHours: number;
  terminalId: string;
  terminalName: string;
  stops: Array<{ orderId: string; name: string; serviceMinutes: number; windowFromMin: number | null; windowToMin: number | null }>;
  matrix: DistanceMatrix;
}): { rows: TimelineRow[]; returnMinutes: number; windowStatus: Array<"OK" | "EARLY" | "LATE"> } {
  let t = input.departureMinutes;
  const rows: TimelineRow[] = [
    {
      what: `Load at ${input.terminalName}`,
      atMinutes: t,
      endMinutes: t + input.loadingHours * 60,
      kind: "load",
    },
  ];
  t += input.loadingHours * 60;
  let prev = input.terminalId;
  const windowStatus: Array<"OK" | "EARLY" | "LATE"> = [];
  for (const stop of input.stops) {
    t += input.matrix.minutes(prev, stop.orderId);
    const late = stop.windowToMin != null && t > stop.windowToMin;
    const early = stop.windowFromMin != null && t < stop.windowFromMin;
    const kind = late ? "late" : early ? "early" : "ok";
    windowStatus.push(kind === "late" ? "LATE" : kind === "early" ? "EARLY" : "OK");
    rows.push({
      what: stop.name,
      atMinutes: t,
      endMinutes: t + stop.serviceMinutes,
      kind,
    });
    t += stop.serviceMinutes;
    prev = stop.orderId;
  }
  t += input.matrix.minutes(prev, input.terminalId);
  rows.push({ what: "Return to terminal", atMinutes: t, endMinutes: t, kind: "return" });
  return { rows, returnMinutes: t, windowStatus };
}

export function evaluateRoute(input: {
  stops: Array<{ qtyKl: number; dgClass: string | null; productGroup: string | null; density15c: number; windowStatus: "OK" | "EARLY" | "LATE" | null }>;
  capacityKl: number | null;
  tareKg: number;
  gvwKg: number | null;
  hazmatClass: string | null;
  vehicleReg: string | null;
  fitnessExpiry: string | null;
  permitExpiry: string | null;
  insuranceExpiry: string | null;
  asOfDate: string;
  driverHazEndorsed: boolean | null;
  driverHazTo: string | null;
  ptlMinUtilisation: number;
}): RuleHit[] {
  const hits: RuleHit[] = [];
  const volume = input.stops.reduce((sum, stop) => sum + stop.qtyKl, 0);
  const weight = ladenWeightKg(input.tareKg, input.stops);
  const expired = [input.fitnessExpiry, input.permitExpiry, input.insuranceExpiry].find(
    (day) => day != null && day < input.asOfDate,
  );
  if (expired) {
    hits.push({
      rule: "R-DOC",
      name: "Vehicle statutory documents",
      klass: "STATUTORY",
      msg: `${input.vehicleReg ?? "Vehicle"} has a statutory document expired on ${expired}`,
    });
  }
  const needsDg = input.stops.some((stop) => isHazard(stop.dgClass));
  if (needsDg && input.hazmatClass && !licenses(input.hazmatClass, input.stops)) {
    const classes = unique(input.stops.map((stop) => stop.dgClass).filter(Boolean) as string[]);
    hits.push({
      rule: "R-DG",
      name: "Hazard class on the vehicle licence",
      klass: "STATUTORY",
      msg: `${input.vehicleReg ?? "Vehicle"} is licensed for ${input.hazmatClass} and this route carries ${classes.join(", ")}`,
    });
  }
  if (input.gvwKg != null && weight > input.gvwKg) {
    hits.push({
      rule: "R-GVW",
      name: "Gross vehicle weight",
      klass: "STATUTORY",
      msg: `Laden weight ${weight} kg exceeds GVW ${input.gvwKg} kg`,
    });
  }
  if (needsDg && input.driverHazEndorsed != null) {
    const lapsed = input.driverHazTo != null && input.driverHazTo < input.asOfDate;
    if (!input.driverHazEndorsed || lapsed) {
      hits.push({
        rule: "R-DRV-DG",
        name: "Driver hazard endorsement",
        klass: "STATUTORY",
        msg: lapsed ? "Driver hazard endorsement has expired" : "Driver has no hazard endorsement",
      });
    }
  }
  if (input.capacityKl != null && volume > input.capacityKl + 1e-6) {
    hits.push({
      rule: "R-CAP",
      name: "Vehicle capacity",
      klass: "COMMERCIAL",
      msg: `Load ${round3(volume)} kL exceeds capacity ${round3(input.capacityKl)} kL`,
    });
  }
  if (input.stops.some((stop) => stop.windowStatus === "LATE")) {
    hits.push({
      rule: "R-WIN",
      name: "Delivery window",
      klass: "COMMERCIAL",
      msg: "A stop arrives after its delivery window",
    });
  }
  const groups = unique(input.stops.map((stop) => stop.productGroup).filter(Boolean) as string[]);
  if (groups.length > 1) {
    hits.push({
      rule: "R-MIX",
      name: "Single product per tanker",
      klass: "COMMERCIAL",
      msg: `Route mixes product groups ${groups.join(", ")}`,
    });
  }
  if (input.capacityKl != null && input.capacityKl > 0 && volume / input.capacityKl < input.ptlMinUtilisation) {
    hits.push({
      rule: "R-PTL",
      name: "Minimum load threshold",
      klass: "COMMERCIAL",
      msg: `Utilisation ${round3((volume / input.capacityKl) * 100)}% is under the PTL floor`,
    });
  }
  return hits;
}

export function statutoryBlock(hits: RuleHit[]): RuleHit | null {
  return hits.find((hit) => hit.klass === "STATUTORY") ?? null;
}

/**
 * Fleet-aware auto-plan. Caller has already removed confirmed routes and
 * pinned stops from `pool`. Seed order is M03 rank (lower is earlier).
 * Remainder stays in `unassigned`.
 */
export function autoPlan(input: {
  pool: PoolStop[];
  fleet: FleetTruck[];
  policy: PlanningPolicyNumbers;
  matrix: DistanceMatrix;
  deriveTerminal: (stop: PoolStop, truck: FleetTruck) => string | null;
  lockedRespected: number;
  manualRespected: number;
}): AutoPlanResult {
  const free = input.pool.slice().sort((a, b) => a.rank - b.rank || a.orderId.localeCompare(b.orderId));
  const taken = new Set<string>();
  const routes: BuiltRoute[] = [];
  const unsourceable: string[] = [];
  const busy = new Set<string>();

  for (const pass of [1, 2] as const) {
    if (pass > input.policy.tripsPerShift) break;
    for (const truck of input.fleet.slice().sort((a, b) => b.capacityKl - a.capacityKl)) {
      const busyKey = `${truck.id}:${pass}`;
      if (busy.has(busyKey)) continue;
      const avail = free.filter((stop) => !taken.has(stop.orderId) && truckAccepts(truck, stop));
      if (!avail.length) continue;
      const seed = avail[0]!;
      const terminalId = input.deriveTerminal(seed, truck);
      if (!terminalId) {
        unsourceable.push(seed.orderId);
        taken.add(seed.orderId);
        continue;
      }
      const chosen = [seed];
      taken.add(seed.orderId);
      let vol = seed.qtyKl;
      const target = truck.capacityKl * input.policy.fillTargetPct;
      while (chosen.length < input.policy.maxStopsPerRoute) {
        const cand = nearest(free, chosen, taken, truck, target - vol, input.policy, terminalId);
        if (!cand) break;
        chosen.push(cand);
        taken.add(cand.orderId);
        vol += cand.qtyKl;
      }
      const orderIds = twoOpt(
        terminalId,
        chosen.map((stop) => stop.orderId),
        input.matrix,
      );
      const departureHour =
        pass === 1
          ? input.policy.firstDepartureHour
          : Math.max(
              input.policy.secondDepartureHour,
              hourOf(routes.find((route) => route.vehicleId === truck.id && route.tripNo === 1), input) +
                input.policy.tripTurnaroundMinutes / 60,
            );
      routes.push({ vehicleId: truck.id, terminalId, tripNo: pass, orderIds, departureHour });
      busy.add(busyKey);
    }
  }

  const unassigned = free.filter((stop) => !taken.has(stop.orderId)).map((stop) => stop.orderId);
  return {
    routes: routes.filter((route) => route.orderIds.length > 0),
    unassigned,
    unsourceable,
    lockedRespected: input.lockedRespected,
    manualRespected: input.manualRespected,
  };
}

function hourOf(trip1: BuiltRoute | undefined, input: { matrix: DistanceMatrix; policy: PlanningPolicyNumbers; pool: PoolStop[] }): number {
  if (!trip1) return input.policy.secondDepartureHour;
  const stops = trip1.orderIds.map((id) => {
    const stop = input.pool.find((row) => row.orderId === id);
    return {
      orderId: id,
      name: id,
      serviceMinutes: input.policy.defaultServiceMinutes,
      windowFromMin: null,
      windowToMin: null,
    };
  });
  void stops;
  const timed = timeline({
    departureMinutes: trip1.departureHour * 60,
    loadingHours: input.policy.loadingHours,
    terminalId: trip1.terminalId,
    terminalName: trip1.terminalId,
    stops,
    matrix: input.matrix,
  });
  return timed.returnMinutes / 60;
}

function nearest(
  free: PoolStop[],
  chosen: PoolStop[],
  taken: Set<string>,
  truck: FleetTruck,
  roomKl: number,
  policy: PlanningPolicyNumbers,
  terminalId: string,
): PoolStop | null {
  const cx = chosen.reduce((sum, stop) => sum + stop.x, 0) / chosen.length;
  const cy = chosen.reduce((sum, stop) => sum + stop.y, 0) / chosen.length;
  const regime = chosen[0]?.productGroup ?? null;
  let best: PoolStop | null = null;
  let bestD = Infinity;
  for (const stop of free) {
    if (taken.has(stop.orderId)) continue;
    if (!truckAccepts(truck, stop)) continue;
    if (stop.qtyKl > roomKl + 1e-6) continue;
    if (regime && stop.productGroup && stop.productGroup !== regime) continue;
    let d = Math.hypot(stop.x - cx, stop.y - cy);
    if (stop.riskBand === "critical") d -= policy.riskBonusCriticalKm;
    else if (stop.riskBand === "high") d -= policy.riskBonusHighKm;
    if (d > policy.clusterRadiusKm) continue;
    if (d < bestD) {
      bestD = d;
      best = stop;
    }
  }
  void terminalId;
  return best;
}

function truckAccepts(truck: FleetTruck, stop: PoolStop): boolean {
  if (!isHazard(stop.dgClass)) return true;
  if (!truck.hazmatClass) return false;
  return licenses(truck.hazmatClass, [stop]);
}

function licenses(hazmatClass: string, stops: Array<{ dgClass: string | null }>): boolean {
  const licence = hazmatClass.toUpperCase();
  return stops.every((stop) => !isHazard(stop.dgClass) || licence.includes(stop.dgClass!.toUpperCase()));
}

function isHazard(dgClass: string | null): boolean {
  return Boolean(dgClass && dgClass.trim() && dgClass.toUpperCase() !== "NONE");
}

function centroid(pts: Coord[]): Coord {
  const x = pts.reduce((sum, p) => sum + p.x, 0) / pts.length;
  const y = pts.reduce((sum, p) => sum + p.y, 0) / pts.length;
  return { id: "centroid", x, y };
}

function range(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function routeMetrics(input: {
  terminalId: string;
  stopIds: string[];
  qtyKl: number;
  capacityKl: number | null;
  tareKg: number;
  densityStops: Array<{ qtyKl: number; density15c: number }>;
  value: number;
  hours: number;
  policy: PlanningPolicyNumbers;
  matrix: DistanceMatrix;
  violationCount: number;
  statutoryCount: number;
}): {
  km: number;
  hours: number;
  volumeKl: number;
  capacityKl: number | null;
  utilisation: number | null;
  ladenWeightKg: number;
  cost: number;
  co2eKg: number | null;
  value: number;
  stops: number;
  violations: number;
  statutoryViolations: number;
} {
  const km = round3(lengthKm(input.terminalId, input.stopIds, input.matrix));
  const hours = round3(input.hours);
  const utilisation = input.capacityKl && input.capacityKl > 0 ? round3(input.qtyKl / input.capacityKl) : null;
  const cost = round2(km * input.policy.costPerKm + hours * input.policy.costPerHour);
  return {
    km,
    hours,
    volumeKl: round3(input.qtyKl),
    capacityKl: input.capacityKl,
    utilisation,
    ladenWeightKg: ladenWeightKg(input.tareKg, input.densityStops),
    cost,
    co2eKg: input.policy.co2ePerKm == null ? null : round3(km * input.policy.co2ePerKm),
    value: round2(input.value),
    stops: input.stopIds.length,
    violations: input.violationCount,
    statutoryViolations: input.statutoryCount,
  };
}
