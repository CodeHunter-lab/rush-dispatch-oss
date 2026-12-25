import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";

const DEMO_TAG = "[DEMO_SAMPLE]";

export async function POST() {
  try {
    const orgId = await getAuthorizedOrgId();

    // 1. Seed demo trucks
    const truck1 = await prisma.truck.upsert({
      where: { organizationId_unitNumber: { organizationId: orgId, unitNumber: "101" } },
      update: {},
      create: {
        organizationId: orgId,
        unitNumber: "101",
        name: "Freightliner Cascadia #101",
        truckType: "Sleeper Cab Semi",
        equipmentType: "DRY_VAN",
        trailerType: "53ft Dry Van Standard",
        payloadCapacityLbs: 45000,
        currentLocationCity: "Chicago",
        currentLocationState: "IL",
        homeBaseCity: "Chicago",
        homeBaseState: "IL",
        status: "AVAILABLE",
        preferredRegions: "Midwest,South",
        maxDeadheadMiles: 150,
        fuelMpg: 6.8,
        fuelPricePerGallonDefault: 3.95,
        driverCostPerMile: 0.65,
        maintenanceCostPerMile: 0.18,
        insuranceCostPerMile: 0.15,
        notes: `${DEMO_TAG} Recent 90-day DOT inspection passed. Clean trailer floor.`,
      },
    });

    const truck2 = await prisma.truck.upsert({
      where: { organizationId_unitNumber: { organizationId: orgId, unitNumber: "204" } },
      update: {},
      create: {
        organizationId: orgId,
        unitNumber: "204",
        name: "Volvo VNL 860 #204",
        truckType: "Sleeper Cab Semi",
        equipmentType: "REEFER",
        trailerType: "53ft Reefer ThermoKing",
        payloadCapacityLbs: 43500,
        currentLocationCity: "Dallas",
        currentLocationState: "TX",
        homeBaseCity: "Dallas",
        homeBaseState: "TX",
        status: "AVAILABLE",
        preferredRegions: "South,Southeast",
        maxDeadheadMiles: 120,
        fuelMpg: 6.2,
        fuelPricePerGallonDefault: 4.10,
        driverCostPerMile: 0.70,
        maintenanceCostPerMile: 0.22,
        insuranceCostPerMile: 0.16,
        notes: `${DEMO_TAG} Reefer unit pre-tripped and fueled. Continuous temp sensor active.`,
      },
    });

    // 2. Seed demo loads
    const load1 = await prisma.load.upsert({
      where: { organizationId_refNumber: { organizationId: orgId, refNumber: "CHR-884920" } },
      update: {},
      create: {
        organizationId: orgId,
        refNumber: "CHR-884920",
        brokerName: "Jason Miller",
        brokerageCompany: "C.H. Robinson",
        brokerPhone: "(800) 323-7700",
        brokerEmail: "loads@chrobinson.com",
        rawListingText: "ORIGIN: Chicago, IL -> DEST: Dallas, TX. Pick: 10/10 08:00. Del: 10/11 16:00. 53V 42,000 lbs. Paying $2,450. Contact Jason.",
        originCity: "Chicago",
        originState: "IL",
        destinationCity: "Dallas",
        destinationState: "TX",
        pickupDate: new Date().toISOString().split("T")[0],
        pickupTimeWindow: "08:00 - 11:00 CDT",
        deliveryDate: new Date(Date.now() + 86400000).toISOString().split("T")[0],
        deliveryTimeWindow: "14:00 - 17:00 CDT",
        equipmentRequired: "DRY_VAN",
        commodity: "Consumer Goods / Palletized",
        weightLbs: 42000,
        loadedMiles: 925,
        loadedMilesProvenance: "USER_PROVIDED",
        offeredRate: 2450,
        rateProvenance: "USER_PROVIDED",
        stopsCount: 2,
        status: "UNDER_REVIEW",
        specialInstructions: "Clean trailer required. Strict appointment delivery.",
      },
    });

    const load2 = await prisma.load.upsert({
      where: { organizationId_refNumber: { organizationId: orgId, refNumber: "TQL-449102" } },
      update: {},
      create: {
        organizationId: orgId,
        refNumber: "TQL-449102",
        brokerName: "Sarah Jenkins",
        brokerageCompany: "Total Quality Logistics (TQL)",
        brokerPhone: "(800) 580-3101",
        brokerEmail: "dispatch@tql.com",
        rawListingText: "Fresh Produce load from Dallas, TX to Atlanta, GA. Reefer set at 34F. 39,500 lbs. $2,800 all-in. Direct delivery.",
        originCity: "Dallas",
        originState: "TX",
        destinationCity: "Atlanta",
        destinationState: "GA",
        pickupDate: new Date().toISOString().split("T")[0],
        deliveryDate: new Date(Date.now() + 86400000).toISOString().split("T")[0],
        equipmentRequired: "REEFER",
        commodity: "Refrigerated Produce (34F)",
        weightLbs: 39500,
        loadedMiles: 780,
        loadedMilesProvenance: "USER_PROVIDED",
        offeredRate: 2800,
        rateProvenance: "USER_PROVIDED",
        stopsCount: 2,
        status: "UNDER_REVIEW",
        specialInstructions: "Pre-cool trailer to 34F prior to shipper arrival.",
      },
    });

    // 3. Seed demo contacts
    await prisma.contact.upsert({
      where: { id: "contact-demo-chr" },
      update: {},
      create: {
        id: "contact-demo-chr",
        organizationId: orgId,
        name: "Jason Miller",
        company: "C.H. Robinson",
        role: "Senior Freight Broker",
        email: "jmiller@chrobinson.com",
        phone: "(800) 323-7700",
        rating: 5,
        notes: `${DEMO_TAG} Reliable Midwest to Texas lane coordinator. Fast payment turnaround.`,
      },
    });

    // 4. Seed demo task
    await prisma.task.create({
      data: {
        organizationId: orgId,
        title: "Call Shipper for Gate Code (CHR-884920)",
        description: `${DEMO_TAG} Confirm dock assignment and check if lumpers are required.`,
        priority: "HIGH",
        status: "PENDING",
        dueAt: new Date(Date.now() + 7200000),
        relatedLoadId: load1.id,
        relatedTruckId: truck1.id,
      },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "SYSTEM",
      entityId: "SEED",
      action: "CREATE",
      details: { note: "Seeded safe demo records" },
    });

    return NextResponse.json({ success: true, message: "Sample dispatch sandbox data populated." });
  } catch (error) {
    console.error("Error seeding demo data:", error);
    return NextResponse.json({ error: "Failed to seed demo data" }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const orgId = await getAuthorizedOrgId();

    // Safely delete ONLY demo records tagged with [DEMO_SAMPLE]
    await prisma.$transaction([
      prisma.task.deleteMany({
        where: { organizationId: orgId, description: { contains: DEMO_TAG } },
      }),
      prisma.contact.deleteMany({
        where: { organizationId: orgId, notes: { contains: DEMO_TAG } },
      }),
      prisma.load.deleteMany({
        where: {
          organizationId: orgId,
          refNumber: { in: ["CHR-884920", "TQL-449102"] },
        },
      }),
      prisma.truck.deleteMany({
        where: { organizationId: orgId, notes: { contains: DEMO_TAG } },
      }),
    ]);

    return NextResponse.json({ success: true, message: "Sample sandbox records removed." });
  } catch (error) {
    console.error("Error clearing demo data:", error);
    return NextResponse.json({ error: "Failed to clear demo records" }, { status: 500 });
  }
}
