-- M05 Delivery Planning — apply against POSTGRES_DB (txpoprdb) after M03 and M04.
-- Transactional. No UI. Do not Prisma migrate / db push.
-- No tenant_id / RLS: this database has no tenant column (WBS 1.1 not applied).
-- Text primary keys from gindexmst. M04's reservation_trip_link keeps its own
-- route_id until a later migration can add a foreign key.
--
-- Owns: delivery_plan, route, route_stop, plan_edit (append-only),
-- optimiser_run, plan_metric_snapshot, planning_policy.

create schema if not exists branch;

alter table branch.material add column if not exists density_15c numeric(10, 3);

alter table branch.delivery_order add column if not exists split_of_order_id text;

alter table branch.delivery_order drop constraint if exists delivery_order_status_chk;
alter table branch.delivery_order add constraint delivery_order_status_chk
  check (status in ('OPEN', 'ROUTED', 'CANCELLED', 'CLOSED'));

-- ---------------------------------------------------------------------------
-- Policy (governed). Illustrative figures — V8 where the prototypes disagree.
-- ---------------------------------------------------------------------------
create table if not exists branch.planning_policy (
  id                        text primary key,
  code                      text not null,
  name                      text not null,
  average_speed_kmh         numeric(8, 2) not null,
  loading_hours             numeric(8, 2) not null,
  default_service_minutes   integer not null,
  cost_per_km               numeric(18, 2) not null,
  cost_per_hour             numeric(18, 2) not null,
  co2e_per_km               numeric(8, 3),
  fill_target_pct           numeric(5, 4) not null,
  max_stops_per_route       integer not null,
  cluster_radius_km         numeric(8, 2) not null,
  max_route_hours           numeric(8, 2) not null,
  ptl_min_utilisation       numeric(5, 4) not null,
  trips_per_shift           integer not null,
  trip_turnaround_minutes   integer not null,
  first_departure_hour      numeric(4, 2) not null default 6,
  second_departure_hour     numeric(4, 2) not null default 12,
  home_terminal_bias_km     numeric(8, 2) not null,
  risk_bonus_critical_km    numeric(8, 2) not null default 1.9,
  risk_bonus_high_km        numeric(8, 2) not null default 0.9,
  optimiser_weights         jsonb not null,
  division_id               text references branch.division (id) on delete restrict,
  valid_from                date not null,
  valid_to                  date,
  reason                    text not null,
  change_note               text,
  status                    text not null default 'PUBLISHED',
  version_no                integer not null default 1,
  is_current                boolean not null default true,
  created_at                timestamptz not null default now(),
  created_by                text,
  updated_at                timestamptz not null default now(),
  updated_by                text,
  constraint planning_policy_status_chk check (status in ('DRAFT', 'PENDING', 'PUBLISHED', 'REJECTED', 'ARCHIVED')),
  constraint planning_policy_speed_chk check (average_speed_kmh between 5 and 90),
  constraint planning_policy_load_chk check (loading_hours between 0 and 8),
  constraint planning_policy_fill_chk check (fill_target_pct between 0.5 and 1),
  constraint planning_policy_stops_chk check (max_stops_per_route between 1 and 40),
  constraint planning_policy_radius_chk check (cluster_radius_km between 1 and 200),
  constraint planning_policy_trips_chk check (trips_per_shift between 1 and 4)
);

create unique index if not exists uq_planning_policy_current
  on branch.planning_policy (upper(code))
  where is_current;

insert into branch.planning_policy (
  id, code, name, average_speed_kmh, loading_hours, default_service_minutes,
  cost_per_km, cost_per_hour, co2e_per_km, fill_target_pct, max_stops_per_route,
  cluster_radius_km, max_route_hours, ptl_min_utilisation, trips_per_shift,
  trip_turnaround_minutes, home_terminal_bias_km, optimiser_weights,
  valid_from, reason, status, version_no, is_current, created_by, updated_by
)
select
  'PPLC00001', 'PLAN-DEFAULT', 'Illustrative planning policy',
  26, 0.75, 25, 46, 310, 0.82, 0.9200, 9, 18.3, 10, 0.6000, 2, 45, 3.4,
  '{"dist":40,"time":25,"bal":20,"pri":15}'::jsonb,
  current_date, 'New record', 'PUBLISHED', 1, true, 'm05', 'm05'
where not exists (select 1 from branch.planning_policy where id = 'PPLC00001');

-- ---------------------------------------------------------------------------
-- Plan
-- ---------------------------------------------------------------------------
create table if not exists branch.delivery_plan (
  id                      text primary key,
  plan_date               date not null,
  division_id             text references branch.division (id) on delete restrict,
  kind                    text not null,
  name                    text not null,
  parent_plan_id          text references branch.delivery_plan (id) on delete restrict,
  forked_at               timestamptz,
  forked_by               text,
  status                  text not null default 'OPEN',
  promoted_at             timestamptz,
  promoted_by             text,
  promoted_into_plan_id   text,
  discard_reason          text,
  note                    text,
  seq                     integer not null default 0,
  policy_id               text not null references branch.planning_policy (id) on delete restrict,
  version_no              integer not null default 1,
  created_at              timestamptz not null default now(),
  created_by              text,
  updated_at              timestamptz not null default now(),
  updated_by              text,
  constraint delivery_plan_kind_chk check (kind in ('LIVE', 'SCENARIO')),
  constraint delivery_plan_status_chk check (status in ('OPEN', 'PROMOTED', 'DISCARDED', 'CLOSED')),
  constraint delivery_plan_parent_chk check (
    (kind = 'SCENARIO' and parent_plan_id is not null and forked_by is not null)
    or (kind = 'LIVE' and parent_plan_id is null)
  )
);

