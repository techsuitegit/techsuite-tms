-- G1 Governance, Overrides and Compliance.
-- PostgreSQL. Text ids from gindexmst. No tenant_id / RLS (WBS 1.1 is not in this database).
-- No Prisma. No UI. Does not copy statutory dates off vehicle, driver, cylinder, haulier, or shipping point.
-- klass is decided only on branch.block_definition.

create schema if not exists branch;

insert into public.gindexmst (code, name, noprefix, nolength, lastno, padding)
values
  ('BLK', 'Block definition', 'BLK', 5, 19, true),
  ('ORC', 'Override reason code', 'ORC', 5, 21, true),
  ('OBL', 'Compliance obligation', 'OBL', 5, 8, true),
  ('PRM', 'Permission', 'PRM', 5, 18, true),
  ('GRL', 'Governance role', 'GRL', 5, 9, true),
  ('OVR', 'Override', 'OVR', 5, 0, true),
  ('OEV', 'Override event', 'OEV', 5, 0, true),
  ('CSW', 'Compliance sweep', 'CSW', 5, 0, true),
  ('CSI', 'Compliance sweep item', 'CSI', 5, 0, true)
on conflict (code) do nothing;

create sequence if not exists branch.override_ref_seq start 3201;

-- ---------------------------------------------------------------------------
-- Governed registry
-- ---------------------------------------------------------------------------
create table if not exists branch.block_definition (
  id                          text primary key,
  code                        text not null,
  name                        text not null,
  klass                       text not null,
  statutory_basis             text,
  basis_kind                  text,
  instrument                  text,
  owning_module               text not null,
  permission_code             text,
  confirmation_status         text not null default 'CANDIDATE',
  confirmed_by_ref            text,
  default_review_days         integer,
  requires_countersign_always boolean not null default false,
  status                      text not null default 'PUBLISHED',
  valid_from                  date not null,
  valid_to                    date,
  version_no                  integer not null default 1,
  is_current                  boolean not null default true,
  is_active                   boolean not null default true,
  reason                      text not null,
  change_note                 text,
  created_at                  timestamptz not null default now(),
  created_by                  text,
  updated_at                  timestamptz not null default now(),
  updated_by                  text,
  deleted_at                  timestamptz,
  constraint block_definition_klass_chk check (klass in ('STATUTORY', 'COMMERCIAL')),
  constraint block_definition_basis_kind_chk check (basis_kind is null or basis_kind in ('STATUTE', 'EVIDENTIAL')),
  constraint block_definition_confirm_chk check (confirmation_status in ('CONFIRMED', 'PROVISIONAL', 'CANDIDATE')),
  constraint block_definition_status_chk check (status in ('DRAFT', 'PENDING', 'PUBLISHED', 'REJECTED', 'ARCHIVED')),
  constraint block_definition_name_chk check (length(btrim(name)) >= 10),
  constraint block_definition_review_chk check (default_review_days is null or default_review_days between 1 and 365),
  constraint ck_blk_statutory check (
    klass <> 'STATUTORY' or (statutory_basis is not null and basis_kind is not null and permission_code is null)
  ),
  constraint ck_blk_commercial check (
    klass <> 'COMMERCIAL' or (permission_code is not null and default_review_days is not null)
  )
);

create unique index if not exists uq_block_definition_current
  on branch.block_definition (upper(code))
  where is_current and deleted_at is null;

create index if not exists ix_block_definition_klass
  on branch.block_definition (klass, is_current);

create table if not exists branch.override_reason_code (
  id                         text primary key,
  code                       text not null,
  label                      text not null,
  permission_code            text not null,
  block_code                 text,
  requires_reference_pattern text,
  sort_order                 integer not null,
  status                     text not null default 'PUBLISHED',
  valid_from                 date not null,
  valid_to                   date,
  version_no                 integer not null default 1,
  is_current                 boolean not null default true,
  is_active                  boolean not null default true,
  reason                     text not null,
  change_note                text,
  created_at                 timestamptz not null default now(),
  created_by                 text,
  updated_at                 timestamptz not null default now(),
  updated_by                 text,
  deleted_at                 timestamptz,
  constraint override_reason_status_chk check (status in ('DRAFT', 'PENDING', 'PUBLISHED', 'REJECTED', 'ARCHIVED'))
);

