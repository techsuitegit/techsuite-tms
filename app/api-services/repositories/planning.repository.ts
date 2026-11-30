import type { Pool, PoolClient } from "pg";

import { MdmError } from "../errors/mdm-error";
import { allocateGindexId } from "../services/allocate-gindex";

type Db = Pool | PoolClient;

export type PlanRow = {
  id: string;
  planDate: string;
  divisionId: string | null;
  kind: string;
  name: string;
  parentPlanId: string | null;
  forkedAt: string | null;
  forkedBy: string | null;
  status: string;
  promotedAt: string | null;
  promotedBy: string | null;
  promotedIntoPlanId: string | null;
  discardReason: string | null;
  note: string | null;
  seq: number;
  policyId: string;
  versionNo: number;
};

export type RouteRow = {
  id: string;
  planId: string;
  routeNo: string;
  name: string;
  colour: string;
  sourceTerminalId: string;
  terminalSource: string;
  vehicleId: string | null;
  driverId: string | null;
  tripNo: number;
  plannedDeparture: string;
  plannedReturn: string | null;
  isPacked: boolean;
  crates: number | null;
  status: string;
  confirmedAt: string | null;
  confirmedBy: string | null;
  dispatchedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  optimiserRunId: string | null;
  manualEditCount: number;
  versionNo: number;
};

export type StopRow = {
  id: string;
  planId: string;
  routeId: string;
  orderId: string;
  orderNo: string;
  customerName: string | null;
  customerCode: string;
  seq: number;
  plannedQty: number;
  plannedQtyUomId: string;
  uomCode: string;
  factorToBase: number;
  plannedArrival: string | null;
  plannedDeparture: string | null;
  serviceMinutes: number;
  windowStatus: string | null;
  locked: boolean;
  isManuallyPlaced: boolean;
  placedBy: string | null;
  rankAtPlacement: number | null;
  materialCode: string;
  materialName: string;
  materialGroup: string | null;
  dgProfile: string | null;
  density15c: number | null;
  orderValue: number;
  riskBand: string | null;
  rankPosition: number | null;
  versionNo: number;
  shipLat: number | null;
  shipLng: number | null;
};

export type PolicyRow = {
  id: string;
  code: string;
  name: string;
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
  homeTerminalBiasKm: number;
  riskBonusCriticalKm: number;
  riskBonusHighKm: number;
  divisionId: string | null;
  versionNo: number;
  validFrom: string;
};

const PLAN_COLS = `
  id, plan_date::text as "planDate", division_id as "divisionId", kind, name,
  parent_plan_id as "parentPlanId", forked_at::text as "forkedAt", forked_by as "forkedBy",
  status, promoted_at::text as "promotedAt", promoted_by as "promotedBy",
  promoted_into_plan_id as "promotedIntoPlanId", discard_reason as "discardReason", note,
  seq, policy_id as "policyId", version_no as "versionNo"
`;

const ROUTE_COLS = `
  id, plan_id as "planId", route_no as "routeNo", name, colour,
  source_terminal_id as "sourceTerminalId", terminal_source as "terminalSource",
  vehicle_id as "vehicleId", driver_id as "driverId", trip_no as "tripNo",
  planned_departure::text as "plannedDeparture", planned_return::text as "plannedReturn",
  is_packed as "isPacked", crates, status,
  confirmed_at::text as "confirmedAt", confirmed_by as "confirmedBy",
  dispatched_at::text as "dispatchedAt", cancelled_at::text as "cancelledAt",
  cancel_reason as "cancelReason", optimiser_run_id as "optimiserRunId",
  manual_edit_count as "manualEditCount", version_no as "versionNo"
`;

export class PlanningRepository {
  constructor(readonly pool: Pool) {}

  async allocate(db: Db, code: string) {
    return allocateGindexId(db, code);
  }

  async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const result = await fn(client);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  async lockPlan(client: PoolClient, planId: string): Promise<boolean> {
    const result = await client.query<{ locked: boolean }>(
      `select pg_try_advisory_xact_lock(hashtext($1)) as locked`,
      [planId],
    );
    return Boolean(result.rows[0]?.locked);
  }

