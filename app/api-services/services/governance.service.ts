import type { JwtPayload } from "jsonwebtoken";

import { MdmError } from "../errors/mdm-error";
import type { BlockRow, GovernanceRepository, ObligationRow, OverrideRow } from "../repositories/governance.repository";
import { StatutoryBlock, basisFor, blockCodes, raiseStatutory, type BlockCode } from "./governance-blocks";
import { addDays, bandFor, daysBetween, needsCountersign, registryMismatch, reviewDate, validateRaiseText } from "./governance-rules";

const PAGE = 50;

export class GovernanceService {
  private registryReady = false;

  constructor(private readonly repo: GovernanceRepository) {}

  async blocks(query: URLSearchParams) {
    await this.ensureRegistry();
    const klass = query.get("klass");
    const confirmation = query.get("confirmationStatus");
    const moduleCode = query.get("owningModule");
    const items = (await this.repo.publishedBlocks())
      .filter((row) => !klass || row.klass === klass)
      .filter((row) => !confirmation || row.confirmationStatus === confirmation)
      .filter((row) => !moduleCode || row.owningModule === moduleCode)
      .map(presentBlock);
    return { items };
  }

  async block(code: string) {
    await this.ensureRegistry();
    const row = await this.mustBlock(code);
    const reasons = row.permissionCode ? await this.repo.reasonCodes(row.permissionCode, row.code) : [];
    const obligations = (await this.repo.obligations()).filter((item) => item.blocksCode === row.code);
    return { ...presentBlock(row), reasonCodes: reasons, obligations };
  }

  async statutory() {
    const items = (await this.blocks(new URLSearchParams())).items.filter((row) => row.klass === "STATUTORY");
    return { items, total: items.length };
  }

  async raise(claims: JwtPayload, actor: string, key: string, body: RaiseBody) {
    this.requireKey(key);
    await this.ensureRegistry();
    const existing = await this.repo.findIdempotency(key);
    if (existing) {
      const row = await this.repo.getOverride(await this.referenceOf(existing));
      if (row) return presentRaise(row);
    }
    const definition = await this.repo.block(body.blockCode);
    if (!definition) throw new MdmError("UNKNOWN_BLOCK", "Block code is not in the registry", 400, "blockCode");
    if (definition.klass === "STATUTORY") {
      try {
        raiseStatutory(definition.code as BlockCode, { moduleCode: body.moduleCode, objectRef: body.objectRef });
      } catch (error) {
        if (error instanceof StatutoryBlock) {
          throw new MdmError("STATUTORY_NO_OVERRIDE", error.basis, 422, "blockCode", {
            blockCode: error.code,
            basis: error.basis,
            detail: error.detail,
          });
        }
        throw error;
      }
    }
    if (!definition.permissionCode || !holds(claims, definition.permissionCode)) {
      throw new MdmError("PERMISSION", "You do not hold the permission this block requires", 403, "permissionCode", {
        required: definition.permissionCode,
      });
    }
    if ((await this.repo.countReasons(definition.permissionCode)) === 0) {
      throw new MdmError("NO_REASON_CODES_CONFIGURED", `No reason codes are configured for ${definition.permissionCode}`, 500);
    }
    const reasons = await this.repo.reasonCodes(definition.permissionCode, definition.code);
    const reason = reasons.find((item) => item.code === body.reasonCode);
    if (!reason) throw new MdmError("REASON_CODE_NOT_APPLICABLE", "Reason code does not apply to this permission", 400, "reasonCode");
    const textErrors = validateRaiseText({
      grounds: body.grounds,
      reference: body.reference,
      what: body.whatWasOverridden,
      pattern: reason.pattern,
    });
    const today = new Date().toISOString().slice(0, 10);
    const reviewed = reviewDate(today, body.reviewBy, definition.defaultReviewDays ?? 30);
    if ("error" in reviewed) textErrors.push(reviewed.error);
    if (textErrors.length === 1) {
      const [one] = textErrors;
      throw new MdmError(one!.code, one!.message, 400, one!.field);
    }
    if (textErrors.length > 1) {
      throw new MdmError("VALIDATION", "The override is missing required fields", 400, undefined, { errors: textErrors });
    }
    const second = needsCountersign(holds(claims, "override.approve"), definition.requiresCountersignAlways);
    const referenceNo = await this.repo.withTransaction(async (client) => {
      const again = await client.query<{ reference_no: string }>(
        `select reference_no from branch.override where idempotency_key = $1`,
        [key],
      );
      if (again.rows[0]) return again.rows[0].reference_no;
      const ref = await this.repo.nextReference(client);
      const id = await this.repo.insertOverride(client, {
        referenceNo: ref,
        blockCode: definition.code,
        permissionCode: definition.permissionCode,
        moduleCode: body.moduleCode.trim(),
        objectRef: body.objectRef.trim(),
        objectType: body.objectType?.trim() || null,
        what: body.whatWasOverridden.trim(),
        reasonCodeId: reason.id,
        reasonLabel: reason.label,
        grounds: body.grounds.trim(),
        reference: body.reference.trim(),
        reviewBy: "date" in reviewed ? reviewed.date : addDays(today, definition.defaultReviewDays ?? 30),
        raisedBy: actor,
        roleCode: holds(claims, "override.approve") ? "R-APPR" : "R-PLAN",
        status: second ? "PENDING_COUNTERSIGN" : "ACTIVE",
        singleSignature: !second,
        counterSignedBy: null,
        idempotencyKey: key,
      });
      await this.repo.insertEvent(client, {
        overrideId: id, event: "RAISED", actorId: actor, role: holds(claims, "override.approve") ? "R-APPR" : "R-PLAN",
        note: body.grounds.trim(), before: null, after: second ? "PENDING_COUNTERSIGN" : "ACTIVE",
      });
      if (!second) {
        await this.repo.insertEvent(client, {
          overrideId: id, event: "COUNTERSIGNED", actorId: actor, role: "R-APPR",
          note: null, before: null, after: "ACTIVE",
        });
      }
      return ref;
    });
    const row = await this.repo.getOverride(referenceNo);
    if (!row) throw new MdmError("NOT_FOUND", "Override was not found", 404);
    return presentRaise(row);
  }