create unique index if not exists uq_override_reason_current
  on branch.override_reason_code (permission_code, upper(code))
  where is_current and deleted_at is null;

create table if not exists branch.compliance_obligation_type (
  id                  text primary key,
  code                text not null,
  document_name       text not null,
  object_type         text not null,
  source_table        text not null,
  source_column       text not null,
  instrument          text,
  warning_days        integer not null,
  escalation_days     integer,
  owner_role_code     text not null,
  blocks_code         text,
  renewal_lead_days   integer,
  confirmation_status text not null default 'CANDIDATE',
  status              text not null default 'PUBLISHED',
  valid_from          date not null,
  valid_to            date,
  version_no          integer not null default 1,
  is_current          boolean not null default true,
  is_active           boolean not null default true,
  reason              text not null,
  change_note         text,
  created_at          timestamptz not null default now(),
  created_by          text,
  updated_at          timestamptz not null default now(),
  updated_by          text,
  deleted_at          timestamptz,
  constraint obligation_object_chk check (object_type in (
    'VEHICLE', 'SHIPPING_POINT', 'STORAGE_TANK', 'DRIVER', 'HAULIER', 'CYLINDER', 'LEGAL_ENTITY'
  )),
  constraint obligation_warning_chk check (warning_days between 1 and 365),
  constraint obligation_escalation_chk check (escalation_days is null or escalation_days < warning_days),
  constraint obligation_confirm_chk check (confirmation_status in ('CONFIRMED', 'PROVISIONAL', 'CANDIDATE')),
  constraint obligation_status_chk check (status in ('DRAFT', 'PENDING', 'PUBLISHED', 'REJECTED', 'ARCHIVED'))
);

create unique index if not exists uq_obligation_current
  on branch.compliance_obligation_type (upper(code))
  where is_current and deleted_at is null;

create table if not exists branch.permission (
  id                   text primary key,
  code                 text not null,
  name                 text not null,
  category             text not null,
  is_override_authority boolean not null default false,
  status               text not null default 'PUBLISHED',
  valid_from           date not null,
  valid_to             date,
  version_no           integer not null default 1,
  is_current           boolean not null default true,
  is_active            boolean not null default true,
  reason               text not null,
  change_note          text,
  created_at           timestamptz not null default now(),
  created_by           text,
  updated_at           timestamptz not null default now(),
  updated_by           text,
  deleted_at          timestamptz,
  constraint permission_category_chk check (category in (
    'OVERRIDE', 'APPROVAL', 'MASTER_DATA', 'OPERATIONS', 'SAFETY', 'FINANCE', 'REPORTING'
  )),
  constraint permission_code_chk check (code ~ '^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$'),
  constraint permission_status_chk check (status in ('DRAFT', 'PENDING', 'PUBLISHED', 'REJECTED', 'ARCHIVED'))
);

create unique index if not exists uq_permission_current
  on branch.permission (code)
  where is_current and deleted_at is null;

create table if not exists branch.role (
  id          text primary key,
  code        text not null,
  name        text not null,
  is_wildcard boolean not null default false,
  status      text not null default 'PUBLISHED',
  valid_from  date not null,
  valid_to    date,
  version_no  integer not null default 1,
  is_current  boolean not null default true,
  is_active   boolean not null default true,
  reason      text not null,
  change_note text,
  created_at  timestamptz not null default now(),
  created_by  text,
  updated_at  timestamptz not null default now(),
  updated_by  text,
  deleted_at  timestamptz,
  constraint role_status_chk check (status in ('DRAFT', 'PENDING', 'PUBLISHED', 'REJECTED', 'ARCHIVED'))
);

create unique index if not exists uq_role_current
  on branch.role (upper(code))
  where is_current and deleted_at is null;

-- A grant has no code of its own. Governance is the parent role's version, plus this row.
create table if not exists branch.role_permission (
  role_id       text not null references branch.role (id) on delete restrict,
  permission_id text not null references branch.permission (id) on delete restrict,
  granted_by    text not null,
  granted_at    timestamptz not null default now(),
  primary key (role_id, permission_id)
);

