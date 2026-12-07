-- All branch-schema PKs are assigned by the app via public.gindexmst (indexgenerater).
-- Drop UUID / gen_random_uuid defaults so inserts without id fail loudly.
-- Existing UUID-looking text values are left as-is; new rows get prefixed index ids.

insert into public.gindexmst (code, name, noprefix, nolength, lastno, padding)
values
  ('BVER', 'Branch version row', 'BVER', 5, 0, true),
  ('BAUD', 'Branch audit row', 'BAUD', 5, 0, true),
  ('QRUN', 'Qualification Run', 'QRUN', 5, 0, true),
  ('RRUN', 'Ranking Run', 'RRUN', 5, 0, true),
  ('ORS', 'Order Rank Score', 'ORS', 5, 0, true),
  ('RWC', 'Ranking Weight Component', 'RWC', 5, 0, true),
  ('PRCN', 'Pricing Rule Condition', 'PRCN', 5, 0, true)
on conflict (code) do nothing;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'division_version', 'division_audit',
    'shipping_point_version', 'shipping_point_audit',
    'vendor_version', 'vendor_audit',
    'terminal_version', 'terminal_audit',
    'uom_version', 'uom_audit',
    'material_version', 'material_audit',
    'storage_tank_version', 'storage_tank_audit',
    'fee_version', 'fee_audit',
    'pricing_procedure_version', 'pricing_procedure_audit',
    'pricing_rule_condition',
    'cost_centre_version', 'cost_centre_audit',
    'vehicle_version', 'vehicle_audit', 'vehicle_compartment',
    'ptl_threshold_version', 'ptl_threshold_audit',
    'cylinder_version', 'cylinder_audit',
    'telemetry_device_version', 'telemetry_device_audit',
    'zone_version', 'zone_audit',
    'haulier_version', 'haulier_audit',
    'driver_version', 'driver_audit',
    'dg_restriction_zone_version', 'dg_restriction_zone_audit',
    'delivery_order_version', 'delivery_order_audit',
    'qualification_run',
    'ranking_run', 'order_rank_score', 'ranking_weight_component'
  ]
  loop
    if to_regclass('branch.' || tbl) is null then
      continue;
    end if;
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'branch' and table_name = tbl and column_name = 'id'
    ) then
      execute format('alter table branch.%I alter column id drop default', tbl);
    end if;
  end loop;
end $$;
