import type { Pool, PoolClient } from "pg";

import { allocateGindexId } from "../services/allocate-gindex";

type Db = Pool | PoolClient;

export type BlockRow = {
  id: string;
  code: string;
  name: string;
  klass: "STATUTORY" | "COMMERCIAL";
  statutoryBasis: string | null;
  basisKind: string | null;
  instrument: string | null;
  owningModule: string;
  permissionCode: string | null;
  confirmationStatus: string;
  confirmedByRef: string | null;
  defaultReviewDays: number | null;
  requiresCountersignAlways: boolean;
  versionNo: number;
  isActive: boolean;
};

export type ReasonRow = {
  id: string;
  code: string;
  label: string;
  permissionCode: string;
  blockCode: string | null;
  pattern: string | null;
};

const BLOCK_COLS = `
  id, code, name, klass, statutory_basis as "statutoryBasis", basis_kind as "basisKind",
  instrument, owning_module as "owningModule", permission_code as "permissionCode",
  confirmation_status as "confirmationStatus", confirmed_by_ref as "confirmedByRef",
  default_review_days as "defaultReviewDays",
  requires_countersign_always as "requiresCountersignAlways",
  version_no as "versionNo", is_active as "isActive"
`;

export class GovernanceRepository {
  constructor(readonly pool: Pool) {}

  async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const value = await fn(client);
      await client.query("commit");
      return value;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  allocate(db: Db, code: string) {
    return allocateGindexId(db, code);
  }

  async publishedBlocks(): Promise<BlockRow[]> {
    const result = await this.pool.query<BlockRow>(
      `select ${BLOCK_COLS} from branch.block_definition
       where is_current and deleted_at is null and status = 'PUBLISHED' and is_active
       order by code`,
    );
    return result.rows;
  }

  async block(code: string): Promise<BlockRow | null> {
    const result = await this.pool.query<BlockRow>(
      `select ${BLOCK_COLS} from branch.block_definition
       where upper(code) = upper($1) and is_current and deleted_at is null and status = 'PUBLISHED'
       limit 1`,
      [code],
    );
    return result.rows[0] ?? null;
  }

  async reasonCodes(permissionCode: string, blockCode: string | null): Promise<ReasonRow[]> {
    const result = await this.pool.query<ReasonRow>(
      `select id, code, label, permission_code as "permissionCode", block_code as "blockCode",
              requires_reference_pattern as pattern
       from branch.override_reason_code
       where is_current and deleted_at is null and status = 'PUBLISHED' and is_active
         and permission_code = $1
         and (block_code is null or block_code = $2)
       order by sort_order, code`,
      [permissionCode, blockCode],
    );
    return result.rows;
  }

  async countReasons(permissionCode: string): Promise<number> {
    const result = await this.pool.query<{ n: number }>(
      `select count(*)::int as n from branch.override_reason_code
       where is_current and deleted_at is null and status = 'PUBLISHED' and is_active
         and permission_code = $1`,
      [permissionCode],
    );
    return result.rows[0]?.n ?? 0;
  }

  async findIdempotency(key: string) {
    const result = await this.pool.query<{ id: string }>(
      `select id from branch.override where idempotency_key = $1`,
      [key],
    );
    return result.rows[0]?.id ?? null;
  }

  async nextReference(db: Db): Promise<string> {
    const result = await db.query<{ n: string }>(`select nextval('branch.override_ref_seq')::text as n`);
    return `OVR-${result.rows[0]!.n}`;
  }

  async insertOverride(db: Db, row: Record<string, unknown>) {
    const id = await this.allocate(db, "OVR");
    await db.query(
      `insert into branch.override (
         id, reference_no, block_code, permission_code, module_code, object_ref, object_type,
         what_was_overridden, reason_code_id, reason_code, grounds, reference_evidence, review_by,
         raised_by, raised_by_role_code, status, single_signature, counter_signed_by, counter_signed_at,
         effect_applied, idempotency_key
       ) values (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::date,$14,$15,$16,$17,$18,
         case when $18::text is null then null else now() end, false, $19
       )`,
      [
        id, row.referenceNo, row.blockCode, row.permissionCode, row.moduleCode, row.objectRef, row.objectType,
        row.what, row.reasonCodeId, row.reasonLabel, row.grounds, row.reference, row.reviewBy,
        row.raisedBy, row.roleCode, row.status, row.singleSignature, row.counterSignedBy, row.idempotencyKey,
      ],
    );
    return id;
  }