-- ---------------------------------------------------------------------------
-- Transactional register
-- ---------------------------------------------------------------------------
create table if not exists branch.override (
  id                   text primary key,
  reference_no         text not null unique,
  block_code           text not null,
  permission_code      text not null,
  module_code          text not null,
  object_ref           text not null,
  object_type          text,
  division_id          text,
  what_was_overridden  text not null,
  reason_code_id       text not null references branch.override_reason_code (id) on delete restrict,
  reason_code          text not null,
  grounds              text not null,
  reference_evidence   text not null,
  review_by            date not null,
  raised_by            text not null,
  raised_by_role_code  text not null,
  raised_at            timestamptz not null default now(),
  status               text not null default 'PENDING_COUNTERSIGN',
  single_signature     boolean not null default false,
  counter_signed_by    text,
  counter_signed_at    timestamptz,
  revoked_by           text,
  revoked_at           timestamptz,
  revoke_reason        text,
  effect_applied       boolean not null default false,
  effect_applied_at    timestamptz,
  idempotency_key      text,
  version_no           integer not null default 1,
  constraint override_status_chk check (status in ('PENDING_COUNTERSIGN', 'ACTIVE', 'REVOKED', 'LAPSED')),
  constraint ck_ovr_grounds check (length(btrim(grounds)) >= 8),
  constraint ck_ovr_reference check (length(btrim(reference_evidence)) >= 3),
  constraint ck_ovr_what check (length(btrim(what_was_overridden)) >= 10),
  constraint ck_ovr_maker_checker check (counter_signed_by is null or counter_signed_by <> raised_by),
  constraint ck_ovr_countersign_pair check ((counter_signed_by is null) = (counter_signed_at is null)),
  constraint ck_ovr_active_signed check (
    status not in ('ACTIVE', 'REVOKED') or counter_signed_by is not null or single_signature
  ),
  constraint ck_ovr_revoke check (
    status <> 'REVOKED' or (
      revoked_by is not null and revoked_at is not null and length(btrim(revoke_reason)) >= 8
    )
  ),
  constraint ck_ovr_effect check (status <> 'PENDING_COUNTERSIGN' or effect_applied = false)
);

create unique index if not exists uq_override_idempotency
  on branch.override (idempotency_key)
  where idempotency_key is not null;

create index if not exists ix_override_status
  on branch.override (status, raised_at desc);

create index if not exists ix_override_review
  on branch.override (review_by, status);

create index if not exists ix_override_object
  on branch.override (module_code, object_ref);

create table if not exists branch.override_event (
  id              text primary key,
  override_id     text not null references branch.override (id) on delete restrict,
  event           text not null,
  actor_id        text,
  actor_role_code text,
  occurred_at     timestamptz not null default now(),
  note            text,
  status_before   text,
  status_after    text not null,
  constraint override_event_kind_chk check (event in (
    'RAISED', 'COUNTERSIGNED', 'EFFECT_APPLIED', 'REVOKED', 'LAPSED', 'REVIEW_DUE', 'REVIEW_CLOSED'
  )),
  constraint override_event_actor_chk check (
    event in ('LAPSED', 'REVIEW_DUE') or actor_id is not null
  ),
  constraint override_event_note_chk check (
    event not in ('REVOKED', 'REVIEW_CLOSED') or length(btrim(coalesce(note, ''))) >= 8
  )
);

create index if not exists ix_override_event_override
  on branch.override_event (override_id, occurred_at);

do $$
begin
  if not exists (select 1 from pg_rules where rulename = 'oev_no_update') then
    create rule oev_no_update as on update to branch.override_event do instead nothing;
  end if;
  if not exists (select 1 from pg_rules where rulename = 'oev_no_delete') then
    create rule oev_no_delete as on delete to branch.override_event do instead nothing;
  end if;
end $$;

