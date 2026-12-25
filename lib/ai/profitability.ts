import { prisma } from "../prisma";
import { evaluateTruckLoadMatch } from "../matching/evaluator";
import { sanitizeStoredText } from "./db-tools";

export interface LoadProfitabilityParams {
  rate: number;
  loadedMiles: number;
  deadheadMiles?: number;
  fuelMpg?: number;
  dieselPrice?: number;
  driverPayPerMile?: number;
  maintenancePerMile?: number;
  insurancePerMile?: number;
  tollsMisc?: number;
}

export interface LoadProfitabilityResult {
  revenue: number;
  loadedMiles: number;
  deadheadMiles: number;
  totalMiles: number;
  ratePerLoadedMile: number;
  ratePerTotalMile: number;
  estimatedFuelCost: number;
  driverCost: number;
  maintenanceCost: number;
  insuranceCost: number;
  tollsMisc: number;
  totalEstimatedCost: number;
  estimatedGrossMargin: number;
  marginPercentage: number;
  isProfitable: boolean;
  warnings: string[];
  assumptions: string[];
}

export interface TruckRecommendation {
  truckId: string;
  unitNumber: string;
  equipmentType: string;
  status: string;
  location: string;
  payloadCapacityLbs: number;
  compatibilityStatus: "COMPATIBLE" | "POTENTIAL_MATCH" | "BLOCKED" | "NEEDS_VERIFICATION";
  reasons: string[];
  blockers: string[];
  estimatedMargin?: number;
  marginPercentage?: number;
  rank: number;
}

export interface LoadTruckMatchAnalysis {
  load: {
    id: string;
    refNumber: string;
    brokerageCompany: string;
    origin: string;
    destination: string;
    equipmentRequired: string;
    weightLbs: number;
    loadedMiles: number;
    rate: number;
    status: string;
  };
  profitability: LoadProfitabilityResult;
  rankedTrucks: TruckRecommendation[];
  compatibleTrucksCount: number;
  blockedTrucksCount: number;
  topRecommendation?: TruckRecommendation;
}

/**
 * Pure deterministic mathematical trip profitability calculation.
 * Prevents division-by-zero, accurately models fuel, driver, maintenance, and insurance costs.
 */
export function calculateLoadProfitability(
  params: LoadProfitabilityParams
): LoadProfitabilityResult {
  const rate = Math.max(0, params.rate || 0);
  const loadedMiles = Math.max(0, params.loadedMiles || 0);
  const deadheadMiles = Math.max(0, params.deadheadMiles || 0);
  const totalMiles = loadedMiles + deadheadMiles;

  const warnings: string[] = [];
  const assumptions: string[] = [];

  // Zero / missing data handling
  if (loadedMiles === 0) {
    warnings.push("Loaded miles are 0 or unspecified; rate per mile and mileage-based costs cannot be calculated.");
  }
  if (rate === 0) {
    warnings.push("Freight rate is $0; load currently provides zero revenue.");
  }
  if (deadheadMiles === 0) {
    assumptions.push("Zero deadhead miles assumed (origin staging distance unknown or empty at shipper).");
  } else {
    assumptions.push(`Includes ${deadheadMiles} deadhead miles to shipper.`);
  }

  // Cost variables with operational defaults
  const fuelMpg = params.fuelMpg && params.fuelMpg > 0 ? params.fuelMpg : 6.5;
  const dieselPrice = params.dieselPrice && params.dieselPrice > 0 ? params.dieselPrice : 4.10;
  const driverPayPerMile = params.driverPayPerMile !== undefined ? params.driverPayPerMile : 0.65;
  const maintenancePerMile = params.maintenancePerMile !== undefined ? params.maintenancePerMile : 0.20;
  const insurancePerMile = params.insurancePerMile !== undefined ? params.insurancePerMile : 0.18;
  const tollsMisc = Math.max(0, params.tollsMisc || 0);

  if (!params.fuelMpg) assumptions.push(`Baseline tractor fuel efficiency assumed: ${fuelMpg} MPG.`);
  if (!params.dieselPrice) assumptions.push(`Baseline diesel fuel price assumed: $${dieselPrice.toFixed(2)}/gal.`);
  if (params.driverPayPerMile === undefined) assumptions.push(`Baseline driver compensation assumed: $${driverPayPerMile.toFixed(2)}/mi.`);

  // Rates per mile
  const ratePerLoadedMile = loadedMiles > 0 ? Math.round((rate / loadedMiles) * 100) / 100 : 0;
  const ratePerTotalMile = totalMiles > 0 ? Math.round((rate / totalMiles) * 100) / 100 : 0;

  // Cost breakdown
  const fuelGallons = fuelMpg > 0 ? totalMiles / fuelMpg : 0;
  const estimatedFuelCost = Math.round(fuelGallons * dieselPrice * 100) / 100;
  const driverCost = Math.round(totalMiles * driverPayPerMile * 100) / 100;
  const maintenanceCost = Math.round(totalMiles * maintenancePerMile * 100) / 100;
  const insuranceCost = Math.round(totalMiles * insurancePerMile * 100) / 100;

  const totalEstimatedCost =
    Math.round(
      (estimatedFuelCost + driverCost + maintenanceCost + insuranceCost + tollsMisc) * 100
    ) / 100;

  const estimatedGrossMargin = Math.round((rate - totalEstimatedCost) * 100) / 100;
  const marginPercentage =
    rate > 0 ? Math.round((estimatedGrossMargin / rate) * 1000) / 10 : 0;

  const isProfitable = estimatedGrossMargin > 0;

  if (!isProfitable && rate > 0) {
    warnings.push(
      `Loss-making freight: Operating costs ($${totalEstimatedCost.toFixed(2)}) exceed gross revenue ($${rate.toFixed(2)}) by $${Math.abs(estimatedGrossMargin).toFixed(2)}.`
    );
  } else if (marginPercentage < 15 && rate > 0) {
    warnings.push(
      `Thin margin warning: Projected gross margin (${marginPercentage.toFixed(1)}%) is below recommended 15% carrier operating threshold.`
    );
  }

  return {
    revenue: rate,
    loadedMiles,
    deadheadMiles,
    totalMiles,
    ratePerLoadedMile,
    ratePerTotalMile,
    estimatedFuelCost,
    driverCost,
    maintenanceCost,
    insuranceCost,
    tollsMisc,
    totalEstimatedCost,
    estimatedGrossMargin,
    marginPercentage,
    isProfitable,
    warnings,
    assumptions,
  };
}

