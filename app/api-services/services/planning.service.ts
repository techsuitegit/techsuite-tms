import type { PoolClient } from "pg";

import { MdmError } from "../errors/mdm-error";
import type { PlanningRepository, PlanRow, PolicyRow, RouteRow, StopRow } from "../repositories/planning.repository";
import type { ReservationService } from "./reservation.service";
import { deriveTerminal } from "./reservation-engine";
import { matrixFromPoints, projectKm, type GeoPoint } from "./planning-distance";
import {
  autoPlan,
  bestInsertion,
  cluster,
  evaluateRoute,
  lengthKm,
  routeMetrics,
  statutoryBlock,
  timeline,
  twoOpt,
  type PlanningPolicyNumbers,
  type PoolStop,
  type RuleHit,
} from "./planning-engine";

const COLOURS = ["#2563eb", "#dc2626", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#4b5563"];

type VehicleRow = {
  id: string;
  plate: string;
  vehicleClass: string;
  capacity: number;
  capacityFactor: number;
  gvwKg: number | null;
  tareKg: number | null;
  hazmatClass: string | null;
  homeTerminalId: string;
  fitnessExpiry: string | null;
  permitExpiry: string | null;
  insuranceExpiry: string | null;
};

type DriverRow = {
  id: string;
  name: string;
  hazEndorsed: boolean;
  hazTo: string | null;
  dlValidTo: string;
};

type TerminalRow = {
  id: string;
  code: string;
  name: string;
  products: string[];
  status: string;
  latitude: number;
  longitude: number;
};

type PoolRow = {
  orderId: string;
  orderNo: string;
  customerName: string | null;
  customerCode: string;
  qualifiedQty: number;
  uomId: string;
  uomCode: string;
  factorToBase: number;
  orderValue: number;
  rankPosition: number | null;
  materialCode: string;
  materialName: string;
  materialGroup: string | null;
  dgProfile: string | null;
  density15c: number | null;
  shipLat: number | null;
  shipLng: number | null;
  riskBand: string | null;
  runOutDays: number | null;
};

export class PlanningService {
  constructor(
    private readonly repo: PlanningRepository,
    private readonly reservations: ReservationService,
  ) {}

  async list(query: URLSearchParams) {
    const items = await this.repo.listPlans(
      query.get("planDate"),
      query.get("divisionId"),
      query.get("kind"),
      query.get("status"),
    );
    return { items };
  }

  async get(id: string) {
    return this.board(id);
  }

  async getRoute(id: string) {
    return this.routeDto(id);
  }

  async open(actor: string, planDate: string, divisionId: string | null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(planDate)) {
      throw new MdmError("VALIDATION", "planDate must be YYYY-MM-DD", 400, "planDate");
    }
    return this.repo.withTransaction(async (client) => {
      const found = await this.repo.openLive(client, planDate, divisionId);
      if (found) throw new MdmError("LIVE_PLAN_EXISTS", "A live plan is already open for this day", 409);
      const policy = await this.requirePolicy(planDate, divisionId);
      const id = await this.repo.insertPlan(client, {
        planDate,
        divisionId,
        kind: "LIVE",
        name: "Live plan",
        parentPlanId: null,
        forkedAt: null,
        forkedBy: null,
        note: null,
        seq: 0,
        policyId: policy.id,
        actor,
      });
      await this.repo.insertEdit(client, {
        planId: id,
        label: "Opened live plan",
        kind: "EDIT",
        op: "OPEN",
        args: { planDate },
        inverseOp: null,
        actor,
        scopeLabel: "Live plan",
        idempotencyKey: null,
      });
      return id;
    }).then((id) => this.board(id));
  }

  async fork(planId: string, actor: string, key: string, name?: string | null) {
    this.requireKey(key);
    const replay = await this.repo.findIdempotency(this.repo.pool, key);
    if (replay) return this.board(replay);
    const live = await this.mustPlan(planId);
    if (live.kind !== "LIVE") throw new MdmError("NOT_LIVE_PLAN", "Only a live plan can be forked", 409);
    const id = await this.repo.withTransaction(async (client) => {
      const again = await this.repo.findIdempotency(client, key);
      if (again) return again;
      const policy = await this.requirePolicy(live.planDate, live.divisionId);
      const scenarioName = name?.trim() || `Scenario ${live.seq + 1}`;
      const scenarioId = await this.repo.insertPlan(client, {
        planDate: live.planDate,
        divisionId: live.divisionId,
        kind: "SCENARIO",
        name: scenarioName,
        parentPlanId: live.id,
        forkedAt: new Date().toISOString(),
        forkedBy: actor,
        note: null,
        seq: 0,
        policyId: policy.id,
        actor,
      });
      await this.copyRoutes(client, live.id, scenarioId, actor);
      await this.repo.markPlan(client, live.id, ["seq = seq + 1"], []);
      await this.repo.insertEdit(client, {
        planId: scenarioId,
        label: `Scenario forked from ${live.name}`,
        kind: "SCENARIO",
        op: "FORK",
        args: { parentPlanId: live.id },
        inverseOp: null,
        actor,
        scopeLabel: scenarioName,
        idempotencyKey: key,
      });
      return scenarioId;
    });
    await this.refreshMetrics(id);
    return this.board(id);
  }

  async compare(planId: string) {
    const plan = await this.mustPlan(planId);
    const liveId = plan.kind === "LIVE" ? plan.id : plan.parentPlanId;
    if (!liveId) throw new MdmError("NOT_FOUND", "Live plan was not found", 404);
    const live = await this.mustPlan(liveId);
    const all = await this.repo.listPlans(live.planDate, live.divisionId, null, "OPEN");
    const columns = [live, ...all.filter((row) => row.kind === "SCENARIO" && row.parentPlanId === live.id)];
    const policies = new Set(columns.map((row) => row.policyId));
    if (policies.size > 1) {
      throw new MdmError("POLICY_MISMATCH", "Plans were computed under different policy versions", 409);
    }
    const measured = [];
    for (const column of columns) {
      measured.push({ planId: column.id, name: column.name, kind: column.kind, ...(await this.measure(column.id)) });
    }
    return { base: live.id, columns: measured };
  }

  async promote(planId: string, actor: string, key: string, versionNo: number) {
    this.requireKey(key);
    const scenario = await this.mustPlan(planId);
    if (scenario.kind !== "SCENARIO" || scenario.status !== "OPEN" || !scenario.parentPlanId) {
      throw new MdmError("VALIDATION", "Only an open scenario can be promoted", 400);
    }
    const live = await this.mustPlan(scenario.parentPlanId);
    if (live.versionNo !== versionNo) throw new MdmError("STALE_VERSION", "Live plan was changed by someone else", 409);
    const liveRoutes = await this.repo.routes(this.repo.pool, live.id);
    const dispatched = liveRoutes.filter((route) => route.dispatchedAt && scenario.forkedAt && route.dispatchedAt > scenario.forkedAt);
    if (dispatched.length) {
      throw new MdmError(
        "ROUTE_DISPATCHED_SINCE_FORK",
        `Dispatched since the fork: ${dispatched.map((route) => route.name).join(", ")}`,
        409,
      );
    }
    await this.repo.withTransaction(async (client) => {
      await this.repo.lockPlan(client, live.id);
      await this.applyPromotion(client, live, scenario, actor);
      await this.repo.markPlan(
        client,
        scenario.id,
        ["status = 'PROMOTED'", "promoted_at = now()", "promoted_by = $1", "promoted_into_plan_id = $2"],
        [actor, live.id],
      );
      await this.repo.insertEdit(client, {
        planId: live.id,
        label: `Promoted ${scenario.name} to live`,
        kind: "SCENARIO",
        op: "PROMOTE",
        args: { scenarioId: scenario.id },
        inverseOp: null,
        actor,
        scopeLabel: live.name,
        idempotencyKey: key,
      });
    });
    await this.syncLiveReservations(live.id, actor, key);
    await this.refreshMetrics(live.id);
    return this.board(live.id);
  }

  async discard(planId: string, actor: string, reason: string) {
    if (!reason.trim()) throw new MdmError("VALIDATION", "reason is required", 400, "reason");
    const plan = await this.mustPlan(planId);
    if (plan.kind !== "SCENARIO") throw new MdmError("VALIDATION", "Only a scenario can be discarded", 400);
    await this.repo.withTransaction(async (client) => {
      await this.repo.markPlan(client, plan.id, ["status = 'DISCARDED'", "discard_reason = $1"], [reason.trim()]);
      await this.repo.insertEdit(client, {
        planId: plan.id,
        label: "Scenario discarded",
        kind: "SCENARIO",
        op: "DISCARD",
        args: { reason },
        inverseOp: null,
        actor,
        scopeLabel: plan.name,
        idempotencyKey: null,
      });
    });
    return this.board(plan.id);
  }

  async undo(planId: string, actor: string) {
    const plan = await this.mustPlan(planId);
    const last = await this.repo.lastUndoable(this.repo.pool, planId);
    if (!last) throw new MdmError("NOT_UNDOABLE", "Nothing on this plan can be undone", 409);
    await this.repo.withTransaction(async (client) => {
      await this.applyInverse(client, plan, last.inverseOp, last.inverseArgs, actor);
      await this.repo.insertEdit(client, {
        planId,
        label: `Undo · ${last.label}`,
        kind: "UNDO",
        op: last.inverseOp,
        args: last.inverseArgs,
        inverseOp: last.op,
        inverseArgs: last.args,
        actor,
        scopeLabel: plan.name,
        idempotencyKey: null,
      });
    });
    await this.refreshMetrics(planId);
    return this.board(planId);
  }

  async redo(planId: string, actor: string) {
    const edits = await this.repo.edits(planId);
    const last = edits[0] as { kind?: string; inverseOp?: string; inverseArgs?: unknown; label?: string; op?: string; args?: unknown } | undefined;
    if (!last || last.kind !== "UNDO" || !last.inverseOp) throw new MdmError("NOT_UNDOABLE", "Nothing to redo", 409);
    const plan = await this.mustPlan(planId);
    await this.repo.withTransaction(async (client) => {
      await this.applyInverse(client, plan, last.inverseOp!, last.inverseArgs, actor);
      await this.repo.insertEdit(client, {
        planId,
        label: `Redo · ${last.label ?? ""}`,
        kind: "REDO",
        op: last.inverseOp,
        args: last.inverseArgs,
        inverseOp: last.op,
        inverseArgs: last.args,
        actor,
        scopeLabel: plan.name,
        idempotencyKey: null,
      });
    });
    await this.refreshMetrics(planId);
    return this.board(planId);
  }

  async edits(planId: string) {
    await this.mustPlan(planId);
    return { items: await this.repo.edits(planId) };
  }

  async autoPlan(planId: string, actor: string, key: string) {
    this.requireKey(key);
    const existing = await this.repo.findIdempotency(this.repo.pool, key);
    if (existing) return { run: null, plan: await this.board(existing) };
    const started = Date.now();
    const plan = await this.mustEditablePlan(planId);
    await this.repo.withTransaction(async (client) => {
      const locked = await this.repo.lockPlan(client, planId);
      if (!locked) throw new MdmError("RUN_IN_PROGRESS", "A planning run is already in progress", 409);
      const stops = await this.repo.stops(client, planId);
      const routes = await this.repo.routes(client, planId);
      const draft = new Set(routes.filter((route) => route.status === "DRAFT").map((route) => route.id));
      let lockedRespected = 0;
      let manualRespected = 0;
      for (const stop of stops) {
        if (!draft.has(stop.routeId)) continue;
        if (stop.locked) lockedRespected += 1;
        else if (stop.isManuallyPlaced) manualRespected += 1;
        else await this.repo.deleteStop(client, stop.id);
      }
      const built = await this.planFreePool(client, plan, actor, lockedRespected, manualRespected);
      const runId = await this.repo.insertRun(client, {
        planId,
        trigger: "AUTO_PLAN",
        algorithm: "kmeans+2opt",
        actor,
        params: { fillTarget: built.policy.fillTargetPct },
        seed: built.seed,
        policyId: plan.policyId,
        stopsIn: built.stopsIn,
        routesOut: built.routesOut,
        unassignedOut: built.unassigned,
        lockedRespected,
        manualRespected,
        durationMs: Date.now() - started,
        matrixElements: built.elements,
      });
      await this.repo.insertEdit(client, {
        planId,
        label: `Auto-plan respected ${lockedRespected} locked and ${manualRespected} manual stops`,
        kind: "ENGINE",
        op: "AUTO_PLAN",
        args: { runId },
        inverseOp: null,
        actor,
        scopeLabel: plan.name,
        idempotencyKey: key,
      });
    });
    await this.refreshMetrics(planId);
    return { plan: await this.board(planId) };
  }

  async cluster(planId: string, k: number) {
    if (k < 2 || k > 8) throw new MdmError("K_OUT_OF_RANGE", "k must be between 2 and 8", 400, "k");
    const plan = await this.mustPlan(planId);
    const pool = await this.poolStops(plan);
    const coords = new Map(pool.map((stop) => [stop.orderId, { id: stop.orderId, x: stop.x, y: stop.y }]));
    const groups = cluster(pool.map((stop) => stop.orderId), k, coords);
    return { clusters: groups };
  }

  async clustersToRoutes(planId: string, actor: string, groups: string[][]) {
    const plan = await this.mustEditablePlan(planId);
    const policy = await this.requirePolicy(plan.planDate, plan.divisionId);
    await this.repo.withTransaction(async (client) => {
      const terminals = await this.repo.terminals();
      const terminal = terminals.find((row) => row.status === "PUBLISHED") ?? terminals[0];
      if (!terminal) throw new MdmError("NOT_FOUND", "No terminal is available", 404);
      let n = (await this.repo.routes(client, planId)).length;
      for (const group of groups) {
        const ids = group.slice(0, policy.maxStopsPerRoute);
        if (!ids.length) continue;
        n += 1;
        const routeId = await this.repo.insertRoute(client, {
          planId,
          name: routeName(n),
          colour: COLOURS[(n - 1) % COLOURS.length],
          sourceTerminalId: terminal.id,
          terminalSource: "DERIVED",
          vehicleId: null,
          driverId: null,
          tripNo: 1,
          plannedDeparture: atHour(plan.planDate, policy.firstDepartureHour),
          actor,
        });
        let seq = 1;
        for (const orderId of ids) {
          const order = await this.repo.order(client, orderId);
          if (!order || order.qualOutcome !== "QUALIFIED") continue;
          await this.repo.insertStop(client, {
            planId,
            routeId,
            orderId,
            seq: seq++,
            plannedQty: order.qualifiedQty,
            plannedQtyUomId: order.uomId,
            serviceMinutes: policy.defaultServiceMinutes,
            isManuallyPlaced: false,
            placedBy: null,
            rankAtPlacement: order.rankPosition,
          });
          if (plan.kind === "LIVE") await this.repo.setOrderStatus(client, orderId, "ROUTED");
        }
      }
    });
    await this.refreshMetrics(planId);
    return this.board(planId);
  }

  async optimise(planId: string, actor: string) {
    const plan = await this.mustEditablePlan(planId);
    await this.repo.withTransaction(async (client) => {
      const routes = await this.repo.routes(client, planId);
      const stops = await this.repo.stops(client, planId);
      const points = await this.pointsFor(stops, await this.repo.terminals());
      const policy = await this.requirePolicy(plan.planDate, plan.divisionId);
      const matrix = matrixFromPoints(points, policy.averageSpeedKmh);
      for (const route of routes) {
        if (route.status !== "DRAFT") continue;
        const mine = stops.filter((stop) => stop.routeId === route.id);
        const locked = new Set(mine.filter((stop) => stop.locked).map((stop) => stop.orderId));
        const next = twoOpt(route.sourceTerminalId, mine.map((stop) => stop.orderId), matrix, locked);
        const byOrder = new Map(mine.map((stop) => [stop.orderId, stop]));
        for (let i = 0; i < next.length; i++) await this.repo.setSeq(client, byOrder.get(next[i]!)!.id, 10000 + i + 1);
        await this.repo.renumber(client, route.id);
      }
      await this.repo.insertEdit(client, {
        planId,
        label: "Sequenced draft routes",
        kind: "ENGINE",
        op: "OPTIMISE",
        args: {},
        inverseOp: null,
        actor,
        scopeLabel: plan.name,
        idempotencyKey: null,
      });
    });
    await this.refreshMetrics(planId);
    return this.board(planId);
  }

  async createRoute(actor: string, body: { planId: string; sourceTerminalId?: string | null; orderIds?: string[] }) {
    const plan = await this.mustEditablePlan(body.planId);
    const id = await this.repo.withTransaction(async (client) => {
      const terminals = await this.repo.terminals();
      const terminalId = body.sourceTerminalId ?? terminals[0]?.id;
      if (!terminalId) throw new MdmError("VALIDATION", "sourceTerminalId is required", 400, "sourceTerminalId");
      const count = (await this.repo.routes(client, plan.id)).length + 1;
      const policy = await this.requirePolicy(plan.planDate, plan.divisionId);
      const routeId = await this.repo.insertRoute(client, {
        planId: plan.id,
        name: routeName(count),
        colour: COLOURS[(count - 1) % COLOURS.length],
        sourceTerminalId: terminalId,
        terminalSource: body.sourceTerminalId ? "PLANNER" : "DERIVED",
        vehicleId: null,
        driverId: null,
        tripNo: 1,
        plannedDeparture: atHour(plan.planDate, policy.firstDepartureHour),
        actor,
      });
      let seq = 1;
      for (const orderId of body.orderIds ?? []) {
        const order = await this.repo.order(client, orderId);
        if (!order) continue;
        await this.repo.insertStop(client, {
          planId: plan.id,
          routeId,
          orderId,
          seq: seq++,
          plannedQty: order.qualifiedQty,
          plannedQtyUomId: order.uomId,
          serviceMinutes: policy.defaultServiceMinutes,
          isManuallyPlaced: true,
          placedBy: actor,
          rankAtPlacement: order.rankPosition,
        });
        if (plan.kind === "LIVE") await this.repo.setOrderStatus(client, orderId, "ROUTED");
      }
      return routeId;
    });
    await this.refreshMetrics(plan.id);
    return this.routeDto(id);
  }

  async patchRoute(id: string, actor: string, body: { name?: string; colour?: string; sourceTerminalId?: string; plannedDeparture?: string; versionNo: number }) {
    const route = await this.mustRoute(id);
    this.assertRouteEditable(route);
    const sets: string[] = [];
    const values: unknown[] = [];
    const push = (sql: string, value: unknown) => {
      values.push(value);
      sets.push(`${sql} = $${values.length}`);
    };
    if (body.name) push("name", body.name);
    if (body.colour) push("colour", body.colour);
    if (body.sourceTerminalId) {
      push("source_terminal_id", body.sourceTerminalId);
      push("terminal_source", "PLANNER");
    }
    if (body.plannedDeparture) push("planned_departure", body.plannedDeparture);
    if (!sets.length) throw new MdmError("VALIDATION", "No fields to update", 400);
    push("updated_by", actor);
    await this.repo.patchRoute(this.repo.pool, id, body.versionNo, sets, values);
    return this.routeDto(id);
  }

  async deleteRoute(id: string, versionNo: number) {
    const route = await this.mustRoute(id);
    if (route.status !== "DRAFT") throw new MdmError("ROUTE_NOT_DRAFT", "Only a draft route can be deleted", 409);
    if (route.versionNo !== versionNo) throw new MdmError("STALE_VERSION", "Route was changed by someone else", 409);
    const plan = await this.mustPlan(route.planId);
    await this.repo.withTransaction(async (client) => {
      const stops = (await this.repo.stops(client, plan.id)).filter((stop) => stop.routeId === id);
      await this.repo.deleteRoute(client, id);
      if (plan.kind === "LIVE") {
        for (const stop of stops) {
          if (!(await this.repo.orderOnLivePlan(client, stop.orderId))) await this.repo.setOrderStatus(client, stop.orderId, "OPEN");
        }
      }
    });
    await this.refreshMetrics(plan.id);
    return this.board(plan.id);
  }

  async setVehicle(id: string, actor: string, vehicleId: string, versionNo: number) {
    const route = await this.mustRoute(id);
    this.assertRouteEditable(route);
    const preview = await this.vehicleOptions(id);
    const chosen = preview.options.find((option) => option.vehicleId === vehicleId);
    if (chosen?.blocked) {
      throw new MdmError("STATUTORY_BLOCK", chosen.blocked.msg, 422);
    }
    try {
      await this.repo.patchRoute(this.repo.pool, id, versionNo, ["vehicle_id = $1", "updated_by = $2"], [vehicleId, actor]);
    } catch (error) {
      if (isUnique(error)) throw new MdmError("VEHICLE_TAKEN", "That vehicle already has this trip on the plan", 409);
      throw error;
    }
    return this.routeDto(id);
  }

  async setDriver(id: string, actor: string, driverId: string, versionNo: number) {
    const route = await this.mustRoute(id);
    this.assertRouteEditable(route);
    const options = await this.driverOptions(id);
    const chosen = options.options.find((option) => option.driverId === driverId);
    if (chosen?.blocked) throw new MdmError("STATUTORY_BLOCK", chosen.blocked.msg, 422);
    try {
      await this.repo.patchRoute(this.repo.pool, id, versionNo, ["driver_id = $1", "updated_by = $2"], [driverId, actor]);
    } catch (error) {
      if (isUnique(error)) throw new MdmError("DRIVER_TAKEN", "That driver already has this trip on the plan", 409);
      throw error;
    }
    return this.routeDto(id);
  }

  async vehicleOptions(id: string) {
    const route = await this.mustRoute(id);
    const stops = (await this.repo.stops(this.repo.pool, route.planId)).filter((stop) => stop.routeId === id);
    const vehicles = (await this.repo.vehicles()) as VehicleRow[];
    const kl = await this.repo.klFactor();
    const options = vehicles.map((vehicle) => {
      const hits = this.hitsFor(route, stops, vehicle, null, kl);
      const block = statutoryBlock(hits);
      return {
        vehicleId: vehicle.id,
        plate: vehicle.plate,
        vehicleClass: vehicle.vehicleClass,
        reasons: hits.map((hit) => hit.msg),
        blocked: block ? { rule: block.rule, name: block.name, msg: block.msg } : null,
      };
    });
    return { options };
  }

  async driverOptions(id: string) {
    const route = await this.mustRoute(id);
    const stops = (await this.repo.stops(this.repo.pool, route.planId)).filter((stop) => stop.routeId === id);
    const drivers = (await this.repo.drivers()) as DriverRow[];
    const vehicle = ((await this.repo.vehicles()) as VehicleRow[]).find((row) => row.id === route.vehicleId) ?? null;
    const kl = await this.repo.klFactor();
    const today = new Date().toISOString().slice(0, 10);
    const options = drivers.map((driver) => {
      const hits = this.hitsFor(route, stops, vehicle, driver, kl).filter((hit) => hit.rule === "R-DRV-DG");
      if (driver.dlValidTo < today) {
        hits.unshift({ rule: "R-DOC", name: "Driver licence", klass: "STATUTORY", msg: "Driver licence has expired" });
      }
      const block = statutoryBlock(hits);
      return { driverId: driver.id, name: driver.name, reasons: hits.map((hit) => hit.msg), blocked: block };
    });
    return { options };
  }

  async sequence(id: string, versionNo: number) {
    const route = await this.mustRoute(id);
    this.assertRouteEditable(route);
    if (route.versionNo !== versionNo) throw new MdmError("STALE_VERSION", "Route was changed by someone else", 409);
    const plan = await this.mustPlan(route.planId);
    await this.repo.withTransaction(async (client) => {
      const stops = (await this.repo.stops(client, plan.id)).filter((stop) => stop.routeId === id);
      const policy = await this.requirePolicy(plan.planDate, plan.divisionId);
      const matrix = matrixFromPoints(await this.pointsFor(stops, await this.repo.terminals()), policy.averageSpeedKmh);
      const locked = new Set(stops.filter((stop) => stop.locked).map((stop) => stop.orderId));
      const next = twoOpt(route.sourceTerminalId, stops.map((stop) => stop.orderId), matrix, locked);
      const byOrder = new Map(stops.map((stop) => [stop.orderId, stop]));
      for (let i = 0; i < next.length; i++) await this.repo.setSeq(client, byOrder.get(next[i]!)!.id, 10000 + i + 1);
      await this.repo.renumber(client, id);
    });
    await this.refreshMetrics(plan.id);
    return this.routeDto(id);
  }

  async splitRoute(id: string, actor: string, versionNo: number) {
    const route = await this.mustRoute(id);
    this.assertRouteEditable(route);
    if (route.versionNo !== versionNo) throw new MdmError("STALE_VERSION", "Route was changed by someone else", 409);
    const plan = await this.mustPlan(route.planId);
    await this.repo.withTransaction(async (client) => {
      const stops = (await this.repo.stops(client, plan.id)).filter((stop) => stop.routeId === id);
      const cut = Math.ceil(stops.length / 2);
      const moved = stops.slice(cut);
      if (!moved.length) return;
      const count = (await this.repo.routes(client, plan.id)).length + 1;
      const created = await this.repo.insertRoute(client, {
        planId: plan.id,
        name: routeName(count),
        colour: COLOURS[(count - 1) % COLOURS.length],
        sourceTerminalId: route.sourceTerminalId,
        terminalSource: route.terminalSource,
        vehicleId: null,
        driverId: null,
        tripNo: route.tripNo,
        plannedDeparture: route.plannedDeparture,
        actor,
      });
      for (const stop of moved) {
        await this.repo.deleteStop(client, stop.id);
        await this.repo.insertStop(client, {
          planId: plan.id,
          routeId: created,
          orderId: stop.orderId,
          seq: stop.seq,
          plannedQty: stop.plannedQty,
          plannedQtyUomId: stop.plannedQtyUomId,
          serviceMinutes: stop.serviceMinutes,
          isManuallyPlaced: true,
          placedBy: actor,
          rankAtPlacement: stop.rankAtPlacement,
        });
      }
      await this.repo.renumber(client, id);
      await this.repo.renumber(client, created);
    });
    await this.refreshMetrics(plan.id);
    return this.board(plan.id);
  }

  async confirm(id: string, actor: string, key: string, versionNo: number) {
    this.requireKey(key);
    const route = await this.mustRoute(id);
    if (route.status !== "DRAFT") throw new MdmError("VALIDATION", "Only a draft route can be confirmed", 400);
    if (route.versionNo !== versionNo) throw new MdmError("STALE_VERSION", "Route was changed by someone else", 409);
    const plan = await this.mustPlan(route.planId);
    if (plan.kind !== "LIVE") throw new MdmError("NOT_LIVE_PLAN", "A scenario route is not confirmed; promote the scenario", 409);
    const stops = (await this.repo.stops(this.repo.pool, plan.id)).filter((stop) => stop.routeId === id);
    const vehicle = ((await this.repo.vehicles()) as VehicleRow[]).find((row) => row.id === route.vehicleId) ?? null;
    const driver = ((await this.repo.drivers()) as DriverRow[]).find((row) => row.id === route.driverId) ?? null;
    const block = statutoryBlock(this.hitsFor(route, stops, vehicle, driver, await this.repo.klFactor()));
    if (block) throw new MdmError("STATUTORY_BLOCK", block.msg, 422);
    await this.repo.patchRoute(
      this.repo.pool,
      id,
      versionNo,
      ["status = 'CONFIRMED'", "confirmed_at = now()", "confirmed_by = $1", "updated_by = $1"],
      [actor],
    );
    const reserved = await this.reservations.reserveForTrip(actor, key, {
      tripId: route.id,
      routeId: route.id,
      routeStatus: "CONFIRMED",
      planId: plan.id,
      planKind: "LIVE",
      tripNo: route.tripNo,
      plannedDeparture: route.plannedDeparture,
      reserveDate: plan.planDate,
      vehicleId: route.vehicleId,
      homeTerminalId: route.sourceTerminalId,
      divisionId: plan.divisionId,
      orders: stops.map((stop) => ({
        orderId: stop.orderId,
        routeStopId: stop.id,
        shipToLatitude: stop.shipLat,
        shipToLongitude: stop.shipLng,
      })),
    });
    const failed = reserved.outcomes.filter((row) => row.code === "NO_RACKABLE_TERMINAL" || row.code === "UNVERIFIED_NOT_RESERVABLE");
    if (failed.length) {
      await this.reservations.releaseTrip(route.id, actor, `${key}:rollback`, {
        reasonCode: "REL_PLAN_DISCARDED",
        grounds: "Confirmation rolled back because stock could not be reserved",
        reference: route.routeNo,
      }).catch(() => undefined);
      await this.repo.patchRoute(
        this.repo.pool,
        id,
        versionNo + 1,
        ["status = 'DRAFT'", "confirmed_at = null", "confirmed_by = null", "updated_by = $1"],
        [actor],
      );
      throw new MdmError("NO_RACKABLE_TERMINAL", failed[0]!.message, 422);
    }
    await this.repo.withTransaction(async (client) => {
      await this.repo.insertEdit(client, {
        planId: plan.id,
        label: `Confirmed ${route.name}`,
        kind: "EDIT",
        op: "CONFIRM",
        args: { routeId: id },
        inverseOp: null,
        actor,
        scopeLabel: plan.name,
        idempotencyKey: null,
      });
    });
    return { route: await this.routeDto(id), reservations: reserved.reservations };
  }

  async cancel(id: string, actor: string, key: string, reason: string, versionNo: number) {
    this.requireKey(key);
    if (reason.trim().length < 3) throw new MdmError("VALIDATION", "reason is required", 400, "reason");
    const route = await this.mustRoute(id);
    if (route.status === "DISPATCHED" || route.status === "COMPLETED") {
      throw new MdmError("ROUTE_DISPATCHED", "A dispatched route cannot be changed here", 409);
    }
    if (route.status !== "CONFIRMED") throw new MdmError("VALIDATION", "Only a confirmed route is cancelled", 400);
    if (route.versionNo !== versionNo) throw new MdmError("STALE_VERSION", "Route was changed by someone else", 409);
    await this.reservations.releaseTrip(route.id, actor, key, {
      reasonCode: "REL_TRIP_CANCELLED",
      grounds: reason.trim().padEnd(8, "."),
      reference: route.routeNo,
    });
    await this.repo.patchRoute(
      this.repo.pool,
      id,
      versionNo,
      ["status = 'CANCELLED'", "cancelled_at = now()", "cancelled_by = $1", "cancel_reason = $2", "updated_by = $1"],
      [actor, reason.trim()],
    );
    return this.routeDto(id);
  }

  async timeline(id: string) {
    const route = await this.mustRoute(id);
    const plan = await this.mustPlan(route.planId);
    const stops = (await this.repo.stops(this.repo.pool, plan.id)).filter((stop) => stop.routeId === id);
    const policy = await this.requirePolicy(plan.planDate, plan.divisionId);
    const terminals = (await this.repo.terminals()) as TerminalRow[];
    const terminal = terminals.find((row) => row.id === route.sourceTerminalId);
    const matrix = matrixFromPoints(await this.pointsFor(stops, terminals), policy.averageSpeedKmh);
    const departure = new Date(route.plannedDeparture);
    const minutes = departure.getUTCHours() * 60 + departure.getUTCMinutes();
    const timed = timeline({
      departureMinutes: minutes,
      loadingHours: policy.loadingHours,
      terminalId: route.sourceTerminalId,
      terminalName: terminal?.name ?? route.sourceTerminalId,
      stops: stops.map((stop) => ({
        orderId: stop.orderId,
        name: stop.customerName ?? stop.orderNo,
        serviceMinutes: stop.serviceMinutes,
        windowFromMin: null,
        windowToMin: null,
      })),
      matrix,
    });
    return { rows: timed.rows };
  }

  async previewMove(body: { orderIds: string[]; targetRouteId?: string | null; targetSeq?: number | null; toPool?: boolean }) {
    if (body.toPool || !body.targetRouteId) {
      return { targetRouteId: body.targetRouteId ?? null, deltaKm: 0, blocked: null, warnings: [], insertAtSeq: null };
    }
    const route = await this.mustRoute(body.targetRouteId);
    if (route.status === "DISPATCHED" || route.status === "COMPLETED") {
      return { targetRouteId: route.id, blocked: { rule: "LIFECYCLE", name: "Dispatched", msg: `${route.name} is dispatched` }, warnings: [], deltaKm: 0, insertAtSeq: null };
    }
    const plan = await this.mustPlan(route.planId);
    const stops = await this.repo.stops(this.repo.pool, plan.id);
    const mine = stops.filter((stop) => stop.routeId === route.id);
    const policy = await this.requirePolicy(plan.planDate, plan.divisionId);
    const matrix = matrixFromPoints(await this.pointsFor(stops, await this.repo.terminals()), policy.averageSpeedKmh);
    const insertAt = body.targetSeq ?? bestInsertion(route.sourceTerminalId, mine.map((stop) => stop.orderId), body.orderIds[0] ?? "", matrix) + 1;
    const before = lengthKm(route.sourceTerminalId, mine.map((stop) => stop.orderId), matrix);
    const afterIds = mine.map((stop) => stop.orderId);
    afterIds.splice(Math.max(0, insertAt - 1), 0, ...body.orderIds);
    const after = lengthKm(route.sourceTerminalId, afterIds, matrix);
    const vehicle = ((await this.repo.vehicles()) as VehicleRow[]).find((row) => row.id === route.vehicleId) ?? null;
    const trialStops = [...mine, ...stops.filter((stop) => body.orderIds.includes(stop.orderId))];
    const hits = this.hitsFor(route, trialStops, vehicle, null, await this.repo.klFactor());
    const block = statutoryBlock(hits);
    return {
      targetRouteId: route.id,
      deltaKm: Math.round((after - before) * 1000) / 1000,
      utilisationAfter: null,
      blocked: block ? { rule: block.rule, name: block.name, msg: block.msg } : null,
      warnings: hits.filter((hit) => hit.klass === "COMMERCIAL"),
      insertAtSeq: insertAt,
    };
  }

  async commitMove(
    actor: string,
    key: string,
    body: { orderIds: string[]; targetRouteId?: string | null; targetSeq?: number | null; toPool?: boolean; planId: string; planVersionNo: number },
  ) {
    this.requireKey(key);
    const replay = await this.repo.findIdempotency(this.repo.pool, key);
    if (replay) return this.board(replay);
    const plan = await this.mustEditablePlan(body.planId);
    if (plan.versionNo !== body.planVersionNo) throw new MdmError("STALE_VERSION", "Plan was changed by someone else", 409);
    if (!body.orderIds.length) throw new MdmError("VALIDATION", "orderIds is required", 400, "orderIds");
    await this.repo.withTransaction(async (client) => {
      const stops = await this.repo.stops(client, plan.id);
      if (body.toPool || !body.targetRouteId) {
        for (const orderId of body.orderIds) {
          const stop = stops.find((row) => row.orderId === orderId);
          if (!stop) continue;
          const route = await this.repo.route(client, stop.routeId);
          if (route) this.assertRouteEditable(route);
          await this.repo.deleteStop(client, stop.id);
          await this.repo.renumber(client, stop.routeId);
          if (plan.kind === "LIVE" && !(await this.repo.orderOnLivePlan(client, orderId))) {
            await this.repo.setOrderStatus(client, orderId, "OPEN");
          }
        }
        await this.repo.insertEdit(client, {
          planId: plan.id,
          label: `Returned ${body.orderIds.length} stops to the pool`,
          kind: "EDIT",
          op: "REMOVE_STOP",
          args: { orderIds: body.orderIds },
          inverseOp: "PLACE_STOP",
          inverseArgs: { orderIds: body.orderIds, targetRouteId: stops.find((stop) => body.orderIds.includes(stop.orderId))?.routeId },
          actor,
          scopeLabel: plan.name,
          idempotencyKey: key,
        });
        return;
      }
      const target = await this.repo.route(client, body.targetRouteId);
      if (!target || target.planId !== plan.id) throw new MdmError("NOT_FOUND", "Route was not found", 404);
      this.assertRouteEditable(target);
      const policy = await this.requirePolicy(plan.planDate, plan.divisionId);
      let seq = body.targetSeq ?? (stops.filter((stop) => stop.routeId === target.id).length + 1);
      for (const orderId of body.orderIds) {
        const existing = stops.find((stop) => stop.orderId === orderId);
        if (existing) {
          const from = await this.repo.route(client, existing.routeId);
          if (from) this.assertRouteEditable(from);
          await this.repo.deleteStop(client, existing.id);
          await this.repo.renumber(client, existing.routeId);
        }
        const order = await this.repo.order(client, orderId);
        if (!order) throw new MdmError("NOT_FOUND", "Order was not found", 404, "orderId");
        await this.repo.insertStop(client, {
          planId: plan.id,
          routeId: target.id,
          orderId,
          seq: 10000 + seq,
          plannedQty: order.qualifiedQty,
          plannedQtyUomId: order.uomId,
          serviceMinutes: policy.defaultServiceMinutes,
          isManuallyPlaced: true,
          placedBy: actor,
          rankAtPlacement: order.rankPosition,
        });
        seq += 1;
        if (plan.kind === "LIVE") await this.repo.setOrderStatus(client, orderId, "ROUTED");
      }
      await this.repo.renumber(client, target.id);
      const placed = (await this.repo.stops(client, plan.id)).filter((stop) => stop.routeId === target.id);
      const vehicle = ((await this.repo.vehicles()) as VehicleRow[]).find((row) => row.id === target.vehicleId) ?? null;
      const block = statutoryBlock(this.hitsFor(target, placed, vehicle, null, await this.repo.klFactor()));
      if (block) throw new MdmError("STATUTORY_BLOCK", block.msg, 422);
      await this.repo.bumpPlan(client, plan.id, plan.versionNo, actor);
      await this.repo.insertEdit(client, {
        planId: plan.id,
        label: `Moved ${body.orderIds.length} stops to ${target.name}`,
        kind: "EDIT",
        op: "PLACE_STOP",
        args: { orderIds: body.orderIds, targetRouteId: target.id },
        inverseOp: "REMOVE_STOP",
        inverseArgs: { orderIds: body.orderIds },
        actor,
        scopeLabel: plan.name,
        routesTouched: 1,
        idempotencyKey: key,
      });
    });
    if (body.targetRouteId) {
      const target = await this.mustRoute(body.targetRouteId);
      if (target.status === "CONFIRMED" && plan.kind === "LIVE") await this.syncRouteReservations(target, plan, actor, key);
    }
    await this.refreshMetrics(plan.id);
    return this.board(plan.id);
  }

  async splitOrder(orderId: string, actor: string, carryQty: number, reason: string, versionNo: number) {
    if (reason.trim().length < 8) throw new MdmError("VALIDATION", "reason must be at least 8 characters", 400, "reason");
    const created = await this.repo.withTransaction(async (client) => {
      const order = await this.repo.order(client, orderId);
      if (!order) throw new MdmError("NOT_FOUND", "Order was not found", 404);
      if (order.versionNo !== versionNo) throw new MdmError("STALE_VERSION", "Order was changed by someone else", 409);
      if (!(carryQty > 0) || carryQty >= order.qualifiedQty) {
        throw new MdmError("SPLIT_NOT_NEEDED", "Carry quantity must be less than the qualified quantity", 400);
      }
      const remainder = Math.round((order.qualifiedQty - carryQty) * 1000) / 1000;
      const parentValue = Math.round(order.orderValue * (carryQty / order.qualifiedQty) * 100) / 100;
      const childValue = Math.round((order.orderValue - parentValue) * 100) / 100;
      await this.repo.setOrderQty(client, order.id, carryQty, parentValue, order.versionNo);
      const childId = await this.repo.allocate(client, "ORD");
      await this.repo.insertChildOrder(client, order.id, childId, remainder, childValue, actor);
      return { parentId: order.id, childId };
    });
    return created;
  }

  async policy(asOf: string | null, divisionId: string | null) {
    if (asOf && !/^\d{4}-\d{2}-\d{2}/.test(asOf)) throw new MdmError("ASOF_INVALID", "asOf must be an ISO date", 400, "asOf");
    const row = await this.requirePolicy(asOf, divisionId);
    return { ...numbers(row), id: row.id, code: row.code, name: row.name, versionNo: row.versionNo, resolvedVersionId: row.id };
  }

  async exportCsv(planId: string) {
    const board = await this.board(planId);
    const lines = ["route,seq,order,customer,qty,uom,arrival"];
    for (const route of board.routes) {
      for (const stop of route.stops) {
        lines.push([route.name, stop.seq, stop.orderNo, stop.customerName ?? "", stop.plannedQty, stop.plannedQtyUom, stop.plannedArrival ?? ""].join(","));
      }
    }
    return lines.join("\n");
  }

  private async planFreePool(client: PoolClient, plan: PlanRow, actor: string, lockedRespected: number, manualRespected: number) {
    const policy = await this.requirePolicy(plan.planDate, plan.divisionId);
    const pool = (await this.repo.unassignedOrders(plan.id, plan.divisionId)) as PoolRow[];
    const vehicles = (await this.repo.vehicles()) as VehicleRow[];
    const terminals = (await this.repo.terminals()) as TerminalRow[];
    const kl = await this.repo.klFactor();
    const today = plan.planDate;
    const legal = vehicles.filter((vehicle) => !expired(vehicle, today));
    const origin = terminals[0];
    const points: GeoPoint[] = [];
    for (const terminal of terminals) points.push({ id: terminal.id, latitude: terminal.latitude, longitude: terminal.longitude });
    const enginePool: PoolStop[] = pool.map((row, index) => {
      const lat = row.shipLat ?? origin?.latitude ?? 0;
      const lng = row.shipLng ?? origin?.longitude ?? 0;
      points.push({ id: row.orderId, latitude: lat, longitude: lng });
      const projected = projectKm(lat, lng, origin?.latitude ?? lat, origin?.longitude ?? lng);
      return {
        orderId: row.orderId,
        rank: row.rankPosition ?? index + 1,
        qtyKl: toKl(row.qualifiedQty, row.factorToBase, kl),
        x: projected.x,
        y: projected.y,
        dgClass: row.dgProfile,
        productGroup: row.materialGroup,
        riskBand: row.riskBand,
        density15c: row.density15c ?? 832,
        value: row.orderValue,
      };
    });
    const matrix = matrixFromPoints(points, policy.averageSpeedKmh);
    const materialByOrder = new Map(pool.map((row) => [row.orderId, row.materialCode]));
    const nums = numbers(policy);
    const result = autoPlan({
      pool: enginePool,
      fleet: legal.map((vehicle) => ({
        id: vehicle.id,
        capacityKl: toKl(vehicle.capacity, vehicle.capacityFactor, kl),
        hazmatClass: vehicle.hazmatClass,
        homeTerminalId: vehicle.homeTerminalId,
      })),
      policy: nums,
      matrix,
      lockedRespected,
      manualRespected,
      deriveTerminal: (stop, truck) => {
        const derived = deriveTerminal({
          materialCode: materialByOrder.get(stop.orderId) ?? "",
          terminals: terminals.map((terminal) => ({
            id: terminal.id,
            code: terminal.code,
            name: terminal.name,
            products: terminal.products ?? [],
            isActive: terminal.status === "PUBLISHED",
          })),
          distanceKm: (terminalId) => matrix.km(stop.orderId, terminalId),
          homeTerminalId: truck.homeTerminalId,
          homeBiasKm: policy.homeTerminalBiasKm,
        });
        return derived.outcome === "DERIVED" ? derived.terminalId : null;
      },
    });
    let n = (await this.repo.routes(client, plan.id)).filter((route) => route.status !== "CANCELLED").length;
    for (const built of result.routes) {
      n += 1;
      const routeId = await this.repo.insertRoute(client, {
        planId: plan.id,
        name: routeName(n),
        colour: COLOURS[(n - 1) % COLOURS.length],
        sourceTerminalId: built.terminalId,
        terminalSource: "DERIVED",
        vehicleId: built.vehicleId,
        driverId: null,
        tripNo: built.tripNo,
        plannedDeparture: atHour(plan.planDate, built.departureHour),
        actor,
      });
      let seq = 1;
      for (const orderId of built.orderIds) {
        const order = pool.find((row) => row.orderId === orderId);
        if (!order) continue;
        await this.repo.insertStop(client, {
          planId: plan.id,
          routeId,
          orderId,
          seq: seq++,
          plannedQty: order.qualifiedQty,
          plannedQtyUomId: order.uomId,
          serviceMinutes: policy.defaultServiceMinutes,
          isManuallyPlaced: false,
          placedBy: null,
          rankAtPlacement: order.rankPosition,
        });
        if (plan.kind === "LIVE") await this.repo.setOrderStatus(client, orderId, "ROUTED");
      }
    }
    return {
      policy: nums,
      seed: enginePool.map((stop) => stop.orderId).join(","),
      stopsIn: enginePool.length,
      routesOut: result.routes.length,
      unassigned: result.unassigned.length + result.unsourceable.length,
      elements: matrix.elements,
    };
  }

  private async applyPromotion(client: PoolClient, live: PlanRow, scenario: PlanRow, actor: string) {
    const scenarioStops = await this.repo.stops(client, scenario.id);
    const liveStops = await this.repo.stops(client, live.id);
    const scenarioOrders = new Set(scenarioStops.map((stop) => stop.orderId));
    for (const stop of liveStops) {
      if (scenarioOrders.has(stop.orderId)) continue;
      const route = await this.repo.route(client, stop.routeId);
      if (route && (route.status === "DISPATCHED" || route.status === "COMPLETED")) {
        throw new MdmError("ROUTE_DISPATCHED", `${route.name} is dispatched`, 409);
      }
      await this.repo.deleteStop(client, stop.id);
      if (route) await this.repo.renumber(client, route.id);
      if (!(await this.repo.orderOnLivePlan(client, stop.orderId))) await this.repo.setOrderStatus(client, stop.orderId, "OPEN");
    }
    const liveRoutes = await this.repo.routes(client, live.id);
    for (const stop of scenarioStops) {
      const source = (await this.repo.routes(client, scenario.id)).find((route) => route.id === stop.routeId);
      if (!source) continue;
      let target: RouteRow | null =
        liveRoutes.find((route) => route.vehicleId && route.vehicleId === source.vehicleId && route.tripNo === source.tripNo) ?? null;
      if (!target) {
        const count = liveRoutes.length + 1;
        const created = await this.repo.insertRoute(client, {
          planId: live.id,
          name: routeName(count),
          colour: source.colour,
          sourceTerminalId: source.sourceTerminalId,
          terminalSource: source.terminalSource,
          vehicleId: source.vehicleId,
          driverId: source.driverId,
          tripNo: source.tripNo,
          plannedDeparture: source.plannedDeparture,
          actor,
        });
        target = await this.repo.route(client, created);
        if (target) liveRoutes.push(target);
      }
      if (!target) continue;
      const already = (await this.repo.stops(client, live.id)).find((row) => row.orderId === stop.orderId);
      if (already) {
        if (already.routeId !== target.id) {
          await this.repo.deleteStop(client, already.id);
          await this.repo.renumber(client, already.routeId);
        } else continue;
      }
      await this.repo.insertStop(client, {
        planId: live.id,
        routeId: target.id,
        orderId: stop.orderId,
        seq: 10000 + stop.seq,
        plannedQty: stop.plannedQty,
        plannedQtyUomId: stop.plannedQtyUomId,
        serviceMinutes: stop.serviceMinutes,
        isManuallyPlaced: stop.isManuallyPlaced,
        placedBy: stop.placedBy,
        rankAtPlacement: stop.rankAtPlacement,
        locked: stop.locked,
      });
      await this.repo.renumber(client, target.id);
      await this.repo.setOrderStatus(client, stop.orderId, "ROUTED");
    }
  }

  private async syncLiveReservations(planId: string, actor: string, key: string) {
    const plan = await this.mustPlan(planId);
    const routes = await this.repo.routes(this.repo.pool, planId);
    for (const route of routes) {
      if (route.status === "CONFIRMED") await this.syncRouteReservations(route, plan, actor, `${key}:${route.id}`);
    }
  }

  private async syncRouteReservations(route: RouteRow, plan: PlanRow, actor: string, key: string) {
    const stops = (await this.repo.stops(this.repo.pool, plan.id)).filter((stop) => stop.routeId === route.id);
    const listed = await this.reservations.list(new URLSearchParams({ routeId: route.id, pageSize: "100" }));
    const liveOrders = new Set(stops.map((stop) => stop.orderId));
    for (const row of listed.items) {
      if (liveOrders.has(row.orderId) || row.status === "RELEASED") continue;
      await this.reservations.release(row.id, actor, `${key}:rel:${row.id}`, {
        reasonCode: "REL_STOP_UNASSIGNED",
        grounds: "Stop removed from the confirmed route",
        reference: route.routeNo,
        versionNo: row.versionNo,
      });
    }
    if (!stops.length) return;
    await this.reservations.reserveForTrip(actor, `${key}:rsv`, {
      tripId: route.id,
      routeId: route.id,
      routeStatus: "CONFIRMED",
      planId: plan.id,
      planKind: "LIVE",
      tripNo: route.tripNo,
      plannedDeparture: route.plannedDeparture,
      reserveDate: plan.planDate,
      vehicleId: route.vehicleId,
      homeTerminalId: route.sourceTerminalId,
      divisionId: plan.divisionId,
      orders: stops.map((stop) => ({
        orderId: stop.orderId,
        routeStopId: stop.id,
        shipToLatitude: stop.shipLat,
        shipToLongitude: stop.shipLng,
      })),
    });
  }

  private async applyInverse(client: PoolClient, plan: PlanRow, op: string, args: unknown, actor: string) {
    const body = (args ?? {}) as { orderIds?: string[]; targetRouteId?: string };
    if (op === "REMOVE_STOP") {
      for (const orderId of body.orderIds ?? []) {
        const stops = await this.repo.stops(client, plan.id);
        const stop = stops.find((row) => row.orderId === orderId);
        if (!stop) continue;
        await this.repo.deleteStop(client, stop.id);
        await this.repo.renumber(client, stop.routeId);
      }
      return;
    }
    if (op === "PLACE_STOP" && body.targetRouteId) {
      const policy = await this.requirePolicy(plan.planDate, plan.divisionId);
      let seq = 10000;
      for (const orderId of body.orderIds ?? []) {
        const order = await this.repo.order(client, orderId);
        if (!order) continue;
        await this.repo.insertStop(client, {
          planId: plan.id,
          routeId: body.targetRouteId,
          orderId,
          seq: seq++,
          plannedQty: order.qualifiedQty,
          plannedQtyUomId: order.uomId,
          serviceMinutes: policy.defaultServiceMinutes,
          isManuallyPlaced: true,
          placedBy: actor,
          rankAtPlacement: order.rankPosition,
        });
      }
      await this.repo.renumber(client, body.targetRouteId);
    }
  }

  private async copyRoutes(client: PoolClient, fromPlanId: string, toPlanId: string, actor: string) {
    const routes = await this.repo.routes(client, fromPlanId);
    const stops = await this.repo.stops(client, fromPlanId);
    for (const route of routes) {
      const created = await this.repo.insertRoute(client, {
        planId: toPlanId,
        routeNo: undefined,
        name: route.name,
        colour: route.colour,
        sourceTerminalId: route.sourceTerminalId,
        terminalSource: route.terminalSource,
        vehicleId: route.vehicleId,
        driverId: route.driverId,
        tripNo: route.tripNo,
        plannedDeparture: route.plannedDeparture,
        actor,
      });
      for (const stop of stops.filter((row) => row.routeId === route.id)) {
        await this.repo.insertStop(client, {
          planId: toPlanId,
          routeId: created,
          orderId: stop.orderId,
          seq: stop.seq,
          plannedQty: stop.plannedQty,
          plannedQtyUomId: stop.plannedQtyUomId,
          serviceMinutes: stop.serviceMinutes,
          locked: stop.locked,
          isManuallyPlaced: stop.isManuallyPlaced,
          placedBy: stop.placedBy,
          rankAtPlacement: stop.rankAtPlacement,
        });
      }
    }
  }

  private async board(id: string) {
    const plan = await this.mustPlan(id);
    const routes = await this.repo.routes(this.repo.pool, id);
    const stops = await this.repo.stops(this.repo.pool, id);
    const pool = (await this.repo.unassignedOrders(id, plan.divisionId)) as PoolRow[];
    const measured = await this.measure(id);
    const policy = await this.requirePolicy(plan.planDate, plan.divisionId);
    return {
      id: plan.id,
      name: plan.name,
      kind: plan.kind,
      planDate: plan.planDate,
      divisionId: plan.divisionId,
      parentPlanId: plan.parentPlanId,
      status: plan.status,
      isEditable: plan.status === "OPEN",
      policyId: policy.id,
      policyVersionNo: policy.versionNo,
      metrics: measured,
      canPromote: plan.kind === "SCENARIO" && plan.status === "OPEN",
      versionNo: plan.versionNo,
      routes: await Promise.all(routes.map((route) => this.routeView(route, stops.filter((stop) => stop.routeId === route.id)))),
      pool: pool.map((row, index) => ({
        orderId: row.orderId,
        orderNo: row.orderNo,
        customerName: row.customerName,
        materialCode: row.materialCode,
        qualifiedQty: row.qualifiedQty,
        uomCode: row.uomCode,
        rank: row.rankPosition ?? index + 1,
        riskBand: row.riskBand,
      })),
    };
  }

  private async routeDto(id: string) {
    const route = await this.mustRoute(id);
    const stops = (await this.repo.stops(this.repo.pool, route.planId)).filter((stop) => stop.routeId === id);
    return this.routeView(route, stops);
  }

  private async routeView(route: RouteRow, stops: StopRow[]) {
    const vehicles = (await this.repo.vehicles()) as VehicleRow[];
    const drivers = (await this.repo.drivers()) as DriverRow[];
    const vehicle = vehicles.find((row) => row.id === route.vehicleId) ?? null;
    const driver = drivers.find((row) => row.id === route.driverId) ?? null;
    const kl = await this.repo.klFactor();
    const hits = this.hitsFor(route, stops, vehicle, driver, kl);
    const plan = await this.mustPlan(route.planId);
    const policy = await this.requirePolicy(plan.planDate, plan.divisionId);
    const terminals = (await this.repo.terminals()) as TerminalRow[];
    const matrix = matrixFromPoints(await this.pointsFor(stops, terminals), policy.averageSpeedKmh);
    const qtyKl = stops.reduce((sum, stop) => sum + toKl(stop.plannedQty, stop.factorToBase, kl), 0);
    const metrics = routeMetrics({
      terminalId: route.sourceTerminalId,
      stopIds: stops.map((stop) => stop.orderId),
      qtyKl,
      capacityKl: vehicle ? toKl(vehicle.capacity, vehicle.capacityFactor, kl) : null,
      tareKg: vehicle?.tareKg ?? 0,
      densityStops: stops.map((stop) => ({ qtyKl: toKl(stop.plannedQty, stop.factorToBase, kl), density15c: stop.density15c ?? 832 })),
      value: stops.reduce((sum, stop) => sum + stop.orderValue, 0),
      hours: policy.loadingHours + stops.reduce((sum, stop) => sum + stop.serviceMinutes, 0) / 60,
      policy: numbers(policy),
      matrix,
      violationCount: hits.length,
      statutoryCount: hits.filter((hit) => hit.klass === "STATUTORY").length,
    });
    const terminal = terminals.find((row) => row.id === route.sourceTerminalId);
    return {
      id: route.id,
      routeNo: route.routeNo,
      name: route.name,
      colour: route.colour,
      sourceTerminalId: route.sourceTerminalId,
      sourceTerminalName: terminal?.name ?? null,
      terminalSource: route.terminalSource,
      vehicleId: route.vehicleId,
      vehicleReg: vehicle?.plate ?? null,
      driverId: route.driverId,
      driverName: driver?.name ?? null,
      tripNo: route.tripNo,
      plannedDeparture: route.plannedDeparture,
      plannedReturn: route.plannedReturn,
      status: route.status,
      isEditable: route.status === "DRAFT" || route.status === "CONFIRMED",
      metrics,
      violations: hits,
      statutoryViolationCount: hits.filter((hit) => hit.klass === "STATUTORY").length,
      manualEditCount: route.manualEditCount,
      lockedStopCount: stops.filter((stop) => stop.locked).length,
      versionNo: route.versionNo,
      stops: stops.map((stop) => ({
        id: stop.id,
        orderId: stop.orderId,
        orderNo: stop.orderNo,
        seq: stop.seq,
        customerName: stop.customerName,
        materialCode: stop.materialCode,
        dgClass: stop.dgProfile,
        plannedQty: stop.plannedQty,
        plannedQtyUom: stop.uomCode,
        plannedArrival: stop.plannedArrival,
        serviceMinutes: stop.serviceMinutes,
        windowStatus: stop.windowStatus,
        riskBand: stop.riskBand,
        rank: stop.rankPosition,
        rankAtPlacement: stop.rankAtPlacement,
        locked: stop.locked,
        isManuallyPlaced: stop.isManuallyPlaced,
        placedBy: stop.placedBy,
      })),
    };
  }

  private async measure(planId: string) {
    const routes = await this.repo.routes(this.repo.pool, planId);
    const stops = await this.repo.stops(this.repo.pool, planId);
    const plan = await this.mustPlan(planId);
    const pool = await this.repo.unassignedOrders(planId, plan.divisionId);
    let km = 0;
    let hours = 0;
    let volume = 0;
    let cost = 0;
    let value = 0;
    let violations = 0;
    const kl = await this.repo.klFactor();
    const vehicles = (await this.repo.vehicles()) as VehicleRow[];
    const policy = await this.requirePolicy(plan.planDate, plan.divisionId);
    const matrix = matrixFromPoints(await this.pointsFor(stops, await this.repo.terminals()), policy.averageSpeedKmh);
    for (const route of routes) {
      const mine = stops.filter((stop) => stop.routeId === route.id);
      const vehicle = vehicles.find((row) => row.id === route.vehicleId) ?? null;
      const qty = mine.reduce((sum, stop) => sum + toKl(stop.plannedQty, stop.factorToBase, kl), 0);
      const metrics = routeMetrics({
        terminalId: route.sourceTerminalId,
        stopIds: mine.map((stop) => stop.orderId),
        qtyKl: qty,
        capacityKl: vehicle ? toKl(vehicle.capacity, vehicle.capacityFactor, kl) : null,
        tareKg: vehicle?.tareKg ?? 0,
        densityStops: mine.map((stop) => ({ qtyKl: toKl(stop.plannedQty, stop.factorToBase, kl), density15c: stop.density15c ?? 832 })),
        value: mine.reduce((sum, stop) => sum + stop.orderValue, 0),
        hours: policy.loadingHours + mine.reduce((sum, stop) => sum + stop.serviceMinutes, 0) / 60,
        policy: numbers(policy),
        matrix,
        violationCount: 0,
        statutoryCount: 0,
      });
      km += metrics.km;
      hours += metrics.hours;
      volume += metrics.volumeKl;
      cost += metrics.cost;
      value += metrics.value;
      violations += this.hitsFor(route, mine, vehicle, null, kl).length;
    }
    const atRisk = (pool as PoolRow[]).filter((row) => row.riskBand === "critical" || row.riskBand === "high").length;
    return {
      routes: routes.length,
      stops: stops.length,
      unassigned: pool.length,
      atRiskUnserved: atRisk,
      km: Math.round(km * 1000) / 1000,
      hours: Math.round(hours * 1000) / 1000,
      volumeKl: Math.round(volume * 1000) / 1000,
      cost: Math.round(cost * 100) / 100,
      value: Math.round(value * 100) / 100,
      violations,
    };
  }

  private async refreshMetrics(planId: string) {
    const measured = await this.measure(planId);
    const plan = await this.mustPlan(planId);
    await this.repo.replaceMetrics(this.repo.pool, planId, [
      {
        routeId: null,
        routes: measured.routes,
        stops: measured.stops,
        unassigned: measured.unassigned,
        atRisk: measured.atRiskUnserved,
        km: measured.km,
        hours: measured.hours,
        volumeKl: measured.volumeKl,
        capacityKl: null,
        utilisation: null,
        ladenWeightKg: null,
        gvwKg: null,
        cost: measured.cost,
        co2eKg: null,
        value: measured.value,
        violations: measured.violations,
        statutory: 0,
        policyId: plan.policyId,
      },
    ]);
  }

  private hitsFor(route: RouteRow, stops: StopRow[], vehicle: VehicleRow | null, driver: DriverRow | null, kl: number): RuleHit[] {
    const today = new Date().toISOString().slice(0, 10);
    return evaluateRoute({
      stops: stops.map((stop) => ({
        qtyKl: toKl(stop.plannedQty, stop.factorToBase, kl),
        dgClass: stop.dgProfile,
        productGroup: stop.materialGroup,
        density15c: stop.density15c ?? 832,
        windowStatus: (stop.windowStatus as "OK" | "EARLY" | "LATE" | null) ?? null,
      })),
      capacityKl: vehicle ? toKl(vehicle.capacity, vehicle.capacityFactor, kl) : null,
      tareKg: vehicle?.tareKg ?? 0,
      gvwKg: vehicle?.gvwKg ?? null,
      hazmatClass: vehicle?.hazmatClass ?? null,
      vehicleReg: vehicle?.plate ?? null,
      fitnessExpiry: vehicle?.fitnessExpiry ?? null,
      permitExpiry: vehicle?.permitExpiry ?? null,
      insuranceExpiry: vehicle?.insuranceExpiry ?? null,
      asOfDate: today,
      driverHazEndorsed: driver ? driver.hazEndorsed : null,
      driverHazTo: driver?.hazTo ?? null,
      ptlMinUtilisation: 0.6,
    });
  }

  private async poolStops(plan: PlanRow) {
    const pool = (await this.repo.unassignedOrders(plan.id, plan.divisionId)) as PoolRow[];
    const terminals = (await this.repo.terminals()) as TerminalRow[];
    const origin = terminals[0];
    return pool.map((row) => {
      const lat = row.shipLat ?? origin?.latitude ?? 0;
      const lng = row.shipLng ?? origin?.longitude ?? 0;
      const projected = projectKm(lat, lng, origin?.latitude ?? lat, origin?.longitude ?? lng);
      return { ...row, x: projected.x, y: projected.y };
    });
  }

  private async pointsFor(stops: StopRow[], terminals: TerminalRow[]): Promise<GeoPoint[]> {
    const points: GeoPoint[] = terminals.map((terminal) => ({
      id: terminal.id,
      latitude: terminal.latitude,
      longitude: terminal.longitude,
    }));
    for (const stop of stops) {
      points.push({
        id: stop.orderId,
        latitude: stop.shipLat ?? terminals[0]?.latitude ?? 0,
        longitude: stop.shipLng ?? terminals[0]?.longitude ?? 0,
      });
    }
    return points;
  }

  private async mustPlan(id: string) {
    const plan = await this.repo.getPlan(this.repo.pool, id);
    if (!plan) throw new MdmError("NOT_FOUND", "Plan was not found", 404);
    return plan;
  }

  private async mustEditablePlan(id: string) {
    const plan = await this.mustPlan(id);
    if (plan.status !== "OPEN") throw new MdmError("VALIDATION", "This plan is closed", 409);
    return plan;
  }

  private async mustRoute(id: string) {
    const route = await this.repo.route(this.repo.pool, id);
    if (!route) throw new MdmError("NOT_FOUND", "Route was not found", 404);
    return route;
  }

  private assertRouteEditable(route: RouteRow) {
    if (route.status === "DISPATCHED" || route.status === "COMPLETED") {
      throw new MdmError("ROUTE_DISPATCHED", "A dispatched route cannot be changed here", 409);
    }
    if (route.status === "CANCELLED") throw new MdmError("VALIDATION", "A cancelled route cannot be changed", 409);
  }

  private async requirePolicy(asOf: string | null, divisionId: string | null) {
    const policy = await this.repo.policy(asOf, divisionId);
    if (!policy) throw new MdmError("NOT_FOUND", "No planning policy is in force", 404);
    return policy;
  }

  private requireKey(key: string) {
    if (!key.trim()) throw new MdmError("IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key header is required", 400, "Idempotency-Key");
  }
}