create table if not exists branch.compliance_sweep (
  id                       text primary key,
  ran_at                   timestamptz not null default now(),
  trigger                  text not null,
  as_of_date               date not null,
  expired_count            integer not null,
  within_warning_count     integer not null,
  within_escalation_count  integer not null,
  tracked_count            integer not null,
  object_type_count        integer not null,
  duration_ms              integer not null,
  constraint compliance_sweep_trigger_chk check (trigger in ('SCHEDULED', 'ON_DEMAND'))
);

create table if not exists branch.compliance_sweep_item (
  id                  text primary key,
  sweep_id            text not null references branch.compliance_sweep (id) on delete restrict,
  obligation_type_id  text not null references branch.compliance_obligation_type (id) on delete restrict,
  object_type         text not null,
  object_id           text not null,
  object_label        text not null,
  expires_on          date not null,
  days_remaining      integer not null,
  band                text not null,
  blocks_code         text,
  notified_at         timestamptz,
  constraint compliance_sweep_item_band_chk check (band in ('EXPIRED', 'ESCALATION', 'WARNING', 'CLEAR'))
);

create index if not exists ix_sweep_item_sweep
  on branch.compliance_sweep_item (sweep_id, band, days_remaining);

create index if not exists ix_sweep_item_object
  on branch.compliance_sweep_item (object_type, object_id);

do $$
begin
  if not exists (select 1 from pg_rules where rulename = 'csi_no_update') then
    create rule csi_no_update as on update to branch.compliance_sweep_item do instead nothing;
  end if;
  if not exists (select 1 from pg_rules where rulename = 'csi_no_delete') then
    create rule csi_no_delete as on delete to branch.compliance_sweep_item do instead nothing;
  end if;
end $$;

-- Projection only. Days and band are computed by the sweep against a stored as-of date.
create or replace view branch.compliance_expiry_v as
  select 'VEHICLE_FITNESS'::text as obligation_code, 'VEHICLE'::text as object_type,
         v.id::text as object_id, v.plate as object_label, v.division_id::text as division_id,
         v.fitness_expiry as expires_on
  from branch.vehicle v
  where v.deleted_at is null and v.fitness_expiry is not null
  union all
  select 'VEHICLE_INSURANCE', 'VEHICLE', v.id::text, v.plate, v.division_id::text, v.insurance_expiry
  from branch.vehicle v
  where v.deleted_at is null and v.insurance_expiry is not null
  union all
  select 'VEHICLE_PERMIT', 'VEHICLE', v.id::text, v.plate, v.division_id::text, v.permit_expiry
  from branch.vehicle v
  where v.deleted_at is null and v.permit_expiry is not null
  union all
  select 'DRIVER_DL', 'DRIVER', d.id, d.name, null::text, d.dl_valid_to
  from branch.driver d
  where d.deleted_at is null
  union all
  select 'DRIVER_DG', 'DRIVER', d.id, d.name, null::text, d.haz_endorsement_to
  from branch.driver d
  where d.deleted_at is null and d.haz_endorsement_to is not null
  union all
  select 'HAULIER_INSURANCE', 'HAULIER', h.id::text, h.name, null::text, h.insurance_expiry
  from branch.haulier h
  where h.deleted_at is null and h.insurance_expiry is not null and h.code <> 'OWN'
  union all
  select 'CYLINDER_REQUAL', 'CYLINDER', c.id::text, c.serial, null::text, c.requalification_due
  from branch.cylinder c
  where c.deleted_at is null
  union all
  select 'SP_PERMIT', 'SHIPPING_POINT', s.id::text, s.name, s.division_id::text, s.permit_expiry
  from branch.shipping_point s
  where s.deleted_at is null and s.permit_expiry is not null;

