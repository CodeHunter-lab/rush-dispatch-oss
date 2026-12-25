import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { checkFeatureEntitlement } from "@/lib/billing/entitlements";
import { logAuditEvent } from "@/lib/audit/logger";
import { z } from "zod";

export const dynamic = "force-dynamic";

const createLoadSchema = z.object({
  refNumber: z.string().min(1, "Reference number is required"),
  brokerName: z.string().default("Broker Representative"),
  brokerageCompany: z.string().min(1, "Brokerage company is required"),
  brokerPhone: z.string().optional(),
  brokerEmail: z.string().optional(),
  rawListingText: z.string().default("Direct entry"),
  originCity: z.string().min(1, "Origin city is required"),
  originState: z.string().min(2, "Origin state is required"),
  originZip: z.string().optional(),
  destinationCity: z.string().min(1, "Destination city is required"),
  destinationState: z.string().min(2, "Destination state is required"),
  destinationZip: z.string().optional(),
  pickupDate: z.string().min(1, "Pickup date is required"),
  pickupTimeWindow: z.string().optional(),
  deliveryDate: z.string().min(1, "Delivery date is required"),
  deliveryTimeWindow: z.string().optional(),
  equipmentRequired: z.string().default("DRY_VAN"),
  commodity: z.string().default("General Freight"),
  weightLbs: z.coerce.number().positive("Weight must be positive").default(40000),
  loadedMiles: z.coerce.number().default(0),
  loadedMilesProvenance: z.string().default("USER_PROVIDED"),
  offeredRate: z.coerce.number().default(0),
  finalRate: z.coerce.number().optional().nullable(),
  rateProvenance: z.string().default("USER_PROVIDED"),
  stopsCount: z.coerce.number().default(2),
  status: z.string().default("UNDER_REVIEW"),
  specialInstructions: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const search = searchParams.get("search");

    const where: any = { organizationId: orgId };
    if (status && status !== "ALL") where.status = status;
    if (search) {
      where.OR = [
        { refNumber: { contains: search } },
        { brokerageCompany: { contains: search } },
        { originCity: { contains: search } },
        { destinationCity: { contains: search } },
        { commodity: { contains: search } },
      ];
    }

    const loads = await prisma.load.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        assignedTruck: true,
        assignedDriver: true,
        statusHistory: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });

    return NextResponse.json(loads);
  } catch (error) {
    console.error("Error fetching loads:", error);
    return NextResponse.json({ error: "Failed to fetch loads" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();
    const validated = createLoadSchema.parse(body);

    // Phase 9.3: Entitlement limit check
    const entitlement = await checkFeatureEntitlement(orgId, "LOAD");
    if (!entitlement.allowed) {
      return NextResponse.json(
        { error: entitlement.reason, code: "ENTITLEMENT_LIMIT_REACHED", limit: entitlement.limit },
        { status: 403 }
      );
    }

    const existing = await prisma.load.findUnique({
      where: {
        organizationId_refNumber: {
          organizationId: orgId,
          refNumber: validated.refNumber,
        },
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: `Load with reference #${validated.refNumber} already exists in your workspace.` },
        { status: 400 }
      );
    }

    const load = await prisma.load.create({
      data: {
        organizationId: orgId,
        refNumber: validated.refNumber,
        brokerName: validated.brokerName,
        brokerageCompany: validated.brokerageCompany,
        brokerPhone: validated.brokerPhone,
        brokerEmail: validated.brokerEmail,
        rawListingText: validated.rawListingText,
        originCity: validated.originCity,
        originState: validated.originState.toUpperCase(),
        originZip: validated.originZip,
        destinationCity: validated.destinationCity,
        destinationState: validated.destinationState.toUpperCase(),
        destinationZip: validated.destinationZip,
        pickupDate: validated.pickupDate,
        pickupTimeWindow: validated.pickupTimeWindow,
        deliveryDate: validated.deliveryDate,
        deliveryTimeWindow: validated.deliveryTimeWindow,
        equipmentRequired: validated.equipmentRequired,
        commodity: validated.commodity,
        weightLbs: validated.weightLbs,
        loadedMiles: validated.loadedMiles,
        loadedMilesProvenance: validated.loadedMilesProvenance,
        offeredRate: validated.offeredRate,
        finalRate: validated.finalRate || null,
        rateProvenance: validated.rateProvenance,
        stopsCount: validated.stopsCount,
        status: validated.status,
        specialInstructions: validated.specialInstructions,
        statusHistory: {
          create: {
            newStatus: validated.status,
            changedBy: "Dispatcher",
            reason: "Initial load entry & intake",
          },
        },
      },
      include: { assignedTruck: true, assignedDriver: true },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "LOAD",
      entityId: load.id,
      action: "CREATE",
      details: { refNumber: load.refNumber, rate: load.offeredRate },
    });

    return NextResponse.json(load, { status: 201 });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to create load record" }, { status: 500 });
  }
}