  async policy(asOf: string | null, divisionId: string | null): Promise<PolicyRow | null> {
    const result = await this.pool.query<PolicyRow>(
      `select id, code, name,
              average_speed_kmh::float8 as "averageSpeedKmh",
              loading_hours::float8 as "loadingHours",
              default_service_minutes as "defaultServiceMinutes",
              cost_per_km::float8 as "costPerKm",
              cost_per_hour::float8 as "costPerHour",
              co2e_per_km::float8 as "co2ePerKm",
              fill_target_pct::float8 as "fillTargetPct",
              max_stops_per_route as "maxStopsPerRoute",
              cluster_radius_km::float8 as "clusterRadiusKm",
              max_route_hours::float8 as "maxRouteHours",
              ptl_min_utilisation::float8 as "ptlMinUtilisation",
              trips_per_shift as "tripsPerShift",
              trip_turnaround_minutes as "tripTurnaroundMinutes",
              first_departure_hour::float8 as "firstDepartureHour",
              second_departure_hour::float8 as "secondDepartureHour",
              home_terminal_bias_km::float8 as "homeTerminalBiasKm",
              risk_bonus_critical_km::float8 as "riskBonusCriticalKm",
              risk_bonus_high_km::float8 as "riskBonusHighKm",
              division_id as "divisionId", version_no as "versionNo", valid_from::text as "validFrom"
       from branch.planning_policy
       where is_current and status = 'PUBLISHED'
         and valid_from <= coalesce($1::date, current_date)
         and (valid_to is null or valid_to >= coalesce($1::date, current_date))
         and (division_id is null or division_id = $2)
       order by division_id nulls last, valid_from desc
       limit 1`,
      [asOf, divisionId],
    );
    return result.rows[0] ?? null;
  }

  async listPlans(planDate: string | null, divisionId: string | null, kind: string | null, status: string | null) {
    const result = await this.pool.query<PlanRow>(
      `select ${PLAN_COLS} from branch.delivery_plan
       where ($1::date is null or plan_date = $1::date)
         and ($2::text is null or division_id = $2)
         and ($3::text is null or kind = $3)
         and ($4::text is null or status = $4)
       order by plan_date desc, kind, name`,
      [planDate, divisionId, kind, status],
    );
    return result.rows;
  }

  async getPlan(db: Db, id: string): Promise<PlanRow | null> {
    const result = await db.query<PlanRow>(`select ${PLAN_COLS} from branch.delivery_plan where id = $1`, [id]);
    return result.rows[0] ?? null;
  }

  async openLive(db: Db, planDate: string, divisionId: string | null): Promise<PlanRow | null> {
    const result = await db.query<PlanRow>(
      `select ${PLAN_COLS} from branch.delivery_plan
       where kind = 'LIVE' and status = 'OPEN' and plan_date = $1::date
         and coalesce(division_id, '*') = coalesce($2, '*')`,
      [planDate, divisionId],
    );
    return result.rows[0] ?? null;
  }

  async insertPlan(db: Db, row: Record<string, unknown>): Promise<string> {
    const id = await allocateGindexId(db, "PLN");
    await db.query(
      `insert into branch.delivery_plan (
         id, plan_date, division_id, kind, name, parent_plan_id, forked_at, forked_by,
         status, note, seq, policy_id, created_by, updated_by
       ) values ($1,$2::date,$3,$4,$5,$6,$7,$8,'OPEN',$9,$10,$11,$12,$12)`,
      [
        id, row.planDate, row.divisionId, row.kind, row.name, row.parentPlanId, row.forkedAt,
        row.forkedBy, row.note, row.seq ?? 0, row.policyId, row.actor,
      ],
    );
    return id;
  }

  async bumpPlan(db: Db, id: string, versionNo: number, actor: string) {
    const result = await db.query(
      `update branch.delivery_plan set version_no = version_no + 1, updated_at = now(), updated_by = $3
       where id = $1 and version_no = $2`,
      [id, versionNo, actor],
    );
    if ((result.rowCount ?? 0) === 0) throw new MdmError("STALE_VERSION", "Plan was changed by someone else", 409);
  }