/**
 * Retrieves an authorized load and computes its profitability analysis.
 * Strictly read-only, organization-scoped.
 */
export async function getAuthorizedLoadProfitability(
  orgId: string,
  refNumberOrId: string,
  deadheadMiles?: number
): Promise<{
  load: any;
  profitability: LoadProfitabilityResult;
} | null> {
  const sanitizedQuery = sanitizeStoredText(refNumberOrId).trim();

  const load = await prisma.load.findFirst({
    where: {
      organizationId: orgId,
      OR: [
        { id: sanitizedQuery },
        { refNumber: sanitizedQuery },
        { refNumber: { contains: sanitizedQuery } },
      ],
    },
    include: {
      assignedTruck: true,
      assignedDriver: true,
    },
  });

  if (!load) return null;

  const rate = load.finalRate || load.offeredRate;
  const truck = load.assignedTruck;

  const profitability = calculateLoadProfitability({
    rate,
    loadedMiles: load.loadedMiles,
    deadheadMiles: deadheadMiles !== undefined ? deadheadMiles : 0,
    fuelMpg: truck?.fuelMpg,
    dieselPrice: truck?.fuelPricePerGallonDefault,
    driverPayPerMile: truck?.driverCostPerMile,
    maintenancePerMile: truck?.maintenanceCostPerMile,
    insurancePerMile: truck?.insuranceCostPerMile,
  });

  return {
    load: {
      id: load.id,
      refNumber: load.refNumber,
      brokerageCompany: sanitizeStoredText(load.brokerageCompany),
      originCity: load.originCity,
      originState: load.originState,
      destinationCity: load.destinationCity,
      destinationState: load.destinationState,
      equipmentRequired: load.equipmentRequired,
      weightLbs: load.weightLbs,
      loadedMiles: load.loadedMiles,
      rate,
      status: load.status,
      assignedTruckUnit: truck?.unitNumber,
    },
    profitability,
  };
}

/**
 * Intelligent truck matching and ranking for an authorized load.
 * Integrates deterministic matching rules with unit-specific economic margins.
 * Strictly read-only, organization-scoped.
 */