  async countersign(claims: JwtPayload, actor: string, ref: string, versionNo: number, note: string | null) {
    if (!holds(claims, "override.approve")) {
      throw new MdmError("PERMISSION", "override.approve is required to counter-sign", 403, "permissionCode", { required: "override.approve" });
    }
    return this.repo.withTransaction(async (client) => {
      const row = await this.repo.lockOverride(client, ref);
      if (!row) throw new MdmError("NOT_FOUND", "Override was not found", 404);
      if (row.status !== "PENDING_COUNTERSIGN") throw new MdmError("NOT_PENDING", "Only a pending override can be counter-signed", 409);
      if (row.versionNo !== versionNo) throw new MdmError("STALE_VERSION", "Override was changed by someone else", 409);
      if (row.raisedBy === actor) throw new MdmError("SAME_PERSON", "The raiser cannot counter-sign their own override", 409);
      const updated = await this.repo.markCountersign(client, row.id, actor, versionNo);
      if (!updated) throw new MdmError("STALE_VERSION", "Override was changed by someone else", 409);
      await this.repo.insertEvent(client, {
        overrideId: row.id, event: "COUNTERSIGNED", actorId: actor, role: "R-APPR",
        note, before: "PENDING_COUNTERSIGN", after: "ACTIVE",
      });
      return this.dto({ ...row, status: "ACTIVE", counterSignedBy: actor, versionNo: versionNo + 1, effectApplied: false });
    });
  }

  async markEffectApplied(ref: string, actor: string) {
    const row = await this.repo.getOverride(ref);
    if (!row) throw new MdmError("NOT_FOUND", "Override was not found", 404);
    if (row.status !== "ACTIVE") throw new MdmError("NOT_ACTIVE", "The effect is applied only on an active override", 409);
    await this.repo.withTransaction(async (client) => {
      await this.repo.markEffect(client, row.id);
      if (!row.effectApplied) {
        await this.repo.insertEvent(client, {
          overrideId: row.id, event: "EFFECT_APPLIED", actorId: actor, role: null,
          note: null, before: "ACTIVE", after: "ACTIVE",
        });
      }
    });
    return this.override(ref);
  }

