import "dotenv/config";
import { createServer } from "node:http";

import { LoginController } from "@/app/api-services/controllers/login.controller";
import { ShippingPointController } from "@/app/api-services/controllers/shipping-point.controller";
import { GeoController } from "@/app/api-services/controllers/geo.controller";
import { TerminalController } from "@/app/api-services/controllers/terminal.controller";
import { FeeController } from "@/app/api-services/controllers/fee.controller";
import { PricingProcedureController } from "@/app/api-services/controllers/pricing-procedure.controller";
import { MaterialController } from "@/app/api-services/controllers/material.controller";
import { StorageTankController } from "@/app/api-services/controllers/storage-tank.controller";
import { VehicleController } from "@/app/api-services/controllers/vehicle.controller";
import { PtlThresholdController } from "@/app/api-services/controllers/ptl-threshold.controller";
import { CylinderController } from "@/app/api-services/controllers/cylinder.controller";
import { DriverController } from "@/app/api-services/controllers/driver.controller";
import { DgRestrictionController } from "@/app/api-services/controllers/dg-restriction.controller";
import { OrderController } from "@/app/api-services/controllers/order.controller";
import { QualificationController } from "@/app/api-services/controllers/qualification.controller";
import { RankingController } from "@/app/api-services/controllers/ranking.controller";
import { TelemetryDeviceController } from "@/app/api-services/controllers/telemetry-device.controller";
import { HaulierController } from "@/app/api-services/controllers/haulier.controller";
import { ZoneController } from "@/app/api-services/controllers/zone.controller";
import { DivisionController } from "@/app/api-services/controllers/division.controller";
import { CostCentreController } from "@/app/api-services/controllers/cost-centre.controller";
import { UomController } from "@/app/api-services/controllers/uom.controller";
import { VendorController } from "@/app/api-services/controllers/vendor.controller";
import { JwtMiddleware } from "@/app/api-services/jwt/jwt.middleware";
import { RbacMiddleware } from "@/app/api-services/jwt/rbac.middleware";
import { IamRepository } from "@/app/api-services/repositories/iam.repository";
import { ShippingPointRepository } from "@/app/api-services/repositories/shipping-point.repository";
import { GeoRepository } from "@/app/api-services/repositories/geo.repository";
import { TerminalRepository } from "@/app/api-services/repositories/terminal.repository";
import { FeeRepository } from "@/app/api-services/repositories/fee.repository";
import { PricingProcedureRepository } from "@/app/api-services/repositories/pricing-procedure.repository";
import { MaterialRepository } from "@/app/api-services/repositories/material.repository";
import { StorageTankRepository } from "@/app/api-services/repositories/storage-tank.repository";
import { VehicleRepository } from "@/app/api-services/repositories/vehicle.repository";
import { PtlThresholdRepository } from "@/app/api-services/repositories/ptl-threshold.repository";
import { CylinderRepository } from "@/app/api-services/repositories/cylinder.repository";
import { DriverRepository } from "@/app/api-services/repositories/driver.repository";
import { DgRestrictionRepository } from "@/app/api-services/repositories/dg-restriction.repository";
import { OrderRepository } from "@/app/api-services/repositories/order.repository";
import { QualificationRepository } from "@/app/api-services/repositories/qualification.repository";
import { RankingRepository } from "@/app/api-services/repositories/ranking.repository";
import { TelemetryDeviceRepository } from "@/app/api-services/repositories/telemetry-device.repository";
import { HaulierRepository } from "@/app/api-services/repositories/haulier.repository";
import { ZoneRepository } from "@/app/api-services/repositories/zone.repository";
import { DivisionRepository } from "@/app/api-services/repositories/division.repository";
import { CostCentreRepository } from "@/app/api-services/repositories/cost-centre.repository";
import { UomRepository } from "@/app/api-services/repositories/uom.repository";
import { VendorRepository } from "@/app/api-services/repositories/vendor.repository";
import { LoginRoutes } from "@/app/api-services/routes/login.routes";
import { ShippingPointRoutes } from "@/app/api-services/routes/shipping-point.routes";
import { GeoRoutes } from "@/app/api-services/routes/geo.routes";
import { TerminalRoutes } from "@/app/api-services/routes/terminal.routes";
import { FeeRoutes } from "@/app/api-services/routes/fee.routes";
import { PricingProcedureRoutes } from "@/app/api-services/routes/pricing-procedure.routes";
import { MaterialRoutes } from "@/app/api-services/routes/material.routes";
import { StorageTankRoutes } from "@/app/api-services/routes/storage-tank.routes";
import { VehicleRoutes } from "@/app/api-services/routes/vehicle.routes";
import { PtlThresholdRoutes } from "@/app/api-services/routes/ptl-threshold.routes";
import { CylinderRoutes } from "@/app/api-services/routes/cylinder.routes";
import { DriverRoutes } from "@/app/api-services/routes/driver.routes";
import { DgRestrictionRoutes } from "@/app/api-services/routes/dg-restriction.routes";
import { OrderRoutes } from "@/app/api-services/routes/order.routes";
import { QualificationRoutes } from "@/app/api-services/routes/qualification.routes";
import { RankingRoutes } from "@/app/api-services/routes/ranking.routes";
import { ReservationController } from "@/app/api-services/controllers/reservation.controller";
import { ReservationRepository } from "@/app/api-services/repositories/reservation.repository";
import { ReservationRoutes } from "@/app/api-services/routes/reservation.routes";
import { ReservationService } from "@/app/api-services/services/reservation.service";
import { PlanningController } from "@/app/api-services/controllers/planning.controller";
import { PlanningRepository } from "@/app/api-services/repositories/planning.repository";
import { PlanningRoutes } from "@/app/api-services/routes/planning.routes";
import { PlanningService } from "@/app/api-services/services/planning.service";
import { GovernanceController } from "@/app/api-services/controllers/governance.controller";
import { GovernanceRepository } from "@/app/api-services/repositories/governance.repository";
import { GovernanceRoutes } from "@/app/api-services/routes/governance.routes";
import { GovernanceService } from "@/app/api-services/services/governance.service";
import { TelemetryDeviceRoutes } from "@/app/api-services/routes/telemetry-device.routes";
import { HaulierRoutes } from "@/app/api-services/routes/haulier.routes";
import { ZoneRoutes } from "@/app/api-services/routes/zone.routes";
import { DivisionRoutes } from "@/app/api-services/routes/division.routes";
import { CostCentreRoutes } from "@/app/api-services/routes/cost-centre.routes";
import { UomRoutes } from "@/app/api-services/routes/uom.routes";
import { VendorRoutes } from "@/app/api-services/routes/vendor.routes";
import { LoginService } from "@/app/api-services/services/login-service";
import { ShippingPointService } from "@/app/api-services/services/shipping-point.service";
import { GeoService } from "@/app/api-services/services/geo.service";
import { TerminalService } from "@/app/api-services/services/terminal.service";
import { FeeService } from "@/app/api-services/services/fee.service";
import { PricingProcedureService } from "@/app/api-services/services/pricing-procedure.service";
import { MaterialService } from "@/app/api-services/services/material.service";
import { indexgenerater } from "@/app/api-services/services/indexgenerater";
import { StorageTankService } from "@/app/api-services/services/storage-tank.service";
import { VehicleService } from "@/app/api-services/services/vehicle.service";
import { PtlThresholdService } from "@/app/api-services/services/ptl-threshold.service";
import { CylinderService } from "@/app/api-services/services/cylinder.service";
import { DriverService } from "@/app/api-services/services/driver.service";
import { DgRestrictionService } from "@/app/api-services/services/dg-restriction.service";
import { OrderService } from "@/app/api-services/services/order.service";
import { QualificationService } from "@/app/api-services/services/qualification.service";
import { RankingService } from "@/app/api-services/services/ranking.service";
import { TelemetryDeviceService } from "@/app/api-services/services/telemetry-device.service";
import { HaulierService } from "@/app/api-services/services/haulier.service";
import { ZoneService } from "@/app/api-services/services/zone.service";
import { DivisionService } from "@/app/api-services/services/division.service";
import { CostCentreService } from "@/app/api-services/services/cost-centre.service";
import { UomService } from "@/app/api-services/services/uom.service";
import { VendorService } from "@/app/api-services/services/vendor.service";
import { createAppPool } from "./db/pool";
import { sendJson } from "./http/io";
import { HttpRouter } from "./http/router";