export async function evaluateAndRankTrucksForLoad(
  orgId: string,
  refNumberOrId: string
): Promise<LoadTruckMatchAnalysis | null> {
  const loadData = await getAuthorizedLoadProfitability(orgId, refNumberOrId);
  if (!loadData) return null;

  const { load, profitability } = loadData;

  // Retrieve all authorized trucks for the organization
  const trucks = await prisma.truck.findMany({
    where: { organizationId: orgId },
    orderBy: { unitNumber: "asc" },
  });

  const recommendations: TruckRecommendation[] = [];

  for (const truck of trucks) {
    // 1. Evaluate deterministic physical & availability compatibility
    const evalResult = evaluateTruckLoadMatch(
      {
        id: truck.id,
        unitNumber: truck.unitNumber,
        name: truck.name,
        truckType: truck.truckType as any,
        equipmentType: truck.equipmentType as any,
        trailerType: truck.trailerType as any,
        payloadCapacityLbs: truck.payloadCapacityLbs,
        currentLocationCity: truck.currentLocationCity,
        currentLocationState: truck.currentLocationState,
        homeBaseCity: truck.homeBaseCity,
        homeBaseState: truck.homeBaseState,
        status: truck.status as any,
        preferredRegions: truck.preferredRegions.split(","),
        maxDeadheadMiles: truck.maxDeadheadMiles,
        fuelMpg: truck.fuelMpg,
        fuelPricePerGallonDefault: truck.fuelPricePerGallonDefault,
        driverCostPerMile: truck.driverCostPerMile,
        maintenanceCostPerMile: truck.maintenanceCostPerMile,
        insuranceCostPerMile: truck.insuranceCostPerMile,
        locationUpdatedAt: truck.locationUpdatedAt.toISOString(),
        createdAt: truck.createdAt.toISOString(),
        updatedAt: truck.updatedAt.toISOString(),
      } as any,
      {
        id: load.id,
        refNumber: load.refNumber,
        brokerName: "",
        brokerageCompany: load.brokerageCompany,
        rawListingText: "",
        originCity: load.originCity,
        originState: load.originState,
        destinationCity: load.destinationCity,
        destinationState: load.destinationState,
        pickupDate: "",
        deliveryDate: "",
        equipmentRequired: load.equipmentRequired as any,
        commodity: "Freight",
        weightLbs: load.weightLbs,
        loadedMiles: load.loadedMiles,
        loadedMilesProvenance: "USER_PROVIDED",
        offeredRate: load.rate,
        rateProvenance: "USER_PROVIDED",
        stopsCount: 2,
        status: load.status as any,
      } as any
    );

    // 2. Unit-specific profitability
    const truckEco = calculateLoadProfitability({
      rate: load.rate,
      loadedMiles: load.loadedMiles,
      deadheadMiles: 0,
      fuelMpg: truck.fuelMpg,
      dieselPrice: truck.fuelPricePerGallonDefault,
      driverPayPerMile: truck.driverCostPerMile,
      maintenancePerMile: truck.maintenanceCostPerMile,
      insurancePerMile: truck.insuranceCostPerMile,
    });

    recommendations.push({
      truckId: truck.id,
      unitNumber: truck.unitNumber,
      equipmentType: truck.equipmentType,
      status: truck.status,
      location: `${truck.currentLocationCity}, ${truck.currentLocationState}`,
      payloadCapacityLbs: truck.payloadCapacityLbs,
      compatibilityStatus: evalResult.status,
      reasons: evalResult.reasons,
      blockers: evalResult.blockers,
      estimatedMargin: evalResult.status === "COMPATIBLE" ? truckEco.estimatedGrossMargin : undefined,
      marginPercentage: evalResult.status === "COMPATIBLE" ? truckEco.marginPercentage : undefined,
      rank: 999, // Assigned below
    });
  }

  // 3. Rank: Compatible trucks sorted by highest estimated margin first, then blocked
  const compatible = recommendations.filter((r) => r.compatibilityStatus === "COMPATIBLE");
  const nonCompatible = recommendations.filter((r) => r.compatibilityStatus !== "COMPATIBLE");

  compatible.sort((a, b) => (b.estimatedMargin || 0) - (a.estimatedMargin || 0));

  const ranked = [...compatible, ...nonCompatible].map((rec, idx) => ({
    ...rec,
    rank: idx + 1,
  }));

  return {
    load,
    profitability,
    rankedTrucks: ranked,
    compatibleTrucksCount: compatible.length,
    blockedTrucksCount: nonCompatible.length,
    topRecommendation: compatible[0],
  };
}

/**
 * Formats structured load economics & truck recommendations into safe prompt context.
 */
