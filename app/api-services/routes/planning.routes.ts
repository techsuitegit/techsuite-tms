import type { PlanningController } from "../controllers/planning.controller";
import type { AuthedRequest } from "../jwt/jwt.middleware";
import { exact, one, type Route } from "../../../server/http/router";

export class PlanningRoutes {
  constructor(private readonly controller: PlanningController) {}

  register(): Route[] {
    const read = "mdm.master.read" as const;
    const write = "mdm.master.write" as const;
    const plans = "/api/v1/ops/plans";
    const routes = "/api/v1/ops/routes";
    return [
      { method: "GET", match: exact("/api/v1/ops/planning/policy"), auth: true, permission: read, handle: (req, res, params, url) => this.controller.policy(req as AuthedRequest, res, params, url) },
      { method: "GET", match: exact("/api/v1/ops/planning/export"), auth: true, permission: read, handle: (req, res, params, url) => this.controller.export(req as AuthedRequest, res, params, url) },
      { method: "GET", match: exact(plans), auth: true, permission: read, handle: (req, res, params, url) => this.controller.list(req as AuthedRequest, res, params, url) },
      { method: "POST", match: exact(plans), auth: true, permission: write, handle: (req, res) => this.controller.open(req as AuthedRequest, res) },
      { method: "POST", match: exact("/api/v1/ops/moves/preview"), auth: true, permission: read, handle: (req, res) => this.controller.preview(req as AuthedRequest, res) },
      { method: "POST", match: exact("/api/v1/ops/moves"), auth: true, permission: write, handle: (req, res) => this.controller.move(req as AuthedRequest, res) },
      { method: "POST", match: exact("/api/v1/ops/routes"), auth: true, permission: write, handle: (req, res) => this.controller.createRoute(req as AuthedRequest, res) },
      { method: "GET", match: tail(plans, "compare"), auth: true, permission: read, handle: (req, res, params) => this.controller.compare(req as AuthedRequest, res, params) },
      { method: "GET", match: tail(plans, "edits"), auth: true, permission: read, handle: (req, res, params) => this.controller.edits(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(plans, "fork"), auth: true, permission: write, handle: (req, res, params) => this.controller.fork(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(plans, "promote"), auth: true, permission: write, handle: (req, res, params) => this.controller.promote(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(plans, "discard"), auth: true, permission: write, handle: (req, res, params) => this.controller.discard(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(plans, "undo"), auth: true, permission: write, handle: (req, res, params) => this.controller.undo(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(plans, "redo"), auth: true, permission: write, handle: (req, res, params) => this.controller.redo(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(plans, "auto-plan"), auth: true, permission: write, handle: (req, res, params) => this.controller.autoPlan(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(plans, "cluster"), auth: true, permission: write, handle: (req, res, params) => this.controller.cluster(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(plans, "clusters-to-routes"), auth: true, permission: write, handle: (req, res, params) => this.controller.clustersToRoutes(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(plans, "optimise"), auth: true, permission: write, handle: (req, res, params) => this.controller.optimise(req as AuthedRequest, res, params) },
      { method: "GET", match: one(`${plans}/:id`), auth: true, permission: read, handle: (req, res, params) => this.controller.get(req as AuthedRequest, res, params) },
      { method: "GET", match: tail(routes, "vehicle-options"), auth: true, permission: read, handle: (req, res, params) => this.controller.vehicleOptions(req as AuthedRequest, res, params) },
      { method: "GET", match: tail(routes, "driver-options"), auth: true, permission: read, handle: (req, res, params) => this.controller.driverOptions(req as AuthedRequest, res, params) },
      { method: "GET", match: tail(routes, "timeline"), auth: true, permission: read, handle: (req, res, params) => this.controller.timeline(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(routes, "vehicle"), auth: true, permission: write, handle: (req, res, params) => this.controller.setVehicle(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(routes, "driver"), auth: true, permission: write, handle: (req, res, params) => this.controller.setDriver(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(routes, "sequence"), auth: true, permission: write, handle: (req, res, params) => this.controller.sequence(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(routes, "split"), auth: true, permission: write, handle: (req, res, params) => this.controller.splitRoute(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(routes, "confirm"), auth: true, permission: write, handle: (req, res, params) => this.controller.confirm(req as AuthedRequest, res, params) },
      { method: "POST", match: tail(routes, "cancel"), auth: true, permission: write, handle: (req, res, params) => this.controller.cancel(req as AuthedRequest, res, params) },
      { method: "PATCH", match: one(`${routes}/:id`), auth: true, permission: write, handle: (req, res, params) => this.controller.patchRoute(req as AuthedRequest, res, params) },
      { method: "DELETE", match: one(`${routes}/:id`), auth: true, permission: write, handle: (req, res, params) => this.controller.deleteRoute(req as AuthedRequest, res, params) },
      { method: "GET", match: one(`${routes}/:id`), auth: true, permission: read, handle: (req, res, params) => this.controller.getRoute(req as AuthedRequest, res, params) },
      { method: "POST", match: tail("/api/v1/ops/orders", "split"), auth: true, permission: write, handle: (req, res, params) => this.controller.splitOrder(req as AuthedRequest, res, params) },
    ];
  }
}

function tail(prefix: string, action: string) {
  return (incoming: string) => {
    const head = `${prefix}/`;
    const suffix = `/${action}`;
    if (!incoming.startsWith(head) || !incoming.endsWith(suffix)) return null;
    const id = incoming.slice(head.length, incoming.length - suffix.length);
    if (!id || id.includes("/")) return null;
    return { id };
  };
}
