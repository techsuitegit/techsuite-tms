import type { ServerResponse } from "node:http";

import { MdmError } from "../errors/mdm-error";
import type { AuthedRequest } from "../jwt/jwt.middleware";
import type { GovernanceService } from "../services/governance.service";
import { readJsonBody, sendJson } from "../../../server/http/io";

export class GovernanceController {
  constructor(private readonly service: GovernanceService) {}

  async blocks(req: AuthedRequest, res: ServerResponse, _params: Record<string, string>, url: URL) {
    sendJson(res, 200, await this.service.blocks(url.searchParams));
  }

  async block(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.block(required(params.code, "code")));
  }

  async statutory(req: AuthedRequest, res: ServerResponse) {
    sendJson(res, 200, await this.service.statutory());
  }

  async amend(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    const klass = body.klass == null ? undefined : text(body.klass, "klass");
    if (klass && klass !== "STATUTORY" && klass !== "COMMERCIAL") {
      throw new MdmError("VALIDATION", "klass must be STATUTORY or COMMERCIAL", 400, "klass");
    }
    sendJson(res, 200, await this.service.amend(req.claims, req.actor, required(params.code, "code"), {
      klass: klass as "STATUTORY" | "COMMERCIAL" | undefined,
      statutoryBasis: body.statutoryBasis == null ? undefined : optionalText(body.statutoryBasis),
      confirmationStatus: optionalText(body.confirmationStatus) ?? undefined,
      reason: text(body.reason, "reason"),
      changeNote: text(body.changeNote, "changeNote"),
      versionNo: integer(body.versionNo, "versionNo"),
    }));
  }

  async overrides(req: AuthedRequest, res: ServerResponse, _params: Record<string, string>, url: URL) {
    sendJson(res, 200, await this.service.overrides(url.searchParams));
  }

  async override(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.override(required(params.ref, "ref")));
  }

  async raise(req: AuthedRequest, res: ServerResponse) {
    const body = await readJsonBody(req);
    const result = await this.service.raise(req.claims, req.actor, header(req, "idempotency-key"), {
      blockCode: text(body.blockCode, "blockCode"),
      moduleCode: text(body.moduleCode, "moduleCode"),
      objectRef: text(body.objectRef, "objectRef"),
      objectType: optionalText(body.objectType),
      whatWasOverridden: text(body.whatWasOverridden, "whatWasOverridden"),
      reasonCode: text(body.reasonCode, "reasonCode"),
      grounds: text(body.grounds, "grounds"),
      reference: text(body.reference, "reference"),
      reviewBy: optionalText(body.reviewBy),
    });
    sendJson(res, result.httpStatus, result.body);
  }

  async countersign(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.countersign(
      req.claims, req.actor, required(params.ref, "ref"), integer(body.versionNo, "versionNo"), optionalText(body.note),
    ));
  }

  async revoke(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.revoke(
      req.claims, req.actor, required(params.ref, "ref"), text(body.reason, "reason"), integer(body.versionNo, "versionNo"),
    ));
  }

  async review(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.review(
      req.claims, req.actor, required(params.ref, "ref"), text(body.outcome, "outcome"), text(body.note, "note"),
    ));
  }

  async effect(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.markEffectApplied(required(params.ref, "ref"), req.actor));
  }

  async reasonCodes(req: AuthedRequest, res: ServerResponse, _params: Record<string, string>, url: URL) {
    sendJson(res, 200, await this.service.reasonCodes(url.searchParams.get("permissionCode"), url.searchParams.get("blockCode")));
  }

  async compliance(req: AuthedRequest, res: ServerResponse, _params: Record<string, string>, url: URL) {
    sendJson(res, 200, await this.service.compliance(url.searchParams));
  }

  async obligations(req: AuthedRequest, res: ServerResponse) {
    sendJson(res, 200, await this.service.obligations());
  }

  async sweep(req: AuthedRequest, res: ServerResponse) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.sweep(req.claims, optionalText(body.asOfDate)));
  }

  async sweeps(req: AuthedRequest, res: ServerResponse) {
    sendJson(res, 200, await this.service.sweeps());
  }

  async authority(req: AuthedRequest, res: ServerResponse) {
    sendJson(res, 200, await this.service.authority());
  }

  async explain(req: AuthedRequest, res: ServerResponse, params: Record<string, string>, url: URL) {
    sendJson(res, 200, await this.service.explain(required(params.ref, "ref"), url.searchParams.get("asOf")));
  }
}

function required(value: string | undefined, field: string) {
  if (!value?.trim()) throw new MdmError("VALIDATION", `${field} is required`, 400, field);
  return decodeURIComponent(value);
}

function text(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) throw new MdmError("VALIDATION", `${field} is required`, 400, field);
  return value.trim();
}

function optionalText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function integer(value: unknown, field: string) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n)) throw new MdmError("VALIDATION", `${field} must be an integer`, 400, field);
  return n;
}

function header(req: AuthedRequest, name: string) {
  const raw = req.headers[name];
  return (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
}