export function formatProfitabilityForPrompt(
  matchAnalysis: LoadTruckMatchAnalysis
): string {
  const { load, profitability: p, rankedTrucks, topRecommendation } = matchAnalysis;

  const truckLines = rankedTrucks
    .slice(0, 6)
    .map(
      (t) =>
        `- Rank #${t.rank}: Unit #${t.unitNumber} (${t.equipmentType} at ${t.location}) | Status: ${t.status} | Compatibility: ${t.compatibilityStatus} | ${
          t.compatibilityStatus === "COMPATIBLE"
            ? `Est. Margin: $${t.estimatedMargin?.toFixed(2)} (${t.marginPercentage?.toFixed(1)}%)`
            : `Blockers: ${t.blockers.join("; ")}`
        }`
    )
    .join("\n");

  return `
<verified_load_economics loadRef="${load.refNumber}" rule="STRICT_GROUND_TRUTH">
[LOAD SPECIFICATIONS]
- Reference: ${load.refNumber} (${load.brokerageCompany})
- Lane: ${load.origin} -> ${load.destination}
- Equipment Required: ${load.equipmentRequired}
- Weight: ${load.weightLbs.toLocaleString()} lbs
- Loaded Miles: ${load.loadedMiles} mi
- Agreed/Offered Rate: $${load.rate.toLocaleString()}

[CALCULATED TRIP ECONOMICS]
- Revenue Per Loaded Mile: $${p.ratePerLoadedMile.toFixed(2)}/mi
- Revenue Per Total Mile: $${p.ratePerTotalMile.toFixed(2)}/mi
- Fuel Cost Projection: $${p.estimatedFuelCost.toFixed(2)}
- Driver Compensation: $${p.driverCost.toFixed(2)}
- Maintenance & Insurance: $${(p.maintenanceCost + p.insuranceCost).toFixed(2)}
- Total Projected Operating Cost: $${p.totalEstimatedCost.toFixed(2)}
- Estimated Gross Margin: $${p.estimatedGrossMargin.toFixed(2)} (${p.marginPercentage.toFixed(1)}%)
- Profitability Status: ${p.isProfitable ? "PROFITABLE" : "LOSS-MAKING"}
- Active Warnings: ${p.warnings.length > 0 ? p.warnings.join("; ") : "None"}
- Assumptions Applied: ${p.assumptions.join("; ")}

[RECOMMENDED TRUCK ASSIGNMENTS (DETERMINISTIC EVALUATION)]
${truckLines || "No trucks registered in fleet."}

[TOP RECOMMENDATION]
${
  topRecommendation
    ? `Unit #${topRecommendation.unitNumber} (${topRecommendation.equipmentType} at ${topRecommendation.location}) — Projected Net Margin: $${topRecommendation.estimatedMargin?.toFixed(2)} (${topRecommendation.marginPercentage?.toFixed(1)}%)`
    : "No compatible trucks available for this load."
}
</verified_load_economics>
`.trim();
}

/**
 * Deterministic explanation builder when AI is offline or in mock mode.
 */
export function buildDeterministicProfitabilityReply(
  matchAnalysis: LoadTruckMatchAnalysis
): string {
  const { load, profitability: p, topRecommendation, compatibleTrucksCount, blockedTrucksCount } =
    matchAnalysis;

  const warningsText = p.warnings.length > 0 ? `\n\n⚠️ Warnings:\n${p.warnings.map((w) => `- ${w}`).join("\n")}` : "";

  const recText = topRecommendation
    ? `\n\n🚛 Top Recommended Truck Assignment:\nUnit #${topRecommendation.unitNumber} (${topRecommendation.equipmentType} at ${topRecommendation.location})\n- Payload Capacity: ${topRecommendation.payloadCapacityLbs.toLocaleString()} lbs (Load: ${load.weightLbs.toLocaleString()} lbs)\n- Projected Margin: $${topRecommendation.estimatedMargin?.toFixed(2)} (${topRecommendation.marginPercentage?.toFixed(1)}%)\n- Feasibility Reasons: ${topRecommendation.reasons.join(", ")}`
    : `\n\n⚠️ No Compatible Trucks Available:\nAll ${blockedTrucksCount} evaluated trucks are either blocked by equipment mismatch, insufficient payload, or non-available status.`;

  return `Trip Profitability & Truck Matching Analysis (Deterministic Ground Truth):
Load ${load.refNumber} (${load.brokerageCompany}): ${load.origin} to ${load.destination}

Financial Breakdown:
- Gross Revenue: $${load.rate.toLocaleString()} ($${p.ratePerLoadedMile.toFixed(2)}/loaded mi)
- Distance: ${load.loadedMiles} loaded miles (${p.totalMiles} total miles modeled)
- Operating Cost: $${p.totalEstimatedCost.toFixed(2)} (Fuel: $${p.estimatedFuelCost.toFixed(2)}, Driver: $${p.driverCost.toFixed(2)}, Maint/Ins: $${(p.maintenanceCost + p.insuranceCost).toFixed(2)})
- Projected Net Margin: $${p.estimatedGrossMargin.toFixed(2)} (${p.marginPercentage.toFixed(1)}%)
- Status: ${p.isProfitable ? "✅ Profitable" : "❌ Loss-making freight"}${warningsText}${recText}

Evaluation Summary:
- Compatible Available Trucks: ${compatibleTrucksCount}
- Blocked / Incompatible Trucks: ${blockedTrucksCount}`;
}