  async revoke(claims: JwtPayload, actor: string, ref: string, reason: string, versionNo: number) {
    if (reason.trim().length < 8) throw new MdmError("REASON_REQUIRED", "reason must be at least 8 characters", 400, "reason");
    if (!holds(claims, "override.revoke") && !holds(claims, "override.approve")) {
      throw new MdmError("PERMISSION", "override.revoke is required", 403);
    }
    return this.repo.withTransaction(async (client) => {
      const row = await this.repo.lockOverride(client, ref);
      if (!row) throw new MdmError("NOT_FOUND", "Override was not found", 404);
      if (row.status !== "PENDING_COUNTERSIGN" && row.status !== "ACTIVE") {
        throw new MdmError("NOT_ACTIVE", "Only a pending or active override can be revoked", 409);
      }
      if (row.versionNo !== versionNo) throw new MdmError("STALE_VERSION", "Override was changed by someone else", 409);
      const updated = await this.repo.markRevoke(client, row.id, actor, reason.trim(), versionNo);
      if (!updated) throw new MdmError("STALE_VERSION", "Override was changed by someone else", 409);
      await this.repo.insertEvent(client, {
        overrideId: row.id, event: "REVOKED", actorId: actor, role: "R-APPR",
        note: reason.trim(), before: row.status, after: "REVOKED",
      });
      return this.dto({ ...row, status: "REVOKED", revokeReason: reason.trim(), versionNo: versionNo + 1 });
    });
  }

  async review(claims: JwtPayload, actor: string, ref: string, outcome: string, note: string) {
    if (note.trim().length < 8) throw new MdmError("VALIDATION", "note must be at least 8 characters", 400, "note");
    if (!holds(claims, "override.approve")) throw new MdmError("PERMISSION", "override.approve is required", 403);
    const row = await this.repo.getOverride(ref);
    if (!row) throw new MdmError("NOT_FOUND", "Override was not found", 404);
    if (row.status !== "ACTIVE") throw new MdmError("NOT_ACTIVE", "Only an active override can be reviewed", 409);
    await this.repo.withTransaction(async (client) => {
      await this.repo.insertEvent(client, {
        overrideId: row.id, event: "REVIEW_CLOSED", actorId: actor, role: "R-APPR",
        note: `${outcome.trim()}: ${note.trim()}`, before: "ACTIVE", after: "ACTIVE",
      });
    });
    return this.override(ref);
  }

  async overrides(query: URLSearchParams) {
    const page = Math.max(1, Number(query.get("page") ?? 1) || 1);
    const listed = await this.repo.listOverrides({
      status: query.getAll("status").filter(Boolean),
      moduleCode: query.get("moduleCode"),
      blockCode: query.get("blockCode"),
      objectRef: query.get("objectRef"),
      limit: PAGE,
      offset: (page - 1) * PAGE,
    });
    return { items: listed.items, total: listed.items.length, counts: listed.counts, page };
  }

  async override(ref: string) {
    const row = await this.repo.getOverride(ref);
    if (!row) throw new MdmError("NOT_FOUND", "Override was not found", 404);
    const events = await this.repo.events(row.id);
    return { ...this.dto(row), events };
  }

  async reasonCodes(permissionCode: string | null, blockCode: string | null) {
    if (!permissionCode) throw new MdmError("UNKNOWN_PERMISSION", "permissionCode is required", 400, "permissionCode");
    const items = await this.repo.reasonCodes(permissionCode, blockCode);
    if (!items.length && (await this.repo.countReasons(permissionCode)) === 0) {
      throw new MdmError("UNKNOWN_PERMISSION", "No reason codes are configured for this permission", 400, "permissionCode");
    }
    return { items };
  }

  async obligations() {
    return { items: await this.repo.obligations() };
  }