  async markPlan(db: Db, id: string, sets: string[], values: unknown[]) {
    await db.query(`update branch.delivery_plan set ${sets.join(", ")}, updated_at = now() where id = $${values.length + 1}`, [
      ...values,
      id,
    ]);
  }

  async routes(db: Db, planId: string): Promise<RouteRow[]> {
    const result = await db.query<RouteRow>(
      `select ${ROUTE_COLS} from branch.route where plan_id = $1 and status <> 'CANCELLED' order by trip_no, name`,
      [planId],
    );
    return result.rows;
  }

  async route(db: Db, id: string): Promise<RouteRow | null> {
    const result = await db.query<RouteRow>(`select ${ROUTE_COLS} from branch.route where id = $1`, [id]);
    return result.rows[0] ?? null;
  }

  async insertRoute(db: Db, row: Record<string, unknown>): Promise<string> {
    const id = await allocateGindexId(db, "RT");
    const routeNo = String(row.routeNo ?? id);
    let name = String(row.name ?? id);
    const insert = async () =>
      db.query(
        `insert into branch.route (
           id, plan_id, route_no, name, colour, source_terminal_id, terminal_source,
           vehicle_id, driver_id, trip_no, planned_departure, is_packed, status, created_by, updated_by
         ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,false,'DRAFT',$12,$12)`,
        [
          id, row.planId, routeNo, name, row.colour, row.sourceTerminalId, row.terminalSource,
          row.vehicleId, row.driverId, row.tripNo, row.plannedDeparture, row.actor,
        ],
      );
    try {
      await insert();
    } catch (error) {
      if (typeof error !== "object" || error == null || (error as { code?: string }).code !== "23505") throw error;
      name = `${name} ${id}`;
      await insert();
    }
    return id;
  }

  async patchRoute(db: Db, id: string, versionNo: number, sets: string[], values: unknown[]) {
    const result = await db.query(
      `update branch.route set ${sets.join(", ")}, version_no = version_no + 1, updated_at = now()
       where id = $${values.length + 1} and version_no = $${values.length + 2}`,
      [...values, id, versionNo],
    );
    if ((result.rowCount ?? 0) === 0) throw new MdmError("STALE_VERSION", "Route was changed by someone else", 409);
  }

  async deleteRoute(db: Db, id: string) {
    await db.query(`delete from branch.route where id = $1`, [id]);
  }

  async stops(db: Db, planId: string): Promise<StopRow[]> {
    const result = await db.query<StopRow>(
      `select s.id, s.plan_id as "planId", s.route_id as "routeId", s.order_id as "orderId",
              o.order_no as "orderNo", o.customer_name as "customerName", o.customer_code as "customerCode",
              s.seq, s.planned_qty::float8 as "plannedQty", s.planned_qty_uom_id as "plannedQtyUomId",
              u.code as "uomCode", u.factor_to_base::float8 as "factorToBase",
              s.planned_arrival::text as "plannedArrival", s.planned_departure::text as "plannedDeparture",
              s.service_minutes as "serviceMinutes", s.window_status as "windowStatus",
              s.locked, s.is_manually_placed as "isManuallyPlaced", s.placed_by as "placedBy",
              s.rank_at_placement as "rankAtPlacement", s.version_no as "versionNo",
              m.code as "materialCode", m.name as "materialName", m.material_group as "materialGroup",
              m.dg_profile as "dgProfile", m.density_15c::float8 as "density15c",
              o.order_value::float8 as "orderValue",
              o.rank_position as "rankPosition",
              rs.input_risk_band as "riskBand",
              sp.latitude::float8 as "shipLat", sp.longitude::float8 as "shipLng"
       from branch.route_stop s
       join branch.delivery_order o on o.id = s.order_id
       join branch.material m on m.id = o.material_id
       join branch.uom u on u.id = s.planned_qty_uom_id
       left join branch.shipping_point sp on sp.id = o.shipping_point_id
       left join lateral (
         select input_risk_band from branch.order_rank_score
         where order_id = o.id order by scored_at desc limit 1
       ) rs on true
       where s.plan_id = $1
       order by s.route_id, s.seq`,
      [planId],
    );
    return result.rows;
  }