  async insertEvent(db: Db, row: {
    overrideId: string;
    event: string;
    actorId: string | null;
    role: string | null;
    note: string | null;
    before: string | null;
    after: string;
  }) {
    const id = await this.allocate(db, "OEV");
    await db.query(
      `insert into branch.override_event (
         id, override_id, event, actor_id, actor_role_code, note, status_before, status_after
       ) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, row.overrideId, row.event, row.actorId, row.role, row.note, row.before, row.after],
    );
  }

  async lockOverride(db: Db, ref: string) {
    const result = await db.query(
      `select id, reference_no as "referenceNo", block_code as "blockCode", permission_code as "permissionCode",
              module_code as "moduleCode", object_ref as "objectRef", object_type as "objectType",
              what_was_overridden as "whatWasOverridden", reason_code as "reasonCode", grounds,
              reference_evidence as "referenceEvidence", review_by::text as "reviewBy",
              raised_by as "raisedBy", raised_by_role_code as "raisedByRoleCode", raised_at::text as "raisedAt",
              status, single_signature as "singleSignature", counter_signed_by as "counterSignedBy",
              counter_signed_at::text as "counterSignedAt", revoked_by as "revokedBy",
              revoked_at::text as "revokedAt", revoke_reason as "revokeReason",
              effect_applied as "effectApplied", effect_applied_at::text as "effectAppliedAt",
              version_no as "versionNo"
       from branch.override where reference_no = $1 for update`,
      [ref],
    );
    return result.rows[0] as OverrideRow | undefined;
  }

  async getOverride(ref: string) {
    const result = await this.pool.query(
      `select id, reference_no as "referenceNo", block_code as "blockCode", permission_code as "permissionCode",
              module_code as "moduleCode", object_ref as "objectRef", object_type as "objectType",
              what_was_overridden as "whatWasOverridden", reason_code as "reasonCode", grounds,
              reference_evidence as "referenceEvidence", review_by::text as "reviewBy",
              raised_by as "raisedBy", raised_by_role_code as "raisedByRoleCode", raised_at::text as "raisedAt",
              status, single_signature as "singleSignature", counter_signed_by as "counterSignedBy",
              counter_signed_at::text as "counterSignedAt", revoked_by as "revokedBy",
              revoked_at::text as "revokedAt", revoke_reason as "revokeReason",
              effect_applied as "effectApplied", effect_applied_at::text as "effectAppliedAt",
              version_no as "versionNo"
       from branch.override where reference_no = $1`,
      [ref],
    );
    return result.rows[0] as OverrideRow | undefined;
  }

  async events(overrideId: string) {
    const result = await this.pool.query(
      `select id, event, actor_id as "actorId", actor_role_code as "actorRoleCode",
              occurred_at::text as "occurredAt", note, status_before as "statusBefore", status_after as "statusAfter"
       from branch.override_event where override_id = $1 order by occurred_at, id`,
      [overrideId],
    );
    return result.rows;
  }

  async listOverrides(filters: {
    status: string[];
    moduleCode: string | null;
    blockCode: string | null;
    objectRef: string | null;
    limit: number;
    offset: number;
  }) {
    const result = await this.pool.query(
      `select reference_no as "referenceNo", block_code as "blockCode", module_code as "moduleCode",
              object_ref as "objectRef", status, effect_applied as "effectApplied",
              raised_by as "raisedBy", raised_at::text as "raisedAt", review_by::text as "reviewBy",
              version_no as "versionNo"
       from branch.override
       where (cardinality($1::text[]) = 0 or status = any($1::text[]))
         and ($2::text is null or module_code = $2)
         and ($3::text is null or block_code = $3)
         and ($4::text is null or object_ref = $4)
       order by raised_at desc
       limit $5 offset $6`,
      [filters.status, filters.moduleCode, filters.blockCode, filters.objectRef, filters.limit, filters.offset],
    );
    const counts = await this.pool.query<{ status: string; n: number }>(
      `select status, count(*)::int as n from branch.override group by status`,
    );
    return { items: result.rows, counts: counts.rows };
  }

  async markCountersign(db: Db, id: string, actor: string, versionNo: number) {
    const result = await db.query(
      `update branch.override
       set status = 'ACTIVE', counter_signed_by = $2, counter_signed_at = now(),
           version_no = version_no + 1, single_signature = false
       where id = $1 and version_no = $3 and status = 'PENDING_COUNTERSIGN'`,
      [id, actor, versionNo],
    );
    return result.rowCount ?? 0;
  }

  async markRevoke(db: Db, id: string, actor: string, reason: string, versionNo: number) {
    const result = await db.query(
      `update branch.override
       set status = 'REVOKED', revoked_by = $2, revoked_at = now(), revoke_reason = $3,
           version_no = version_no + 1
       where id = $1 and version_no = $4 and status in ('PENDING_COUNTERSIGN', 'ACTIVE')`,
      [id, actor, reason, versionNo],
    );
    return result.rowCount ?? 0;
  }

  async markEffect(db: Db, id: string) {
    await db.query(
      `update branch.override set effect_applied = true, effect_applied_at = now()
       where id = $1 and effect_applied = false and status = 'ACTIVE'`,
      [id],
    );
  }

  async trySweepLock(db: Db): Promise<boolean> {
    const result = await db.query<{ locked: boolean }>(
      `select pg_try_advisory_xact_lock(hashtext('g1-compliance-sweep')) as locked`,
    );
    return result.rows[0]?.locked === true;
  }

  async expiryRows() {
    const result = await this.pool.query<{
      obligationCode: string;
      objectType: string;
      objectId: string;
      objectLabel: string;
      divisionId: string | null;
      expiresOn: string;
    }>(
      `select obligation_code as "obligationCode", object_type as "objectType", object_id as "objectId",
              object_label as "objectLabel", division_id as "divisionId", expires_on::text as "expiresOn"
       from branch.compliance_expiry_v`,
    );
    return result.rows;
  }

  async obligations() {
    const result = await this.pool.query(
      `select id, code, document_name as "documentName", object_type as "objectType",
              source_table as "sourceTable", source_column as "sourceColumn", instrument,
              warning_days as "warningDays", escalation_days as "escalationDays",
              owner_role_code as "ownerRoleCode", blocks_code as "blocksCode",
              confirmation_status as "confirmationStatus"
       from branch.compliance_obligation_type
       where is_current and deleted_at is null and status = 'PUBLISHED' and is_active
       order by code`,
    );
    return result.rows as ObligationRow[];
  }

  async insertSweep(db: Db, row: {
    trigger: string;
    asOf: string;
    expired: number;
    warning: number;
    escalation: number;
    tracked: number;
    types: number;
    durationMs: number;
  }) {
    const id = await this.allocate(db, "CSW");
    await db.query(
      `insert into branch.compliance_sweep (
         id, trigger, as_of_date, expired_count, within_warning_count, within_escalation_count,
         tracked_count, object_type_count, duration_ms
       ) values ($1,$2,$3::date,$4,$5,$6,$7,$8,$9)`,
      [id, row.trigger, row.asOf, row.expired, row.warning, row.escalation, row.tracked, row.types, row.durationMs],
    );
    return id;
  }

  async insertSweepItem(db: Db, row: {
    sweepId: string;
    obligationId: string;
    objectType: string;
    objectId: string;
    objectLabel: string;
    expiresOn: string;
    days: number;
    band: string;
    blocksCode: string | null;
    notified: boolean;
  }) {
    const id = await this.allocate(db, "CSI");
    await db.query(
      `insert into branch.compliance_sweep_item (
         id, sweep_id, obligation_type_id, object_type, object_id, object_label, expires_on,
         days_remaining, band, blocks_code, notified_at
       ) values ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10, case when $11 then now() else null end)`,
      [
        id, row.sweepId, row.obligationId, row.objectType, row.objectId, row.objectLabel, row.expiresOn,
        row.days, row.band, row.blocksCode, row.notified,
      ],
    );
  }

  async previousBand(objectType: string, objectId: string, obligationId: string): Promise<string | null> {
    const result = await this.pool.query<{ band: string }>(
      `select i.band from branch.compliance_sweep_item i
       join branch.compliance_sweep s on s.id = i.sweep_id
       where i.object_type = $1 and i.object_id = $2 and i.obligation_type_id = $3
       order by s.ran_at desc limit 1`,
      [objectType, objectId, obligationId],
    );
    return result.rows[0]?.band ?? null;
  }

  async sweeps() {
    const result = await this.pool.query(
      `select id, ran_at::text as "ranAt", trigger, as_of_date::text as "asOfDate",
              expired_count as "expiredCount", within_warning_count as "withinWarningCount",
              within_escalation_count as "withinEscalationCount", tracked_count as "trackedCount",
              object_type_count as "objectTypeCount", duration_ms as "durationMs"
       from branch.compliance_sweep order by ran_at desc limit 30`,
    );
    return result.rows;
  }

  async authority() {
    const permissions = await this.pool.query(
      `select code, name, category, is_override_authority as "isOverrideAuthority"
       from branch.permission where is_current and deleted_at is null and status = 'PUBLISHED' order by category, code`,
    );
    const roles = await this.pool.query(
      `select code, name, is_wildcard as "isWildcard"
       from branch.role where is_current and deleted_at is null and status = 'PUBLISHED' order by code`,
    );
    const grants = await this.pool.query(
      `select r.code as "roleCode", p.code as "permissionCode"
       from branch.role_permission rp
       join branch.role r on r.id = rp.role_id
       join branch.permission p on p.id = rp.permission_id
       order by r.code, p.code`,
    );
    return { permissions: permissions.rows, roles: roles.rows, grants: grants.rows };
  }

  async lapsePending(db: Db, asOf: string) {
    const result = await db.query<{ id: string; status: string }>(
      `update branch.override
       set status = 'LAPSED'
       where status = 'PENDING_COUNTERSIGN' and raised_at < ($1::date - interval '7 days')
       returning id, 'PENDING_COUNTERSIGN' as status`,
      [asOf],
    );
    return result.rows;
  }

  async reviewDue(db: Db, asOf: string) {
    const result = await db.query<{ id: string }>(
      `select o.id from branch.override o
       where o.status = 'ACTIVE' and o.review_by < $1::date
         and not exists (
           select 1 from branch.override_event e
           where e.override_id = o.id and e.event = 'REVIEW_DUE'
         )`,
      [asOf],
    );
    return result.rows;
  }

  async closeCurrentBlock(db: Db, id: string, actor: string) {
    await db.query(
      `update branch.block_definition set is_current = false, updated_at = now(), updated_by = $2 where id = $1`,
      [id, actor],
    );
  }

  async insertBlockVersion(db: Db, row: BlockRow & { reason: string; changeNote: string; actor: string }) {
    const id = await this.allocate(db, "BLK");
    await db.query(
      `insert into branch.block_definition (
         id, code, name, klass, statutory_basis, basis_kind, instrument, owning_module, permission_code,
         confirmation_status, confirmed_by_ref, default_review_days, requires_countersign_always,
         status, valid_from, version_no, is_current, is_active, reason, change_note, created_by, updated_by
       ) values (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'PUBLISHED', current_date, $14, true, $15, $16, $17, $18, $18
       )`,
      [
        id, row.code, row.name, row.klass, row.statutoryBasis, row.basisKind, row.instrument, row.owningModule,
        row.permissionCode, row.confirmationStatus, row.confirmedByRef, row.defaultReviewDays,
        row.requiresCountersignAlways, row.versionNo, row.isActive, row.reason, row.changeNote, row.actor,
      ],
    );
    return id;
  }
}

export type OverrideRow = {
  id: string;
  referenceNo: string;
  blockCode: string;
  permissionCode: string;
  moduleCode: string;
  objectRef: string;
  objectType: string | null;
  whatWasOverridden: string;
  reasonCode: string;
  grounds: string;
  referenceEvidence: string;
  reviewBy: string;
  raisedBy: string;
  raisedByRoleCode: string;
  raisedAt: string;
  status: string;
  singleSignature: boolean;
  counterSignedBy: string | null;
  counterSignedAt: string | null;
  revokedBy: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  effectApplied: boolean;
  effectAppliedAt: string | null;
  versionNo: number;
};

export type ObligationRow = {
  id: string;
  code: string;
  documentName: string;
  objectType: string;
  sourceTable: string;
  sourceColumn: string;
  instrument: string | null;
  warningDays: number;
  escalationDays: number | null;
  ownerRoleCode: string;
  blocksCode: string | null;
  confirmationStatus: string;
};