create unique index if not exists uq_plan_live
  on branch.delivery_plan (plan_date, coalesce(division_id, '*'))
  where kind = 'LIVE' and status = 'OPEN';

create index if not exists ix_delivery_plan_date
  on branch.delivery_plan (plan_date, kind);

-- ---------------------------------------------------------------------------
-- Route
-- ---------------------------------------------------------------------------
create table if not exists branch.route (
  id                    text primary key,
  plan_id               text not null references branch.delivery_plan (id) on delete restrict,
  route_no              text not null,
  name                  text not null,
  colour                text not null,
  source_terminal_id    text not null references branch.shipping_point (id) on delete restrict,
  terminal_source       text not null,
  vehicle_id            text,
  driver_id             text references branch.driver (id) on delete restrict,
  trip_no               integer not null default 1,
  planned_departure     timestamptz not null,
  planned_return        timestamptz,
  is_packed             boolean not null default false,
  crates                integer,
  status                text not null default 'DRAFT',
  confirmed_at          timestamptz,
  confirmed_by          text,
  dispatched_at         timestamptz,
  dispatched_by         text,
  cancelled_at          timestamptz,
  cancelled_by          text,
  cancel_reason         text,
  optimiser_run_id      text,
  manual_edit_count     integer not null default 0,
  split_source_route_id text,
  version_no            integer not null default 1,
  created_at            timestamptz not null default now(),
  created_by            text,
  updated_at            timestamptz not null default now(),
  updated_by            text,
  constraint route_terminal_source_chk check (terminal_source in ('DERIVED', 'PLANNER')),
  constraint route_status_chk check (status in ('DRAFT', 'CONFIRMED', 'DISPATCHED', 'COMPLETED', 'CANCELLED')),
  constraint route_trip_chk check (trip_no between 1 and 4),
  constraint route_confirmed_chk check (
    status not in ('CONFIRMED', 'DISPATCHED', 'COMPLETED')
    or (confirmed_at is not null and confirmed_by is not null)
  ),
  constraint route_cancelled_chk check (status <> 'CANCELLED' or cancel_reason is not null),
  constraint route_packed_chk check (is_packed = false or crates is not null)
);

create unique index if not exists uq_route_no on branch.route (route_no);
create unique index if not exists uq_route_plan_name on branch.route (plan_id, name);
create index if not exists ix_route_plan_status on branch.route (plan_id, status);
create index if not exists ix_route_departure on branch.route (status, planned_departure);
create index if not exists ix_route_vehicle on branch.route (vehicle_id, planned_departure);

create unique index if not exists uq_route_vehicle_trip
  on branch.route (plan_id, vehicle_id, trip_no)
  where vehicle_id is not null and status <> 'CANCELLED';

create unique index if not exists uq_route_driver_trip
  on branch.route (plan_id, driver_id, trip_no)
  where driver_id is not null and status <> 'CANCELLED';

-- ---------------------------------------------------------------------------
-- Stop. plan_id is denormalised so one order can appear once per plan
-- and still appear on both a live plan and a scenario fork.
-- ---------------------------------------------------------------------------
create table if not exists branch.route_stop (
  id                   text primary key,
  plan_id              text not null references branch.delivery_plan (id) on delete restrict,
  route_id             text not null references branch.route (id) on delete cascade,
  order_id             text not null references branch.delivery_order (id) on delete restrict,
  seq                  integer not null,
  planned_qty          numeric(14, 3) not null,
  planned_qty_uom_id   text not null references branch.uom (id) on delete restrict,
  planned_arrival      timestamptz,
  planned_departure    timestamptz,
  service_minutes      integer not null,
  window_from          time,
  window_to            time,
  window_status        text,
  locked               boolean not null default false,
  is_manually_placed   boolean not null default false,
  placed_by            text,
  placed_at            timestamptz not null default now(),
  rank_at_placement    integer,
  version_no           integer not null default 1,
  constraint route_stop_seq_chk check (seq >= 1),
  constraint route_stop_qty_chk check (planned_qty > 0),
  constraint route_stop_window_chk check (window_status is null or window_status in ('OK', 'EARLY', 'LATE')),
  constraint route_stop_manual_chk check (is_manually_placed = false or placed_by is not null),
  constraint route_stop_seq_udx unique (route_id, seq),
  constraint route_stop_once_udx unique (plan_id, order_id)
);

create index if not exists ix_route_stop_order on branch.route_stop (order_id);