  async insertStop(db: Db, row: Record<string, unknown>): Promise<string> {
    const id = await allocateGindexId(db, "RST");
    await db.query(
      `insert into branch.route_stop (
         id, plan_id, route_id, order_id, seq, planned_qty, planned_qty_uom_id, service_minutes,
         locked, is_manually_placed, placed_by, rank_at_placement, window_status
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        id, row.planId, row.routeId, row.orderId, row.seq, row.plannedQty, row.plannedQtyUomId,
        row.serviceMinutes, row.locked ?? false, row.isManuallyPlaced ?? false, row.placedBy,
        row.rankAtPlacement, row.windowStatus ?? null,
      ],
    );
    return id;
  }

  async deleteStop(db: Db, id: string) {
    await db.query(`delete from branch.route_stop where id = $1`, [id]);
  }

  async deleteStopsForRoute(db: Db, routeId: string) {
    await db.query(`delete from branch.route_stop where route_id = $1`, [routeId]);
  }

  async setSeq(db: Db, id: string, seq: number) {
    await db.query(`update branch.route_stop set seq = $2 where id = $1`, [id, seq]);
  }

  async renumber(db: Db, routeId: string) {
    await db.query(
      `with ordered as (
         select id, row_number() over (order by seq, id) as n
         from branch.route_stop where route_id = $1
       )
       update branch.route_stop s set seq = ordered.n + 10000
       from ordered where s.id = ordered.id`,
      [routeId],
    );
    await db.query(
      `update branch.route_stop set seq = seq - 10000 where route_id = $1`,
      [routeId],
    );
  }

  async setStopTimes(
    db: Db,
    id: string,
    arrival: string | null,
    departure: string | null,
    windowStatus: string | null,
  ) {
    await db.query(
      `update branch.route_stop
       set planned_arrival = $2, planned_departure = $3, window_status = $4
       where id = $1`,
      [id, arrival, departure, windowStatus],
    );
  }

  async findIdempotency(db: Db, key: string): Promise<string | null> {
    const result = await db.query<{ planId: string }>(
      `select plan_id as "planId" from branch.plan_edit where idempotency_key = $1`,
      [key],
    );
    return result.rows[0]?.planId ?? null;
  }

  async nextEditSeq(db: Db, planId: string): Promise<number> {
    const result = await db.query<{ n: number }>(
      `select coalesce(max(seq), 0) + 1 as n from branch.plan_edit where plan_id = $1`,
      [planId],
    );
    return result.rows[0]?.n ?? 1;
  }

  async insertEdit(db: Db, row: Record<string, unknown>) {
    const id = await allocateGindexId(db, "PED");
    const seq = await this.nextEditSeq(db, String(row.planId));
    await db.query(
      `insert into branch.plan_edit (
         id, plan_id, seq, label, kind, op, args, inverse_op, inverse_args, detail,
         actor_user_id, scope_label, routes_touched, idempotency_key
       ) values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9::jsonb,$10,$11,$12,$13,$14)`,
      [
        id, row.planId, seq, row.label, row.kind, row.op, JSON.stringify(row.args ?? {}),
        row.inverseOp, row.inverseArgs ? JSON.stringify(row.inverseArgs) : null, row.detail,
        row.actor, row.scopeLabel, row.routesTouched ?? 0, row.idempotencyKey,
      ],
    );
  }

  async edits(planId: string) {
    const result = await this.pool.query(
      `select id, seq, label, kind, op, args, inverse_op as "inverseOp", detail,
              actor_user_id as "actorUserId", scope_label as "scopeLabel",
              routes_touched as "routesTouched", occurred_at::text as "occurredAt"
       from branch.plan_edit where plan_id = $1 order by seq desc`,
      [planId],
    );
    return result.rows;
  }

  async lastUndoable(db: Db, planId: string) {
    const result = await db.query<{
      op: string;
      args: unknown;
      inverseOp: string;
      inverseArgs: unknown;
      label: string;
    }>(
      `select op, args, inverse_op as "inverseOp", inverse_args as "inverseArgs", label
       from branch.plan_edit
       where plan_id = $1 and kind not in ('UNDO', 'REDO') and inverse_op is not null
       order by seq desc limit 1`,
      [planId],
    );
    return result.rows[0] ?? null;
  }

  async insertRun(db: Db, row: Record<string, unknown>): Promise<string> {
    const id = await allocateGindexId(db, "ORUN");
    await db.query(
      `insert into branch.optimiser_run (
         id, plan_id, trigger, algorithm, triggered_by, params, seed, policy_id,
         stops_in, routes_out, unassigned_out, locked_respected, manual_respected,
         duration_ms, status, matrix_elements, matrix_cache_hits, finished_at
       ) values (
         $1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,'COMPLETED',$15,0,now()
       )`,
      [
        id, row.planId, row.trigger, row.algorithm, row.actor, JSON.stringify(row.params ?? {}),
        row.seed, row.policyId, row.stopsIn, row.routesOut, row.unassignedOut,
        row.lockedRespected, row.manualRespected, row.durationMs, row.matrixElements,
      ],
    );
    return id;
  }

  async replaceMetrics(db: Db, planId: string, rows: Array<Record<string, unknown>>) {
    await db.query(`delete from branch.plan_metric_snapshot where plan_id = $1`, [planId]);
    for (const row of rows) {
      await db.query(
        `insert into branch.plan_metric_snapshot (
           plan_id, route_id, routes, stops, unassigned, at_risk_unserved, km, hours, volume_kl,
           capacity_kl, utilisation, laden_weight_kg, gvw_kg, cost, co2e_kg, value,
           violations, statutory_violations, policy_id
         ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
        [
          planId, row.routeId, row.routes, row.stops, row.unassigned, row.atRisk, row.km, row.hours,
          row.volumeKl, row.capacityKl, row.utilisation, row.ladenWeightKg, row.gvwKg, row.cost,
          row.co2eKg, row.value, row.violations, row.statutory, row.policyId,
        ],
      );
    }
  }

  async unassignedOrders(planId: string, divisionId: string | null) {
    const result = await this.pool.query(
      `select o.id as "orderId", o.order_no as "orderNo", o.customer_name as "customerName",
              o.customer_code as "customerCode", o.qualified_qty::float8 as "qualifiedQty",
              o.qualified_qty_uom_id as "uomId", u.code as "uomCode", u.factor_to_base::float8 as "factorToBase",
              o.order_value::float8 as "orderValue", o.rank_position as "rankPosition",
              m.code as "materialCode", m.name as "materialName", m.material_group as "materialGroup",
              m.dg_profile as "dgProfile", m.density_15c::float8 as "density15c",
              sp.latitude::float8 as "shipLat", sp.longitude::float8 as "shipLng",
              sp.id as "shipTerminalId",
              rs.input_risk_band as "riskBand", rs.run_out_days as "runOutDays"
       from branch.delivery_order o
       join branch.material m on m.id = o.material_id
       join branch.uom u on u.id = o.qualified_qty_uom_id
       left join branch.shipping_point sp on sp.id = o.shipping_point_id
       left join lateral (
         select input_risk_band, input_run_out_days::float8 as run_out_days
         from branch.order_rank_score where order_id = o.id order by scored_at desc limit 1
       ) rs on true
       where o.deleted_at is null
         and o.qual_outcome = 'QUALIFIED'
         and o.status in ('OPEN', 'ROUTED')
         and o.qualified_qty > 0
         and ($2::text is null or o.division_id = $2)
         and not exists (
           select 1 from branch.route_stop s where s.plan_id = $1 and s.order_id = o.id
         )
       order by o.rank_position nulls last, o.due_date, o.id`,
      [planId, divisionId],
    );
    return result.rows;
  }

  async vehicles() {
    const result = await this.pool.query(
      `select v.id::text as id, v.plate, v.vehicle_class as "vehicleClass",
              v.capacity::float8 as capacity, cu.code as "capacityUom", cu.factor_to_base::float8 as "capacityFactor",
              v.gvw_kg::float8 as "gvwKg", v.tare_kg::float8 as "tareKg", v.hazmat_class as "hazmatClass",
              v.shipping_point_id::text as "homeTerminalId",
              v.fitness_expiry::text as "fitnessExpiry", v.permit_expiry::text as "permitExpiry",
              v.insurance_expiry::text as "insuranceExpiry", v.status
       from branch.vehicle v
       join branch.uom cu on cu.id = v.capacity_uom_id
       where v.deleted_at is null and v.status = 'PUBLISHED'`,
    );
    return result.rows;
  }

  async drivers() {
    const result = await this.pool.query(
      `select id, name, haz_endorsed as "hazEndorsed", haz_endorsement_to::text as "hazTo",
              dl_valid_to::text as "dlValidTo", status
       from branch.driver
       where deleted_at is null and status = 'PUBLISHED'`,
    );
    return result.rows;
  }

  async terminals() {
    const result = await this.pool.query(
      `select id::text as id, code, name, products_stocked as products, status,
              latitude::float8 as latitude, longitude::float8 as longitude
       from branch.shipping_point where deleted_at is null`,
    );
    return result.rows;
  }

  async klFactor(): Promise<number> {
    const result = await this.pool.query<{ factor: number }>(
      `select factor_to_base::float8 as factor from branch.uom
       where deleted_at is null and upper(code) = 'KL' limit 1`,
    );
    return result.rows[0]?.factor ?? 1000;
  }

  async order(db: Db, id: string) {
    const result = await db.query(
      `select o.id, o.order_no as "orderNo", o.qualified_qty::float8 as "qualifiedQty",
              o.requested_qty::float8 as "requestedQty", o.qualified_qty_uom_id as "uomId",
              o.order_value::float8 as "orderValue", o.version_no as "versionNo", o.status,
              o.qual_outcome as "qualOutcome", o.rank_position as "rankPosition"
       from branch.delivery_order o where o.id = $1 and o.deleted_at is null`,
      [id],
    );
    return result.rows[0] as {
      id: string;
      orderNo: string;
      qualifiedQty: number;
      requestedQty: number;
      uomId: string;
      orderValue: number;
      versionNo: number;
      status: string;
      qualOutcome: string;
      rankPosition: number | null;
    } | undefined;
  }

  async setOrderQty(db: Db, id: string, qty: number, value: number, versionNo: number) {
    await db.query(
      `update branch.delivery_order
       set qualified_qty = $2, requested_qty = $2, order_value = $3, version_no = version_no + 1, updated_at = now()
       where id = $1 and version_no = $4`,
      [id, qty, value, versionNo],
    );
  }

  async insertChildOrder(db: Db, parentId: string, id: string, qty: number, value: number, actor: string) {
    await db.query(
      `insert into branch.delivery_order (
         id, order_no, customer_code, customer_name, material_id, storage_tank_id, shipping_point_id,
         division_id, is_packed, mode, due_date, requested_qty, requested_qty_uom_id,
         qualified_qty, qualified_qty_uom_id, order_value, status, qual_outcome, qual_mode,
         split_of_order_id, version_no, created_by, updated_by
       )
       select $2, order_no || '-S' || right($2, 4), customer_code, customer_name, material_id, storage_tank_id,
              shipping_point_id, division_id, is_packed, mode, due_date, $3, requested_qty_uom_id,
              $3, qualified_qty_uom_id, $4, 'OPEN', 'QUALIFIED', 'MANUAL', $1, 1, $5, $5
       from branch.delivery_order where id = $1`,
      [parentId, id, qty, value, actor],
    );
  }

  async setOrderStatus(db: Db, orderId: string, status: string) {
    await db.query(
      `update branch.delivery_order set status = $2, updated_at = now()
       where id = $1 and status <> 'CANCELLED'`,
      [orderId, status],
    );
  }

  async orderOnLivePlan(db: Db, orderId: string): Promise<boolean> {
    const result = await db.query(
      `select 1 from branch.route_stop s
       join branch.delivery_plan p on p.id = s.plan_id
       join branch.route r on r.id = s.route_id
       where s.order_id = $1 and p.kind = 'LIVE' and p.status = 'OPEN' and r.status <> 'CANCELLED'
       limit 1`,
      [orderId],
    );
    return (result.rowCount ?? 0) > 0;
  }
}