-- ---------------------------------------------------------------------------
-- Seeds. Nineteen blocks. Contested vehicle documents stay COMMERCIAL.
-- ---------------------------------------------------------------------------
insert into branch.block_definition (
  id, code, name, klass, statutory_basis, basis_kind, instrument, owning_module,
  permission_code, confirmation_status, confirmed_by_ref, default_review_days,
  requires_countersign_always, status, valid_from, version_no, is_current, is_active,
  reason, change_note, created_by, updated_by
)
select * from (values
  ('BLK00001', 'REQUAL_EXPIRED', 'Refilling a cylinder past its requalification date', 'STATUTORY', 'Gas Cylinder Rules', 'STATUTE', 'Gas Cylinder Rules', 'C5', null, 'CONFIRMED', 'D-24', null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00002', 'PESO_TRANSPORT_EXPIRED', 'Dispatching on an expired PESO transport licence', 'STATUTORY', 'Petroleum Rules — the movement itself is unlawful', 'STATUTE', 'Petroleum Rules', 'M06', null, 'CONFIRMED', 'D-24', null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00003', 'VEHICLE_FITNESS_EXPIRED', 'Dispatching on an expired vehicle fitness certificate', 'STATUTORY', 'Motor Vehicles Act — the vehicle may not be on the road', 'STATUTE', 'Motor Vehicles Act', 'M06', null, 'CONFIRMED', 'D-24', null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00004', 'BATCH_QA_UNSIGNED', 'Releasing a filling batch with no QA signature', 'STATUTORY', 'Nobody is accountable for an unsigned release', 'EVIDENTIAL', null, 'C7', null, 'CONFIRMED', 'D-24', null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00005', 'CARDLOCK_UNMATCHED', 'Invoicing an unmatched cardlock transaction', 'STATUTORY', 'Billing a fleet for fuel that may not be theirs', 'EVIDENTIAL', null, 'P8', null, 'CONFIRMED', 'D-24', null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00006', 'DELIVERY_NO_PROOF', 'Completing a delivery with neither a signature nor an unattended reason', 'STATUTORY', 'There is no proof the fuel arrived', 'EVIDENTIAL', null, 'M10', null, 'CONFIRMED', 'D-24', null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00007', 'FILL_REQUIRES_SERIAL', 'Filling on a bulk basis where the cylinder rule cannot be evaluated', 'STATUTORY', 'D-08 cannot be evaluated per cylinder', 'STATUTE', 'Gas Cylinder Rules', 'C5', null, 'PROVISIONAL', null, null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', 'Provisional until the compliance consultant confirms it', 'g1', 'g1'),
  ('BLK00008', 'DRIVER_DL_EXPIRED', 'Dispatching on an expired driving licence', 'STATUTORY', 'The driver may not take the vehicle on the road', 'STATUTE', 'Motor Vehicles Act', 'M06', null, 'PROVISIONAL', null, null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00009', 'DRIVER_DG_ENDORSEMENT_ABSENT', 'A dangerous-goods load with a driver holding no hazard endorsement', 'STATUTORY', 'The driver is not endorsed to carry the load', 'STATUTE', 'Petroleum Rules', 'M06', null, 'PROVISIONAL', null, null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00010', 'DRIVER_DG_ENDORSEMENT_EXPIRED', 'A dangerous-goods load with a lapsed hazard endorsement', 'STATUTORY', 'The hazard endorsement has lapsed', 'STATUTE', 'Petroleum Rules', 'M06', null, 'PROVISIONAL', null, null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00011', 'VEHICLE_REGISTRATION_EXPIRED', 'Dispatching on an expired registration', 'STATUTORY', 'The vehicle registration has expired', 'STATUTE', 'Motor Vehicles Act', 'M06', null, 'PROVISIONAL', null, null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00012', 'VEHICLE_INSURANCE_EXPIRED', 'Dispatching on expired insurance', 'COMMERCIAL', null, null, null, 'M06', 'dispatch.override', 'CANDIDATE', null, 30, false, 'PUBLISHED', current_date, 1, true, true, 'New record', 'Contested. Seeded commercial so a dispatch leaves an override record.', 'g1', 'g1'),
  ('BLK00013', 'VEHICLE_PUC_EXPIRED', 'Dispatching on an expired pollution certificate', 'COMMERCIAL', null, null, null, 'M06', 'dispatch.override', 'CANDIDATE', null, 30, false, 'PUBLISHED', current_date, 1, true, true, 'New record', 'Contested. Prototype treats PUC as overridable and fitness as not.', 'g1', 'g1'),
  ('BLK00014', 'VEHICLE_PERMIT_EXPIRED', 'Dispatching on an expired permit', 'COMMERCIAL', null, null, null, 'M06', 'dispatch.override', 'CANDIDATE', null, 30, false, 'PUBLISHED', current_date, 1, true, true, 'New record', 'Contested. Seeded commercial until the compliance consultant decides.', 'g1', 'g1'),
  ('BLK00015', 'VEHICLE_LM_STAMPING_EXPIRED', 'Dispatching with lapsed Legal Metrology compartment stamping', 'STATUTORY', 'Legal Metrology stamping has lapsed', 'STATUTE', 'Legal Metrology Act', 'M06', null, 'PROVISIONAL', null, null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00016', 'PRETRIP_CRITICAL_FAIL', 'Departure with a failed critical pre-trip item', 'STATUTORY', 'A failed critical pre-trip item', 'EVIDENTIAL', null, 'M06', null, 'CONFIRMED', 'D-34', null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00017', 'GVW_EXCEEDED', 'A load whose laden mass exceeds the vehicle gross weight', 'STATUTORY', 'Laden mass exceeds the permitted gross vehicle weight', 'STATUTE', 'Motor Vehicles Act', 'M06', null, 'CONFIRMED', 'M06 R-GVW', null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00018', 'VEHICLE_DG_CLASS_NOT_LICENSED', 'A dangerous-goods class the vehicle is not licensed to carry', 'STATUTORY', 'The vehicle is not licensed for this dangerous-goods class', 'STATUTE', 'Petroleum Rules', 'M06', null, 'CONFIRMED', 'M05 R-DG', null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1'),
  ('BLK00019', 'SITE_SAFETY_NOT_CONFIRMED', 'Beginning a transfer before site safety checks are confirmed', 'STATUTORY', 'Site safety checks are not confirmed', 'EVIDENTIAL', null, 'M10', null, 'CONFIRMED', 'D-35', null, false, 'PUBLISHED', current_date, 1, true, true, 'New record', null, 'g1', 'g1')
) as seed (
  id, code, name, klass, statutory_basis, basis_kind, instrument, owning_module,
  permission_code, confirmation_status, confirmed_by_ref, default_review_days,
  requires_countersign_always, status, valid_from, version_no, is_current, is_active,
  reason, change_note, created_by, updated_by
)
where not exists (select 1 from branch.block_definition where id = seed.id);

insert into branch.override_reason_code (
  id, code, label, permission_code, sort_order, status, valid_from, is_current, is_active, reason, created_by, updated_by
)
select seed.id, seed.code, seed.label, seed.permission_code, seed.sort_order,
       'PUBLISHED', current_date, true, true, 'New record', 'g1', 'g1'
from (values
  ('ORC00001', 'DSP_PUC_RENEWAL', 'Pollution certificate renewal is in hand', 'dispatch.override', 1),
  ('ORC00002', 'DSP_INSURANCE_LODGED', 'Insurance renewal has been lodged', 'dispatch.override', 2),
  ('ORC00003', 'DSP_PERMIT_LODGED', 'Permit renewal has been lodged', 'dispatch.override', 3),
  ('ORC00004', 'DSP_DOC_IN_TRANSIT', 'The replacement document is in transit to the vehicle', 'dispatch.override', 4),
  ('ORC00005', 'DSP_REGULATOR_ACK', 'The regulator has acknowledged the renewal', 'dispatch.override', 5),
  ('ORC00006', 'DSP_SHORT_COVER', 'Cover was confirmed for this departure only', 'dispatch.override', 6),
  ('ORC00007', 'QLF_DRAW_BEFORE_ARRIVAL', 'The site will draw product down before the truck arrives', 'qualify.override', 1),
  ('ORC00008', 'QLF_DIP_RECHECKED', 'The dip was rechecked after the first reading', 'qualify.override', 2),
  ('ORC00009', 'QLF_CUSTOMER_CONFIRMED', 'The customer confirmed the quantity on a recorded call', 'qualify.override', 3),
  ('ORC00010', 'DG_ZONE_ACK', 'The restriction was acknowledged for this leg', 'route.dgack', 1),
  ('ORC00011', 'DG_ALTERNATE_WINDOW', 'An alternate delivery window was agreed', 'route.dgack', 2),
  ('ORC00012', 'DG_ESCORT_ARRANGED', 'An escort or permit for the leg is arranged', 'route.dgack', 3),
  ('ORC00013', 'CRD_PAYMENT_PROMISED', 'Payment was promised against a named reference', 'credit.release', 1),
  ('ORC00014', 'CRD_CREDIT_NOTE', 'A credit note covers the hold', 'credit.release', 2),
  ('ORC00015', 'CRD_DIRECTOR_APPROVAL', 'A director approved this release', 'credit.release', 3),
  ('ORC00016', 'PRC_CONTRACT_RATE', 'The price matches a signed contract rate', 'price.override', 1),
  ('ORC00017', 'PRC_VOLUME_REBATE', 'A volume rebate was agreed for this lift', 'price.override', 2),
  ('ORC00018', 'PRC_SPOT_AGREED', 'A spot price was agreed and referenced', 'price.override', 3),
  ('ORC00019', 'STK_DIP_RECOUNT', 'The tank was dipped again', 'stock.variance', 1),
  ('ORC00020', 'STK_TEMP_CORRECTED', 'The variance is within temperature correction', 'stock.variance', 2),
  ('ORC00021', 'STK_METER_PROVED', 'The meter was proved against a known measure', 'stock.variance', 3)
) as seed (id, code, label, permission_code, sort_order)
where not exists (select 1 from branch.override_reason_code r where r.id = seed.id);

insert into branch.permission (
  id, code, name, category, is_override_authority, status, valid_from, is_current, is_active, reason, created_by, updated_by
)
select seed.id, seed.code, seed.name, seed.category, seed.is_override,
       'PUBLISHED', current_date, true, true, 'New record', 'g1', 'g1'
from (values
  ('PRM00001', 'dispatch.override', 'Override a commercial dispatch block', 'OVERRIDE', true),
  ('PRM00002', 'qualify.override', 'Override a commercial qualification block', 'OVERRIDE', true),
  ('PRM00003', 'route.dgack', 'Acknowledge a dangerous-goods restriction', 'OVERRIDE', true),
  ('PRM00004', 'credit.release', 'Release a commercial credit hold', 'OVERRIDE', true),
  ('PRM00005', 'price.override', 'Override a commercial price', 'OVERRIDE', true),
  ('PRM00006', 'stock.variance', 'Accept a commercial stock variance', 'OVERRIDE', true),
  ('PRM00007', 'override.approve', 'Counter-sign an override', 'APPROVAL', false),
  ('PRM00008', 'override.revoke', 'Revoke an override', 'APPROVAL', false),
  ('PRM00009', 'block.registry.read', 'Read the block registry', 'SAFETY', false),
  ('PRM00010', 'block.registry.amend', 'Amend a block classification', 'SAFETY', false),
  ('PRM00011', 'compliance.read', 'Read the compliance cockpit', 'SAFETY', false),
  ('PRM00012', 'compliance.sweep.run', 'Run the compliance sweep', 'SAFETY', false),
  ('PRM00013', 'audit.read', 'Read the audit trail', 'REPORTING', false),
  ('PRM00014', 'master.import', 'Import master data', 'MASTER_DATA', false),
  ('PRM00015', 'master.approve', 'Approve master data', 'APPROVAL', false),
  ('PRM00016', 'authority.read', 'Read the authority matrix', 'REPORTING', false),
  ('PRM00017', 'authority.amend', 'Amend role permissions', 'APPROVAL', false),
  ('PRM00018', 'import.release_partial', 'Publish an incomplete import', 'OVERRIDE', true)
) as seed (id, code, name, category, is_override)
where not exists (select 1 from branch.permission p where p.id = seed.id);

insert into branch.role (
  id, code, name, is_wildcard, status, valid_from, is_current, is_active, reason, created_by, updated_by
)
select seed.id, seed.code, seed.name, seed.is_wildcard,
       'PUBLISHED', current_date, true, true, 'New record', 'g1', 'g1'
from (values
  ('GRL00001', 'R-PLAN', 'Planner', false),
  ('GRL00002', 'R-MDM', 'Master Data Steward', false),
  ('GRL00003', 'R-APPR', 'Approver', false),
  ('GRL00004', 'R-PLANT', 'Plant Operator', false),
  ('GRL00005', 'R-QA', 'QA Officer', false),
  ('GRL00006', 'R-SAFE', 'Compliance Officer', false),
  ('GRL00007', 'R-FIN', 'Finance', false),
  ('GRL00008', 'R-DRV', 'Driver', false),
  ('GRL00009', 'R-ADM', 'Administrator', true)
) as seed (id, code, name, is_wildcard)
where not exists (select 1 from branch.role r where r.id = seed.id);

insert into branch.role_permission (role_id, permission_id, granted_by)
select seed.role_id, seed.permission_id, 'g1'
from (values
  ('GRL00001', 'PRM00001'),
  ('GRL00001', 'PRM00002'),
  ('GRL00001', 'PRM00003'),
  ('GRL00003', 'PRM00007'),
  ('GRL00003', 'PRM00008'),
  ('GRL00006', 'PRM00011'),
  ('GRL00006', 'PRM00012'),
  ('GRL00007', 'PRM00004'),
  ('GRL00007', 'PRM00005'),
  ('GRL00009', 'PRM00007')
) as seed (role_id, permission_id)
where not exists (
  select 1 from branch.role_permission rp
  where rp.role_id = seed.role_id and rp.permission_id = seed.permission_id
);

insert into branch.compliance_obligation_type (
  id, code, document_name, object_type, source_table, source_column, instrument,
  warning_days, escalation_days, owner_role_code, blocks_code, confirmation_status,
  status, valid_from, is_current, is_active, reason, change_note, created_by, updated_by
)
select seed.id, seed.code, seed.document_name, seed.object_type, seed.source_table, seed.source_column,
       seed.instrument, 30, 7, seed.owner_role_code, seed.blocks_code, 'CANDIDATE',
       'PUBLISHED', current_date, true, true, 'New record',
       'warning_days 30 is a placeholder until the compliance consultant confirms it',
       'g1', 'g1'
from (values
  ('OBL00001', 'VEHICLE_FITNESS', 'Fitness certificate', 'VEHICLE', 'branch.vehicle', 'fitness_expiry', 'Motor Vehicles Act', 'R-SAFE', 'VEHICLE_FITNESS_EXPIRED'),
  ('OBL00002', 'VEHICLE_INSURANCE', 'Vehicle insurance', 'VEHICLE', 'branch.vehicle', 'insurance_expiry', null, 'R-SAFE', 'VEHICLE_INSURANCE_EXPIRED'),
  ('OBL00003', 'VEHICLE_PERMIT', 'Vehicle permit', 'VEHICLE', 'branch.vehicle', 'permit_expiry', null, 'R-SAFE', 'VEHICLE_PERMIT_EXPIRED'),
  ('OBL00004', 'DRIVER_DL', 'Driving licence', 'DRIVER', 'branch.driver', 'dl_valid_to', 'Motor Vehicles Act', 'R-SAFE', 'DRIVER_DL_EXPIRED'),
  ('OBL00005', 'DRIVER_DG', 'Hazard endorsement', 'DRIVER', 'branch.driver', 'haz_endorsement_to', 'Petroleum Rules', 'R-SAFE', 'DRIVER_DG_ENDORSEMENT_EXPIRED'),
  ('OBL00006', 'HAULIER_INSURANCE', 'Haulier insurance', 'HAULIER', 'branch.haulier', 'insurance_expiry', null, 'R-FIN', null),
  ('OBL00007', 'CYLINDER_REQUAL', 'Cylinder requalification', 'CYLINDER', 'branch.cylinder', 'requalification_due', 'Gas Cylinder Rules', 'R-QA', 'REQUAL_EXPIRED'),
  ('OBL00008', 'SP_PERMIT', 'Shipping point permit', 'SHIPPING_POINT', 'branch.shipping_point', 'permit_expiry', null, 'R-SAFE', null)
) as seed (id, code, document_name, object_type, source_table, source_column, instrument, owner_role_code, blocks_code)
where not exists (select 1 from branch.compliance_obligation_type o where o.id = seed.id);