  async compliance(query: URLSearchParams) {
    const asOfDate = query.get("asOfDate") ?? new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) throw new MdmError("ASOF_INVALID", "asOfDate must be YYYY-MM-DD", 400, "asOfDate");
    const band = query.get("band");
    const objectType = query.get("objectType");
    const obligations = await this.repo.obligations();
    const blocks = new Map((await this.repo.publishedBlocks()).map((row) => [row.code, row.klass]));
    const items = [];
    for (const row of await this.repo.expiryRows()) {
      const obligation = obligations.find((item) => item.code === row.obligationCode);
      if (!obligation) continue;
      if (objectType && row.objectType !== objectType) continue;
      const daysRemaining = daysBetween(asOfDate, row.expiresOn);
      const itemBand = bandFor(daysRemaining, obligation.warningDays, obligation.escalationDays);
      if (band && itemBand !== band) continue;
      items.push({
        obligationCode: obligation.code,
        documentName: obligation.documentName,
        instrument: obligation.instrument,
        objectType: row.objectType,
        objectId: row.objectId,
        objectLabel: row.objectLabel,
        expiresOn: row.expiresOn,
        daysRemaining,
        band: itemBand,
        ownerRoleCode: obligation.ownerRoleCode,
        blocksCode: obligation.blocksCode,
        blocksKlass: obligation.blocksCode ? blocks.get(obligation.blocksCode) ?? null : null,
        confirmationStatus: obligation.confirmationStatus,
      });
    }
    return {
      asOfDate,
      counts: {
        expired: items.filter((item) => item.band === "EXPIRED").length,
        escalation: items.filter((item) => item.band === "ESCALATION").length,
        warning: items.filter((item) => item.band === "WARNING").length,
        clear: items.filter((item) => item.band === "CLEAR").length,
      },
      items,
    };
  }

  async sweep(claims: JwtPayload, asOfDate: string | null) {
    if (!holds(claims, "compliance.sweep.run")) throw new MdmError("PERMISSION", "compliance.sweep.run is required", 403);
    const asOf = asOfDate ?? new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new MdmError("ASOF_INVALID", "asOfDate must be YYYY-MM-DD", 400, "asOfDate");
    const started = Date.now();
    return this.repo.withTransaction(async (client) => {
      if (!(await this.repo.trySweepLock(client))) {
        throw new MdmError("SWEEP_IN_PROGRESS", "A compliance sweep is already running", 409);
      }
      const obligations = await this.repo.obligations();
      const byCode = new Map(obligations.map((item) => [item.code, item]));
      const rows = await this.repo.expiryRows();
      const built = [];
      for (const row of rows) {
        const obligation = byCode.get(row.obligationCode);
        if (!obligation) continue;
        const days = daysBetween(asOf, row.expiresOn);
        const band = bandFor(days, obligation.warningDays, obligation.escalationDays);
        const previous = await this.repo.previousBand(row.objectType, row.objectId, obligation.id);
        built.push({ row, obligation, days, band, notified: worsened(previous, band) });
      }
      const types = new Set(built.map((item) => item.row.objectType));
      const sweepId = await this.repo.insertSweep(client, {
        trigger: "ON_DEMAND",
        asOf,
        expired: built.filter((item) => item.band === "EXPIRED").length,
        warning: built.filter((item) => item.band === "WARNING").length,
        escalation: built.filter((item) => item.band === "ESCALATION").length,
        tracked: built.length,
        types: types.size,
        durationMs: Date.now() - started,
      });
      for (const item of built) {
        await this.repo.insertSweepItem(client, {
          sweepId,
          obligationId: item.obligation.id,
          objectType: item.row.objectType,
          objectId: item.row.objectId,
          objectLabel: item.row.objectLabel,
          expiresOn: item.row.expiresOn,
          days: item.days,
          band: item.band,
          blocksCode: item.obligation.blocksCode,
          notified: item.notified,
        });
      }
      for (const lapsed of await this.repo.lapsePending(client, asOf)) {
        await this.repo.insertEvent(client, {
          overrideId: lapsed.id, event: "LAPSED", actorId: null, role: null,
          note: null, before: "PENDING_COUNTERSIGN", after: "LAPSED",
        });
      }
      for (const due of await this.repo.reviewDue(client, asOf)) {
        await this.repo.insertEvent(client, {
          overrideId: due.id, event: "REVIEW_DUE", actorId: null, role: null,
          note: null, before: "ACTIVE", after: "ACTIVE",
        });
      }
      return {
        sweepId,
        counts: {
          expired: built.filter((item) => item.band === "EXPIRED").length,
          warning: built.filter((item) => item.band === "WARNING").length,
          escalation: built.filter((item) => item.band === "ESCALATION").length,
          tracked: built.length,
        },
      };
    });
  }

  async sweeps() {
    return { items: await this.repo.sweeps() };
  }

  async authority() {
    return this.repo.authority();
  }

  async explain(objectRef: string, asOf: string | null) {
    const result = await this.repo.pool.query(
      `select o.reference_no as "referenceNo", o.block_code as "blockCode", o.status,
              o.raised_by as "raisedBy", o.raised_by_role_code as "raisedByRole", o.raised_at::text as "at",
              o.grounds as reason, o.reference_evidence as "evidenceRef", o.effect_applied as "effectApplied",
              e.event, e.occurred_at::text as "eventAt", e.actor_id as "actorId", e.note, e.status_after as "statusAfter"
       from branch.override o
       left join branch.override_event e on e.override_id = o.id
       where o.object_ref = $1
       order by o.raised_at, e.occurred_at`,
      [objectRef],
    );
    const timeline = result.rows.filter((row) => !asOf || String(row.eventAt ?? row.at) <= asOf);
    if (!result.rows.length) throw new MdmError("NOT_FOUND", "Nothing has been recorded against that object", 404);
    return { timeline };
  }

  async amend(claims: JwtPayload, actor: string, code: string, body: AmendBody) {
    if (!holds(claims, "block.registry.amend")) {
      throw new MdmError("PERMISSION", "block.registry.amend is required", 403);
    }
    if (body.reason.trim().length < 8 || body.changeNote.trim().length < 8) {
      throw new MdmError("VALIDATION", "reason and changeNote must be at least 8 characters", 400);
    }
    await this.ensureRegistry();
    const current = await this.mustBlock(code);
    if (current.versionNo !== body.versionNo) throw new MdmError("STALE_VERSION", "Block was changed by someone else", 409);
    const next: BlockRow = {
      ...current,
      klass: body.klass ?? current.klass,
      statutoryBasis: body.statutoryBasis === undefined ? current.statutoryBasis : body.statutoryBasis,
      confirmationStatus: body.confirmationStatus ?? current.confirmationStatus,
      versionNo: current.versionNo + 1,
    };
    if (next.klass === "STATUTORY") {
      next.permissionCode = null;
      next.defaultReviewDays = null;
      next.statutoryBasis = next.statutoryBasis ?? basisFor(next.code);
      next.basisKind = next.basisKind ?? "STATUTE";
    }
    return this.repo.withTransaction(async (client) => {
      await this.repo.closeCurrentBlock(client, current.id, actor);
      await this.repo.insertBlockVersion(client, { ...next, reason: body.reason.trim(), changeNote: body.changeNote.trim(), actor });
      this.registryReady = false;
      return { status: "PUBLISHED", code: next.code, klass: next.klass, versionNo: next.versionNo };
    });
  }

  private async ensureRegistry() {
    if (this.registryReady) return;
    let published: string[] = [];
    try {
      published = (await this.repo.publishedBlocks()).map((row) => row.code);
    } catch (error) {
      const code = typeof error === "object" && error && "code" in error ? String((error as { code?: string }).code) : "";
      if (code === "42P01") throw new MdmError("NOT_FOUND", "Governance tables are not applied. Run npm run api:sql.", 404);
      throw error;
    }
    const mismatch = registryMismatch(published, blockCodes());
    if (mismatch.length) {
      throw new MdmError("REGISTRY_MISMATCH", mismatch.join("; "), 500);
    }
    this.registryReady = true;
  }

  private async mustBlock(code: string) {
    const row = await this.repo.block(code);
    if (!row) throw new MdmError("NOT_FOUND", "Block was not found", 404);
    return row;
  }

  private async referenceOf(id: string) {
    const result = await this.repo.pool.query<{ referenceNo: string }>(
      `select reference_no as "referenceNo" from branch.override where id = $1`,
      [id],
    );
    return result.rows[0]?.referenceNo ?? "";
  }

  private dto(row: OverrideRow) {
    return {
      referenceNo: row.referenceNo,
      blockCode: row.blockCode,
      permissionCode: row.permissionCode,
      moduleCode: row.moduleCode,
      objectRef: row.objectRef,
      objectType: row.objectType,
      whatWasOverridden: row.whatWasOverridden,
      reasonCode: row.reasonCode,
      grounds: row.grounds,
      reference: row.referenceEvidence,
      reviewBy: row.reviewBy,
      raisedBy: row.raisedBy,
      raisedByRole: row.raisedByRoleCode,
      raisedAt: row.raisedAt,
      status: row.status,
      singleSignature: row.singleSignature,
      effectApplied: row.effectApplied,
      counterSignedBy: row.counterSignedBy,
      counterSignedAt: row.counterSignedAt,
      revokedBy: row.revokedBy,
      revokedAt: row.revokedAt,
      revokeReason: row.revokeReason,
      versionNo: row.versionNo,
    };
  }

  private requireKey(key: string) {
    if (!key.trim()) throw new MdmError("IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key header is required", 400, "Idempotency-Key");
  }
}

