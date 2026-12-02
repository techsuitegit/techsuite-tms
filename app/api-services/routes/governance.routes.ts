import type { GovernanceController } from "../controllers/governance.controller";
import type { AuthedRequest } from "../jwt/jwt.middleware";
import { exact, type Route } from "../../../server/http/router";

export class GovernanceRoutes {
  constructor(private readonly controller: GovernanceController) {}

  register(): Route[] {
    const read = "mdm.master.read" as const;
    const write = "mdm.master.write" as const;
    const approve = "mdm.master.approve" as const;
    const gov = "/api/v1/gov";
    return [
      { method: "GET", match: exact(`${gov}/blocks/statutory`), auth: true, permission: read, handle: (req, res) => this.controller.statutory(req as AuthedRequest, res) },
      { method: "GET", match: exact(`${gov}/blocks`), auth: true, permission: read, handle: (req, res, params, url) => this.controller.blocks(req as AuthedRequest, res, params, url) },
      { method: "GET", match: oneCode(`${gov}/blocks`), auth: true, permission: read, handle: (req, res, params) => this.controller.block(req as AuthedRequest, res, params) },
      { method: "PATCH", match: oneCode(`${gov}/blocks`), auth: true, permission: approve, handle: (req, res, params) => this.controller.amend(req as AuthedRequest, res, params) },
      { method: "GET", match: exact(`${gov}/overrides`), auth: true, permission: read, handle: (req, res, params, url) => this.controller.overrides(req as AuthedRequest, res, params, url) },
      { method: "POST", match: exact(`${gov}/overrides`), auth: true, permission: write, handle: (req, res) => this.controller.raise(req as AuthedRequest, res) },
      { method: "POST", match: action(`${gov}/overrides`, "countersign"), auth: true, permission: approve, handle: (req, res, params) => this.controller.countersign(req as AuthedRequest, res, params) },
      { method: "POST", match: action(`${gov}/overrides`, "revoke"), auth: true, permission: write, handle: (req, res, params) => this.controller.revoke(req as AuthedRequest, res, params) },
      { method: "POST", match: action(`${gov}/overrides`, "review"), auth: true, permission: approve, handle: (req, res, params) => this.controller.review(req as AuthedRequest, res, params) },
      { method: "POST", match: action(`${gov}/overrides`, "effect"), auth: true, permission: write, handle: (req, res, params) => this.controller.effect(req as AuthedRequest, res, params) },
      { method: "GET", match: oneCode(`${gov}/overrides`), auth: true, permission: read, handle: (req, res, params) => this.controller.override(req as AuthedRequest, res, rename(params, "code", "ref")) },
      { method: "GET", match: exact(`${gov}/reason-codes`), auth: true, permission: read, handle: (req, res, params, url) => this.controller.reasonCodes(req as AuthedRequest, res, params, url) },
      { method: "GET", match: exact(`${gov}/compliance/obligations`), auth: true, permission: read, handle: (req, res) => this.controller.obligations(req as AuthedRequest, res) },
      { method: "GET", match: exact(`${gov}/compliance/sweeps`), auth: true, permission: read, handle: (req, res) => this.controller.sweeps(req as AuthedRequest, res) },
      { method: "POST", match: exact(`${gov}/compliance/sweep`), auth: true, permission: write, handle: (req, res) => this.controller.sweep(req as AuthedRequest, res) },
      { method: "GET", match: exact(`${gov}/compliance`), auth: true, permission: read, handle: (req, res, params, url) => this.controller.compliance(req as AuthedRequest, res, params, url) },
      { method: "GET", match: exact(`${gov}/authority`), auth: true, permission: read, handle: (req, res) => this.controller.authority(req as AuthedRequest, res) },
      { method: "GET", match: explain(), auth: true, permission: read, handle: (req, res, params, url) => this.controller.explain(req as AuthedRequest, res, params, url) },
    ];
  }
}

function oneCode(prefix: string) {
  return (incoming: string) => {
    const head = `${prefix}/`;
    if (!incoming.startsWith(head)) return null;
    const code = incoming.slice(head.length);
    if (!code || code.includes("/")) return null;
    return { code };
  };
}

function action(prefix: string, name: string) {
  return (incoming: string) => {
    const head = `${prefix}/`;
    const suffix = `/${name}`;
    if (!incoming.startsWith(head) || !incoming.endsWith(suffix)) return null;
    const ref = incoming.slice(head.length, incoming.length - suffix.length);
    if (!ref || ref.includes("/")) return null;
    return { ref };
  };
}

function explain() {
  return (incoming: string) => {
    const prefix = "/api/v1/gov/audit/explain/";
    if (!incoming.startsWith(prefix)) return null;
    const ref = decodeURIComponent(incoming.slice(prefix.length));
    if (!ref || ref.includes("/")) return null;
    return { ref };
  };
}

function rename(params: Record<string, string>, from: string, to: string) {
  return { ...params, [to]: params[from] ?? "" };
}