function numbers(row: PolicyRow): PlanningPolicyNumbers {
  return {
    averageSpeedKmh: row.averageSpeedKmh,
    loadingHours: row.loadingHours,
    defaultServiceMinutes: row.defaultServiceMinutes,
    costPerKm: row.costPerKm,
    costPerHour: row.costPerHour,
    co2ePerKm: row.co2ePerKm,
    fillTargetPct: row.fillTargetPct,
    maxStopsPerRoute: row.maxStopsPerRoute,
    clusterRadiusKm: row.clusterRadiusKm,
    maxRouteHours: row.maxRouteHours,
    ptlMinUtilisation: row.ptlMinUtilisation,
    tripsPerShift: row.tripsPerShift,
    tripTurnaroundMinutes: row.tripTurnaroundMinutes,
    firstDepartureHour: row.firstDepartureHour,
    secondDepartureHour: row.secondDepartureHour,
    riskBonusCriticalKm: row.riskBonusCriticalKm,
    riskBonusHighKm: row.riskBonusHighKm,
  };
}

function toKl(qty: number, factorToBase: number, klFactor: number): number {
  if (!(klFactor > 0)) return qty;
  return (qty * factorToBase) / klFactor;
}

function atHour(planDate: string, hour: number): string {
  const whole = Math.max(0, Math.min(23, Math.floor(hour)));
  const minutes = Math.max(0, Math.min(59, Math.round((hour - Math.floor(hour)) * 60)));
  return `${planDate}T${String(whole).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00.000Z`;
}

function routeName(n: number): string {
  return `Route ${String.fromCharCode(64 + ((n - 1) % 26) + 1)}`;
}

function expired(vehicle: VehicleRow, today: string): boolean {
  return [vehicle.fitnessExpiry, vehicle.permitExpiry, vehicle.insuranceExpiry].some((day) => day != null && day < today);
}

function isUnique(error: unknown): boolean {
  return typeof error === "object" && error != null && "code" in error && (error as { code?: string }).code === "23505";
}
