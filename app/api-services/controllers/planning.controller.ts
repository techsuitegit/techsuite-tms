import type { ServerResponse } from "node:http";

import { MdmError } from "../errors/mdm-error";
import type { AuthedRequest } from "../jwt/jwt.middleware";
import type { PlanningService } from "../services/planning.service";
import { readJsonBody, sendJson, sendText } from "../../../server/http/io";

export class PlanningController {
  constructor(private readonly service: PlanningService) {}

  async list(_req: AuthedRequest, res: ServerResponse, _params: Record<string, string>, url: URL) {
    sendJson(res, 200, await this.service.list(url.searchParams));
  }

  async get(_req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.get(requireId(params.id)));
  }

  async getRoute(_req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.getRoute(requireId(params.id)));
  }

  async open(req: AuthedRequest, res: ServerResponse) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.open(req.actor, text(body.planDate, "planDate"), optionalText(body.divisionId)));
  }

  async fork(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.fork(requireId(params.id), req.actor, key(req), optionalText(body.name)));
  }

  async compare(_req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.compare(requireId(params.id)));
  }

  async promote(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.promote(requireId(params.id), req.actor, key(req), int(body.versionNo, "versionNo")));
  }

  async discard(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.discard(requireId(params.id), req.actor, text(body.reason, "reason")));
  }

  async undo(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.undo(requireId(params.id), req.actor));
  }

  async redo(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.redo(requireId(params.id), req.actor));
  }

  async edits(_req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.edits(requireId(params.id)));
  }

  async autoPlan(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.autoPlan(requireId(params.id), req.actor, key(req)));
  }

  async cluster(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.cluster(requireId(params.id), int(body.k, "k")));
  }

  async clustersToRoutes(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    const groups = Array.isArray(body.clusters) ? body.clusters.map((group) => (Array.isArray(group) ? group.map(String) : [])) : [];
    sendJson(res, 200, await this.service.clustersToRoutes(requireId(params.id), req.actor, groups));
  }

  async optimise(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.optimise(requireId(params.id), req.actor));
  }

  async createRoute(req: AuthedRequest, res: ServerResponse) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.createRoute(req.actor, {
      planId: text(body.planId, "planId"),
      sourceTerminalId: optionalText(body.sourceTerminalId),
      orderIds: Array.isArray(body.orderIds) ? body.orderIds.map(String) : [],
    }));
  }

  async patchRoute(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.patchRoute(requireId(params.id), req.actor, {
      name: optionalText(body.name) ?? undefined,
      colour: optionalText(body.colour) ?? undefined,
      sourceTerminalId: optionalText(body.sourceTerminalId) ?? undefined,
      plannedDeparture: optionalText(body.plannedDeparture) ?? undefined,
      versionNo: int(body.versionNo, "versionNo"),
    }));
  }

  async deleteRoute(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.deleteRoute(requireId(params.id), int(body.versionNo, "versionNo")));
  }

  async setVehicle(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.setVehicle(requireId(params.id), req.actor, text(body.vehicleId, "vehicleId"), int(body.versionNo, "versionNo")));
  }

  async setDriver(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.setDriver(requireId(params.id), req.actor, text(body.driverId, "driverId"), int(body.versionNo, "versionNo")));
  }

  async vehicleOptions(_req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.vehicleOptions(requireId(params.id)));
  }

  async driverOptions(_req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.driverOptions(requireId(params.id)));
  }

  async sequence(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.sequence(requireId(params.id), int(body.versionNo, "versionNo")));
  }

  async splitRoute(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.splitRoute(requireId(params.id), req.actor, int(body.versionNo, "versionNo")));
  }

  async confirm(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.confirm(requireId(params.id), req.actor, key(req), int(body.versionNo, "versionNo")));
  }

  async cancel(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.cancel(requireId(params.id), req.actor, key(req), text(body.reason, "reason"), int(body.versionNo, "versionNo")));
  }

  async timeline(_req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    sendJson(res, 200, await this.service.timeline(requireId(params.id)));
  }

  async preview(req: AuthedRequest, res: ServerResponse) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.previewMove({
      orderIds: Array.isArray(body.orderIds) ? body.orderIds.map(String) : [],
      targetRouteId: optionalText(body.targetRouteId),
      targetSeq: body.targetSeq == null ? null : int(body.targetSeq, "targetSeq"),
      toPool: body.toPool === true,
    }));
  }

  async move(req: AuthedRequest, res: ServerResponse) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.commitMove(req.actor, key(req), {
      orderIds: Array.isArray(body.orderIds) ? body.orderIds.map(String) : [],
      targetRouteId: optionalText(body.targetRouteId),
      targetSeq: body.targetSeq == null ? null : int(body.targetSeq, "targetSeq"),
      toPool: body.toPool === true,
      planId: text(body.planId, "planId"),
      planVersionNo: int(body.planVersionNo, "planVersionNo"),
    }));
  }

  async splitOrder(req: AuthedRequest, res: ServerResponse, params: Record<string, string>) {
    const body = await readJsonBody(req);
    sendJson(res, 200, await this.service.splitOrder(
      requireId(params.id),
      req.actor,
      number(body.carryQty, "carryQty"),
      text(body.reason, "reason"),
      int(body.versionNo, "versionNo"),
    ));
  }

  async policy(_req: AuthedRequest, res: ServerResponse, _params: Record<string, string>, url: URL) {
    sendJson(res, 200, await this.service.policy(url.searchParams.get("asOf"), url.searchParams.get("divisionId")));
  }

  async export(_req: AuthedRequest, res: ServerResponse, _params: Record<string, string>, url: URL) {
    const planId = url.searchParams.get("planId")?.trim();
    if (!planId) throw new MdmError("VALIDATION", "planId is required", 400, "planId");
    sendText(res, 200, await this.service.exportCsv(planId), "text/csv");
  }
}

function requireId(id: string | undefined) {
  if (!id?.trim()) throw new MdmError("VALIDATION", "id is required", 400, "id");
  return id;
}

function text(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) throw new MdmError("VALIDATION", `${field} is required`, 400, field);
  return value.trim();
}

function optionalText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function int(value: unknown, field: string) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n)) throw new MdmError("VALIDATION", `${field} must be an integer`, 400, field);
  return n;
}

function number(value: unknown, field: string) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) throw new MdmError("VALIDATION", `${field} must be a number`, 400, field);
  return n;
}

function key(req: AuthedRequest) {
  const raw = req.headers["idempotency-key"];
  return (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
}