-- ---------------------------------------------------------------------------
-- Append-only edit log. Undo appends; it does not delete.
-- ---------------------------------------------------------------------------
create table if not exists branch.plan_edit (
  id                text primary key,
  plan_id           text not null references branch.delivery_plan (id) on delete restrict,
  seq               integer not null,
  label             text not null,
  kind              text not null,
  op                text not null,
  args              jsonb not null,
  inverse_op        text,
  inverse_args      jsonb,
  detail            text,
  actor_user_id     text not null,
  scope_label       text not null,
  override_id       text,
  routes_touched    integer not null default 0,
  idempotency_key   text,
  occurred_at       timestamptz not null default now(),
  constraint plan_edit_kind_chk check (kind in ('EDIT', 'ENGINE', 'OVERRIDE', 'SCENARIO', 'UNDO', 'REDO', 'SIM')),
  constraint plan_edit_seq_udx unique (plan_id, seq)
);

create unique index if not exists uq_plan_edit_idempotency
  on branch.plan_edit (idempotency_key)
  where idempotency_key is not null;

create index if not exists ix_plan_edit_recent
  on branch.plan_edit (plan_id, occurred_at desc);

do $$
begin
  if not exists (select 1 from pg_rules where rulename = 'pe_no_update') then
    create rule pe_no_update as on update to branch.plan_edit do instead nothing;
  end if;
  if not exists (select 1 from pg_rules where rulename = 'pe_no_delete') then
    create rule pe_no_delete as on delete to branch.plan_edit do instead nothing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Optimiser run
-- ---------------------------------------------------------------------------
create table if not exists branch.optimiser_run (
  id                   text primary key,
  plan_id              text not null references branch.delivery_plan (id) on delete restrict,
  trigger              text not null,
  algorithm            text not null,
  triggered_by         text not null,
  params               jsonb not null,
  seed                 text not null,
  policy_id            text not null references branch.planning_policy (id) on delete restrict,
  stops_in             integer not null,
  routes_out           integer not null,
  unassigned_out       integer not null,
  locked_respected     integer not null default 0,
  manual_respected     integer not null default 0,
  km_before            numeric(14, 3),
  km_after             numeric(14, 3),
  hours_before         numeric(14, 3),
  hours_after          numeric(14, 3),
  cost_before          numeric(18, 2),
  cost_after           numeric(18, 2),
  violations_before    integer,
  violations_after     integer,
  duration_ms          integer not null,
  status               text not null,
  matrix_elements      integer,
  matrix_cache_hits    integer not null default 0,
  started_at           timestamptz not null default now(),
  finished_at          timestamptz,
  constraint optimiser_run_status_chk check (status in ('RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED')),
  constraint optimiser_run_trigger_chk check (trigger in (
    'AUTO_PLAN', 'CLUSTER', 'SEQUENCE_ONE', 'SEQUENCE_ALL', 'BEST_INSERTION', 'BALANCE', 'WEIGHTED'
  ))
);

alter table branch.route drop constraint if exists route_optimiser_run_fk;
alter table branch.route
  add constraint route_optimiser_run_fk
  foreign key (optimiser_run_id) references branch.optimiser_run (id) on delete restrict;

-- ---------------------------------------------------------------------------
-- Metric snapshot. route_id null is the plan-level row.
-- ---------------------------------------------------------------------------
create table if not exists branch.plan_metric_snapshot (
  plan_id               text not null references branch.delivery_plan (id) on delete cascade,
  route_id              text references branch.route (id) on delete cascade,
  routes                integer not null default 0,
  stops                 integer not null default 0,
  unassigned            integer not null default 0,
  at_risk_unserved      integer not null default 0,
  km                    numeric(14, 3) not null default 0,
  hours                 numeric(14, 3) not null default 0,
  volume_kl             numeric(14, 3) not null default 0,
  capacity_kl           numeric(14, 3),
  utilisation           numeric(8, 4),
  laden_weight_kg       integer,
  gvw_kg                integer,
  cost                  numeric(18, 2) not null default 0,
  co2e_kg               numeric(14, 3),
  value                 numeric(18, 2) not null default 0,
  violations            integer not null default 0,
  statutory_violations  integer not null default 0,
  policy_id             text not null references branch.planning_policy (id) on delete restrict,
  computed_at           timestamptz not null default now(),
  constraint plan_metric_route_udx unique (plan_id, route_id)
);

create unique index if not exists uq_plan_metric_plan_level
  on branch.plan_metric_snapshot (plan_id)
  where route_id is null;

insert into public.gindexmst (code, name, noprefix, nolength, lastno, padding)
values
  ('PPLC', 'Planning Policy', 'PPLC', 5, 1, true),
  ('PLN', 'Delivery Plan', 'PLN', 5, 0, true),
  ('RT', 'Route', 'RT', 5, 0, true),
  ('RST', 'Route Stop', 'RST', 5, 0, true),
  ('PED', 'Plan Edit', 'PED', 5, 0, true),
  ('ORUN', 'Optimiser Run', 'ORUN', 5, 0, true)
on conflict (code) do nothing;