const port = Number(process.env.API_PORT ?? 3001);
const pool = createAppPool();

const jwtMiddleware = new JwtMiddleware();
const rbacMiddleware = new RbacMiddleware();
const router = new HttpRouter(jwtMiddleware, rbacMiddleware);

const loginController = new LoginController(new LoginService(new IamRepository()));
const shippingPointController = new ShippingPointController(
  new ShippingPointService(new ShippingPointRepository(pool), new indexgenerater(pool)),
);
const vendorController = new VendorController(new VendorService(new VendorRepository(pool), new indexgenerater(pool)));
const uomRepository = new UomRepository(pool);
const uomController = new UomController(new UomService(uomRepository, new indexgenerater(pool)));
const materialController = new MaterialController(
  new MaterialService(new MaterialRepository(pool), uomRepository, new indexgenerater(pool)),
);
const storageTankController = new StorageTankController(
  new StorageTankService(new StorageTankRepository(pool), new indexgenerater(pool)),
);
const ptlThresholdRepository = new PtlThresholdRepository(pool);
const ptlThresholdController = new PtlThresholdController(
  new PtlThresholdService(ptlThresholdRepository, new indexgenerater(pool)),
);
const vehicleController = new VehicleController(
  new VehicleService(new VehicleRepository(pool), ptlThresholdRepository, new indexgenerater(pool)),
);
const cylinderController = new CylinderController(
  new CylinderService(new CylinderRepository(pool), new indexgenerater(pool)),
);
const driverController = new DriverController(
  new DriverService(new DriverRepository(pool), new indexgenerater(pool)),
);
const dgRestrictionController = new DgRestrictionController(
  new DgRestrictionService(new DgRestrictionRepository(pool), new indexgenerater(pool)),
);
const orderController = new OrderController(
  new OrderService(new OrderRepository(pool), new indexgenerater(pool)),
);
const qualificationRepository = new QualificationRepository(pool);
const qualificationController = new QualificationController(
  new QualificationService(qualificationRepository, new indexgenerater(pool)),
);
const rankingController = new RankingController(
  new RankingService(new RankingRepository(pool), qualificationRepository, new indexgenerater(pool)),
);
const reservationController = new ReservationController(new ReservationService(new ReservationRepository(pool)));
const planningController = new PlanningController(
  new PlanningService(new PlanningRepository(pool), new ReservationService(new ReservationRepository(pool))),
);
const governanceController = new GovernanceController(new GovernanceService(new GovernanceRepository(pool)));
const telemetryDeviceController = new TelemetryDeviceController(
  new TelemetryDeviceService(new TelemetryDeviceRepository(pool), new indexgenerater(pool)),
);
const haulierController = new HaulierController(
  new HaulierService(new HaulierRepository(pool), new indexgenerater(pool)),
);
const zoneController = new ZoneController(new ZoneService(new ZoneRepository(pool), new indexgenerater(pool)));
const divisionController = new DivisionController(
  new DivisionService(new DivisionRepository(pool), new indexgenerater(pool)),
);
const costCentreController = new CostCentreController(
  new CostCentreService(new CostCentreRepository(pool), new indexgenerater(pool)),
);
const feeController = new FeeController(new FeeService(new FeeRepository(pool), new indexgenerater(pool)));
const pricingProcedureController = new PricingProcedureController(
  new PricingProcedureService(new PricingProcedureRepository(pool), new indexgenerater(pool)),
);
const geoRepository = new GeoRepository(pool);
const geoController = new GeoController(new GeoService(geoRepository));
const terminalController = new TerminalController(
  new TerminalService(new TerminalRepository(pool), geoRepository, new indexgenerater(pool)),
);

