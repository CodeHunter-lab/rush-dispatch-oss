import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { checkFeatureEntitlement } from "@/lib/billing/entitlements";
import { logAuditEvent } from "@/lib/audit/logger";
import { z } from "zod";

export const dynamic = "force-dynamic";

const createTruckSchema = z.object({
  unitNumber: z.string().min(1, "Unit number is required"),
  name: z.string().optional(),
  truckType: z.string().default("Semi Sleeper"),
  equipmentType: z.string().default("DRY_VAN"),
  trailerType: z.string().default("53ft Standard Trailer"),
  payloadCapacityLbs: z.coerce.number().positive("Capacity must be positive").default(45000),
  currentLocationCity: z.string().min(1, "City is required"),
  currentLocationState: z.string().min(2, "State is required"),
  currentLocationZip: z.string().optional(),
  homeBaseCity: z.string().min(1, "Home base city is required"),
  homeBaseState: z.string().min(2, "Home base state is required"),
  status: z.string().default("AVAILABLE"),
  preferredRegions: z.string().default("Midwest,South"),
  maxDeadheadMiles: z.coerce.number().default(150),
  fuelMpg: z.coerce.number().default(6.5),
  fuelPricePerGallonDefault: z.coerce.number().default(4.10),
  driverCostPerMile: z.coerce.number().default(0.65),
  maintenanceCostPerMile: z.coerce.number().default(0.20),
  insuranceCostPerMile: z.coerce.number().default(0.18),
  notes: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const equipment = searchParams.get("equipment");
    const search = searchParams.get("search");

    const where: any = { organizationId: orgId };
    if (status && status !== "ALL") where.status = status;
    if (equipment && equipment !== "ALL") where.equipmentType = equipment;
    if (search) {
      where.OR = [
        { unitNumber: { contains: search } },
        { currentLocationCity: { contains: search } },
        { currentLocationState: { contains: search } },
      ];
    }

    const trucks = await prisma.truck.findMany({
      where,
      orderBy: { unitNumber: "asc" },
      include: { drivers: true },
    });

    return NextResponse.json(trucks);
  } catch (error: any) {
    console.error("Error fetching trucks:", error);
    if (error?.message?.startsWith("Unauthorized")) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error?.message?.startsWith("Forbidden")) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json({ error: "Failed to fetch fleet units" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();
    const validated = createTruckSchema.parse(body);

    // Phase 9.3: Entitlement limit check
    const entitlement = await checkFeatureEntitlement(orgId, "TRUCK");
    if (!entitlement.allowed) {
      return NextResponse.json(
        { error: entitlement.reason, code: "ENTITLEMENT_LIMIT_REACHED", limit: entitlement.limit },
        { status: 403 }
      );
    }

    // Check duplicate unit number in this org
    const existing = await prisma.truck.findUnique({
      where: {
        organizationId_unitNumber: {
          organizationId: orgId,
          unitNumber: validated.unitNumber,
        },
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: `Unit #${validated.unitNumber} is already registered in your fleet.` },
        { status: 400 }
      );
    }

    const truck = await prisma.truck.create({
      data: {
        organizationId: orgId,
        unitNumber: validated.unitNumber,
        name: validated.name || `Unit #${validated.unitNumber}`,
        truckType: validated.truckType,
        equipmentType: validated.equipmentType,
        trailerType: validated.trailerType,
        payloadCapacityLbs: validated.payloadCapacityLbs,
        currentLocationCity: validated.currentLocationCity,
        currentLocationState: validated.currentLocationState.toUpperCase(),
        currentLocationZip: validated.currentLocationZip,
        homeBaseCity: validated.homeBaseCity,
        homeBaseState: validated.homeBaseState.toUpperCase(),
        status: validated.status,
        preferredRegions: validated.preferredRegions,
        maxDeadheadMiles: validated.maxDeadheadMiles,
        fuelMpg: validated.fuelMpg,
        fuelPricePerGallonDefault: validated.fuelPricePerGallonDefault,
        driverCostPerMile: validated.driverCostPerMile,
        maintenanceCostPerMile: validated.maintenanceCostPerMile,
        insuranceCostPerMile: validated.insuranceCostPerMile,
        notes: validated.notes,
      },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "TRUCK",
      entityId: truck.id,
      action: "CREATE",
      details: { unitNumber: truck.unitNumber, equipmentType: truck.equipmentType },
    });

    return NextResponse.json(truck, { status: 201 });
  } catch (error: any) {
    console.error("Error creating truck:", error);
    if (error?.message?.startsWith("Unauthorized")) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error?.message?.startsWith("Forbidden")) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to register truck unit" }, { status: 500 });
  }
}
