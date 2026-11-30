import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  autoPlan,
  bestInsertion,
  cluster,
  evaluateRoute,
  ladenWeightKg,
  lengthKm,
  statutoryBlock,
  twoOpt,
  type DistanceMatrix,
  type PoolStop,
} from "./planning-engine";

function matrixOf(km: (from: string, to: string) => number, minutesPerKm = 2): DistanceMatrix {
  return {
    km: (from, to) => (from === to ? 0 : km(from, to)),
    minutes: (from, to) => (from === to ? 0 : km(from, to) * minutesPerKm),
  };
}

describe("planning engine", () => {
  it("2-opt never lengthens", () => {
    const matrix = matrixOf((from, to) => {
      const n = (id: string) => (id === "T" ? 0 : Number(id.replace("S", "")));
      return Math.abs(n(from) - n(to));
    });
    for (let n = 0; n < 30; n++) {
      const ids = [1, 2, 3, 4, 5, 6].map((i) => `S${i}`);
      const shuffled = ids.slice().sort(() => (n % 2 === 0 ? 1 : -1));
      const before = lengthKm("T", shuffled, matrix);
      const after = twoOpt("T", shuffled, matrix);
      assert.ok(lengthKm("T", after, matrix) <= before + 1e-6);
    }
  });

  it("clustering is stable when the input order changes", () => {
    const ids = Array.from({ length: 12 }, (_, i) => `S${i}`);
    const coords = new Map(ids.map((id, i) => [id, { id, x: (i % 4) * 10, y: Math.floor(i / 4) * 10 }]));
    const first = cluster(ids, 3, coords);
    const second = cluster(ids.slice().reverse(), 3, coords);
    assert.deepEqual(first, second);
  });

  it("best insertion picks the shorter slot", () => {
    const matrix = matrixOf((from, to) => {
      const n = (id: string) => (id === "T" ? 0 : Number(id.slice(1)));
      return Math.abs(n(from) - n(to));
    });
    const at = bestInsertion("T", ["S1", "S2", "S5"], "S3", matrix);
    const inserted = ["S1", "S2", "S5"].slice(0, at).concat("S3", ["S1", "S2", "S5"].slice(at));
    const appended = ["S1", "S2", "S5", "S3"];
    assert.ok(lengthKm("T", inserted, matrix) <= lengthKm("T", appended, matrix));
  });

  it("laden weight sums each product at 15 °C", () => {
    const weight = ladenWeightKg(11200, [
      { qtyKl: 12, density15c: 832 },
      { qtyKl: 8, density15c: 540 },
    ]);
    assert.equal(weight, 25504);
    const prototypeWrong = Math.round(11200 + 20 * 832);
    assert.notEqual(weight, prototypeWrong);
  });

  it("GVW allows the exact limit and refuses one kilogram over", () => {
    const base = {
      stops: [{ qtyKl: 10, dgClass: null, productGroup: "FUEL-HSD", density15c: 800, windowStatus: "OK" as const }],
      capacityKl: 20,
      tareKg: 1000,
      hazmatClass: null,
      vehicleReg: "TN01",
      fitnessExpiry: "2027-01-01",
      permitExpiry: "2027-01-01",
      insuranceExpiry: "2027-01-01",
      asOfDate: "2026-11-30",
      driverHazEndorsed: null,
      driverHazTo: null,
      ptlMinUtilisation: 0.6,
    };
    const exact = evaluateRoute({ ...base, gvwKg: 1000 + 10 * 800 });
    assert.equal(statutoryBlock(exact.filter((hit) => hit.rule === "R-GVW")), null);
    const over = evaluateRoute({ ...base, gvwKg: 1000 + 10 * 800 - 1 });
    assert.equal(statutoryBlock(over)?.rule, "R-GVW");
  });

  it("names the hazard-class rule and has no override", () => {
    const hits = evaluateRoute({
      stops: [{ qtyKl: 5, dgClass: "CLASS 2.1", productGroup: "FUEL-LPG", density15c: 540, windowStatus: "OK" }],
      capacityKl: 20,
      tareKg: 5000,
      gvwKg: 40000,
      hazmatClass: "CLASS 3",
      vehicleReg: "TN 20 AK 5517",
      fitnessExpiry: "2027-01-01",
      permitExpiry: "2027-01-01",
      insuranceExpiry: "2027-01-01",
      asOfDate: "2026-11-30",
      driverHazEndorsed: true,
      driverHazTo: "2027-01-01",
      ptlMinUtilisation: 0.1,
    });
    const block = statutoryBlock(hits);
    assert.equal(block?.rule, "R-DG");
    assert.match(block?.msg ?? "", /TN 20 AK 5517/);
    assert.match(block?.msg ?? "", /CLASS 3/);
    assert.match(block?.msg ?? "", /CLASS 2.1/);
  });

  it("auto-plan leaves overflow in the pool and seeds by rank", () => {
    const stops: PoolStop[] = [1, 2, 3, 4].map((rank) => ({
      orderId: `O${rank}`,
      rank,
      qtyKl: 10,
      x: rank,
      y: 0,
      dgClass: null,
      productGroup: "FUEL-HSD",
      riskBand: rank === 4 ? "critical" : "low",
      density15c: 832,
      value: 1000,
    }));
    const matrix = matrixOf(() => 1);
    const result = autoPlan({
      pool: stops,
      fleet: [{ id: "V1", capacityKl: 12, hazmatClass: null, homeTerminalId: "T1" }],
      policy: {
        averageSpeedKmh: 26,
        loadingHours: 0.75,
        defaultServiceMinutes: 25,
        costPerKm: 46,
        costPerHour: 310,
        co2ePerKm: 0.82,
        fillTargetPct: 0.92,
        maxStopsPerRoute: 9,
        clusterRadiusKm: 50,
        maxRouteHours: 10,
        ptlMinUtilisation: 0.6,
        tripsPerShift: 1,
        tripTurnaroundMinutes: 45,
        firstDepartureHour: 6,
        secondDepartureHour: 12,
        riskBonusCriticalKm: 1.9,
        riskBonusHighKm: 0.9,
      },
      matrix,
      deriveTerminal: () => "T1",
      lockedRespected: 1,
      manualRespected: 3,
    });
    assert.equal(result.routes[0]?.orderIds[0], "O1");
    assert.ok(result.unassigned.length > 0);
    assert.ok(result.routes.every((route) => route.orderIds.length * 10 <= 12));
    assert.equal(result.lockedRespected, 1);
    assert.equal(result.manualRespected, 3);
  });
});