const routes = [
  ...new LoginRoutes(loginController).register(),
  ...new ShippingPointRoutes(shippingPointController).register(),
  ...new VendorRoutes(vendorController).register(),
  ...new UomRoutes(uomController).register(),
  ...new MaterialRoutes(materialController).register(),
  ...new StorageTankRoutes(storageTankController).register(),
  ...new VehicleRoutes(vehicleController).register(),
  ...new PtlThresholdRoutes(ptlThresholdController).register(),
  ...new CylinderRoutes(cylinderController).register(),
  ...new DriverRoutes(driverController).register(),
  ...new DgRestrictionRoutes(dgRestrictionController).register(),
  ...new OrderRoutes(orderController).register(),
  ...new QualificationRoutes(qualificationController).register(),
  ...new RankingRoutes(rankingController).register(),
  ...new ReservationRoutes(reservationController).register(),
  ...new PlanningRoutes(planningController).register(),
  ...new GovernanceRoutes(governanceController).register(),
  ...new TelemetryDeviceRoutes(telemetryDeviceController).register(),
  ...new HaulierRoutes(haulierController).register(),
  ...new ZoneRoutes(zoneController).register(),
  ...new DivisionRoutes(divisionController).register(),
  ...new CostCentreRoutes(costCentreController).register(),
  ...new FeeRoutes(feeController).register(),
  ...new PricingProcedureRoutes(pricingProcedureController).register(),
  ...new GeoRoutes(geoController).register(),
  ...new TerminalRoutes(terminalController).register(),
];

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true, name: "tms-api" });
    process.stdout.write(`GET /health 200\n`);
    return;
  }
  await router.dispatch(routes, req, res);
});

server.listen(port, () => {
  process.stdout.write(`TMS API listening on http://localhost:${port}\n`);
});