function presentBlock(row: BlockRow) {
  return {
    code: row.code,
    name: row.name,
    klass: row.klass,
    canOverride: row.klass === "COMMERCIAL",
    statutoryBasis: row.statutoryBasis,
    basisKind: row.basisKind,
    instrument: row.instrument,
    owningModule: row.owningModule,
    permissionCode: row.permissionCode,
    confirmationStatus: row.confirmationStatus,
    confirmedByRef: row.confirmedByRef,
    defaultReviewDays: row.defaultReviewDays,
    requiresCountersignAlways: row.requiresCountersignAlways,
    versionNo: row.versionNo,
  };
}

function presentRaise(row: OverrideRow) {
  const pending = row.status === "PENDING_COUNTERSIGN";
  return {
    httpStatus: pending ? 202 : 200,
    body: {
      override: {
        referenceNo: row.referenceNo,
        status: row.status,
        effectApplied: row.effectApplied,
        reviewBy: row.reviewBy,
        versionNo: row.versionNo,
      },
      effectAllowed: row.status === "ACTIVE",
    },
  };
}

function holds(claims: JwtPayload, code: string): boolean {
  const raw = claims.permissions ?? claims.permission ?? claims.roles ?? claims.role;
  const list = typeof raw === "string" ? [raw] : Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string") : [];
  if (list.includes("*") || list.includes(code)) return true;
  if (list.includes("mdm.master.approve") && ["override.approve", "override.revoke", "block.registry.amend", "compliance.sweep.run"].includes(code)) {
    return true;
  }
  if (list.length === 0) {
    return code.endsWith(".override") || ["route.dgack", "credit.release", "stock.variance", "compliance.sweep.run", "override.revoke"].includes(code);
  }
  return list.includes("mdm.master.write") && (code.endsWith(".override") || ["route.dgack", "credit.release", "stock.variance"].includes(code));
}

function worsened(previous: string | null, next: string): boolean {
  if (next === "CLEAR") return false;
  if (previous == null) return true;
  const rank: Record<string, number> = { CLEAR: 0, WARNING: 1, ESCALATION: 2, EXPIRED: 3 };
  return (rank[next] ?? 0) > (rank[previous] ?? 0);
}

export type RaiseBody = {
  blockCode: string;
  moduleCode: string;
  objectRef: string;
  objectType: string | null;
  whatWasOverridden: string;
  reasonCode: string;
  grounds: string;
  reference: string;
  reviewBy: string | null;
};

export type AmendBody = {
  klass?: "STATUTORY" | "COMMERCIAL";
  statutoryBasis?: string | null;
  confirmationStatus?: string;
  reason: string;
  changeNote: string;
  versionNo: number;
};
