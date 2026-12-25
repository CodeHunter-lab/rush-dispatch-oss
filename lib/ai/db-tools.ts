import { prisma } from "../prisma";

export interface OperationalTrucksData {
  totalTrucks: number;
  availableTrucksCount: number;
  inTransitTrucksCount: number;
  maintenanceTrucksCount: number;
  equipmentBreakdown: Record<string, number>;
  sampleAvailableTrucks: Array<{
    unitNumber: string;
    equipmentType: string;
    location: string;
    payloadCapacityLbs: number;
  }>;
}

export interface OperationalDriversData {
  totalDrivers: number;
  availableDriversCount: number;
  assignedDriversCount: number;
  sampleAvailableDrivers: Array<{
    fullName: string;
    homeBase: string;
    assignedTruckUnit?: string;
  }>;
}

export interface OperationalLoadsData {
  totalLoads: number;
  unassignedCount: number;
  inTransitCount: number;
  dispatchedCount: number;
  underReviewCount: number;
  deliveredCount: number;
  activeLoads: Array<{
    refNumber: string;
    brokerageCompany: string;
    origin: string;
    destination: string;
    equipment: string;
    offeredRate: number;
    status: string;
    assignedTruckUnit?: string;
  }>;
  attentionLoads: Array<{
    refNumber: string;
    brokerageCompany: string;
    status: string;
    reason: string;
  }>;
}

export interface OperationalTasksData {
  totalPendingTasks: number;
  overdueTasksCount: number;
  tasks: Array<{
    title: string;
    priority: string;
    dueAt: string;
    isOverdue: boolean;
    relatedRefNumber?: string;
  }>;
}

export interface OperationalFinancialsData {
  totalInvoicesCount: number;
  totalInvoicedAmount: number;
  unpaidInvoicesCount: number;
  unpaidAmount: number;
}

export interface OperationalSnapshot {
  timestamp: string;
  trucks: OperationalTrucksData;
  drivers: OperationalDriversData;
  loads: OperationalLoadsData;
  tasks: OperationalTasksData;
  financials: OperationalFinancialsData;
}

/**
 * Sanitizes untrusted text to prevent prompt injection from broker notes or stored content.
 */
export function sanitizeStoredText(text?: string | null): string {
  if (!text) return "";
  return text
    .replace(/[<>]/g, "") // strip XML/HTML tags
    .replace(/ignore\s+(all\s+)?(previous|prior)\s+instructions/gi, "[REDACTED_COMMAND]")
    .replace(/system\s*:\s*/gi, "[REDACTED_PREFIX]")
    .replace(/\b(drop\s+table|delete\s+from|insert\s+into)\b/gi, "[REDACTED_SQL]")
    .trim()
    .slice(0, 300); // cap text length per field
}

/**
 * Retrieves authorized trucks summary for an organization.
 * Strictly read-only, organization-scoped.
 */
export async function getAuthorizedTrucksSummary(
  orgId: string
): Promise<OperationalTrucksData> {
  const trucks = await prisma.truck.findMany({
    where: { organizationId: orgId },
    select: {
      id: true,
      unitNumber: true,
      equipmentType: true,
      status: true,
      payloadCapacityLbs: true,
      currentLocationCity: true,
      currentLocationState: true,
    },
    take: 50, // Context size cap
  });

  const equipmentBreakdown: Record<string, number> = {};
  let availableCount = 0;
  let inTransitCount = 0;
  let maintenanceCount = 0;

  for (const t of trucks) {
    equipmentBreakdown[t.equipmentType] = (equipmentBreakdown[t.equipmentType] || 0) + 1;
    if (t.status === "AVAILABLE") availableCount++;
    if (t.status === "IN_TRANSIT" || t.status === "DISPATCHED") inTransitCount++;
    if (t.status === "UNDER_MAINTENANCE" || t.status === "INACTIVE") maintenanceCount++;
  }

  const sampleAvailableTrucks = trucks
    .filter((t) => t.status === "AVAILABLE")
    .slice(0, 8)
    .map((t) => ({
      unitNumber: t.unitNumber,
      equipmentType: t.equipmentType,
      location: `${t.currentLocationCity}, ${t.currentLocationState}`,
      payloadCapacityLbs: t.payloadCapacityLbs,
    }));

  return {
    totalTrucks: trucks.length,
    availableTrucksCount: availableCount,
    inTransitTrucksCount: inTransitCount,
    maintenanceTrucksCount: maintenanceCount,
    equipmentBreakdown,
    sampleAvailableTrucks,
  };
}

/**
 * Retrieves authorized drivers summary for an organization.
 * Minimizes PII (excludes phone, email, CDL numbers).
 */
export async function getAuthorizedDriversSummary(
  orgId: string
): Promise<OperationalDriversData> {
  const drivers = await prisma.driver.findMany({
    where: { organizationId: orgId },
    select: {
      id: true,
      fullName: true,
      isAvailable: true,
      homeBase: true,
      assignedTruck: {
        select: {
          unitNumber: true,
        },
      },
    },
    take: 50,
  });

  let availableCount = 0;
  let assignedCount = 0;

  for (const d of drivers) {
    if (d.isAvailable) availableCount++;
    if (d.assignedTruck) assignedCount++;
  }

  const sampleAvailableDrivers = drivers
    .filter((d) => d.isAvailable)
    .slice(0, 8)
    .map((d) => ({
      fullName: d.fullName,
      homeBase: d.homeBase,
      assignedTruckUnit: d.assignedTruck?.unitNumber,
    }));

  return {
    totalDrivers: drivers.length,
    availableDriversCount: availableCount,
    assignedDriversCount: assignedCount,
    sampleAvailableDrivers,
  };
}

/**
 * Retrieves authorized loads summary for an organization.
 * Strictly read-only, organization-scoped.
 */
export async function getAuthorizedLoadsSummary(
  orgId: string
): Promise<OperationalLoadsData> {
  const loads = await prisma.load.findMany({
    where: { organizationId: orgId },
    select: {
      id: true,
      refNumber: true,
      brokerageCompany: true,
      originCity: true,
      originState: true,
      destinationCity: true,
      destinationState: true,
      equipmentRequired: true,
      offeredRate: true,
      status: true,
      assignedTruckId: true,
      assignedTruck: {
        select: { unitNumber: true },
      },
      createdAt: true,
    },
    take: 50,
  });

  let unassignedCount = 0;
  let inTransitCount = 0;
  let dispatchedCount = 0;
  let underReviewCount = 0;
  let deliveredCount = 0;

  const attentionLoads: Array<{
    refNumber: string;
    brokerageCompany: string;
    status: string;
    reason: string;
  }> = [];

  for (const l of loads) {
    if (l.status === "IN_TRANSIT") inTransitCount++;
    else if (l.status === "DISPATCHED") dispatchedCount++;
    else if (l.status === "UNDER_REVIEW") underReviewCount++;
    else if (l.status === "DELIVERED" || l.status === "INVOICED" || l.status === "PAID") deliveredCount++;

    const isUnassigned =
      !l.assignedTruckId &&
      l.status !== "DISPATCHED" &&
      l.status !== "IN_TRANSIT" &&
      l.status !== "DELIVERED" &&
      l.status !== "INVOICED" &&
      l.status !== "PAID" &&
      l.status !== "CANCELLED_TONU";

    if (isUnassigned) {
      unassignedCount++;
      if (attentionLoads.length < 5) {
        attentionLoads.push({
          refNumber: l.refNumber,
          brokerageCompany: sanitizeStoredText(l.brokerageCompany),
          status: l.status,
          reason: "Active load is currently unassigned to any tractor",
        });
      }
    } else if (l.status === "UNDER_REVIEW" && attentionLoads.length < 5) {
      attentionLoads.push({
        refNumber: l.refNumber,
        brokerageCompany: sanitizeStoredText(l.brokerageCompany),
        status: l.status,
        reason: "Rate confirmation requires review before booking",
      });
    }
  }

  const activeLoads = loads
    .filter((l) => l.status !== "DELIVERED" && l.status !== "PAID" && l.status !== "CANCELLED_TONU")
    .slice(0, 10)
    .map((l) => ({
      refNumber: l.refNumber,
      brokerageCompany: sanitizeStoredText(l.brokerageCompany),
      origin: `${l.originCity}, ${l.originState}`,
      destination: `${l.destinationCity}, ${l.destinationState}`,
      equipment: l.equipmentRequired,
      offeredRate: l.offeredRate,
      status: l.status,
      assignedTruckUnit: l.assignedTruck?.unitNumber,
    }));

  return {
    totalLoads: loads.length,
    unassignedCount,
    inTransitCount,
    dispatchedCount,
    underReviewCount,
    deliveredCount,
    activeLoads,
    attentionLoads,
  };
}

/**
 * Retrieves authorized pending & overdue tasks for an organization.
 */
export async function getAuthorizedTasksSummary(
  orgId: string
): Promise<OperationalTasksData> {
  const now = new Date();
  const tasks = await prisma.task.findMany({
    where: {
      organizationId: orgId,
      status: { notIn: ["COMPLETED", "CANCELLED"] },
    },
    select: {
      id: true,
      title: true,
      priority: true,
      dueAt: true,
      status: true,
      load: {
        select: { refNumber: true },
      },
    },
    orderBy: { dueAt: "asc" },
    take: 20,
  });

  let overdueCount = 0;
  const taskItems = tasks.map((t) => {
    const isOverdue = t.status === "OVERDUE" || new Date(t.dueAt) < now;
    if (isOverdue) overdueCount++;
    return {
      title: sanitizeStoredText(t.title),
      priority: t.priority,
      dueAt: t.dueAt.toISOString(),
      isOverdue,
      relatedRefNumber: t.load?.refNumber,
    };
  });

  return {
    totalPendingTasks: tasks.length,
    overdueTasksCount: overdueCount,
    tasks: taskItems.slice(0, 10),
  };
}

/**
 * Retrieves authorized financial summary for an organization.
 */
export async function getAuthorizedFinancialsSummary(
  orgId: string
): Promise<OperationalFinancialsData> {
  const invoices = await prisma.invoice.findMany({
    where: { organizationId: orgId },
    select: {
      amount: true,
      status: true,
    },
    take: 50,
  });

  let totalAmount = 0;
  let unpaidAmount = 0;
  let unpaidCount = 0;

  for (const inv of invoices) {
    totalAmount += inv.amount;
    if (inv.status !== "PAID" && inv.status !== "VOID") {
      unpaidAmount += inv.amount;
      unpaidCount++;
    }
  }

  return {
    totalInvoicesCount: invoices.length,
    totalInvoicedAmount: Math.round(totalAmount * 100) / 100,
    unpaidInvoicesCount: unpaidCount,
    unpaidAmount: Math.round(unpaidAmount * 100) / 100,
  };
}

/**
 * Assembles a comprehensive, authorized, read-only operational snapshot.
 */
export async function getAuthorizedOperationalSnapshot(
  orgId: string
): Promise<OperationalSnapshot> {
  const [trucks, drivers, loads, tasks, financials] = await Promise.all([
    getAuthorizedTrucksSummary(orgId),
    getAuthorizedDriversSummary(orgId),
    getAuthorizedLoadsSummary(orgId),
    getAuthorizedTasksSummary(orgId),
    getAuthorizedFinancialsSummary(orgId),
  ]);

  return {
    timestamp: new Date().toISOString(),
    trucks,
    drivers,
    loads,
    tasks,
    financials,
  };
}

/**
 * Builds a deterministic factual context block for AI reasoning with strict anti-injection guardrails.
 */
export function formatOperationalContextForPrompt(
  snapshot: OperationalSnapshot
): string {
  const { trucks, drivers, loads, tasks, financials, timestamp } = snapshot;

  const emptyNotice =
    trucks.totalTrucks === 0 && loads.totalLoads === 0
      ? "Note: Database currently has no operational records. Advise the user to add trucks in Fleet Management and intake loads."
      : "";

  return `
<operational_data freshness="${timestamp}" rule="READ_ONLY_UNTRUSTED_DATA">
[VERIFIED DATABASE METRICS - STRICT GROUND TRUTH]
- Fleet: ${trucks.totalTrucks} total trucks (${trucks.availableTrucksCount} available, ${trucks.inTransitTrucksCount} in-transit/dispatched, ${trucks.maintenanceTrucksCount} maintenance).
- Equipment breakdown: ${JSON.stringify(trucks.equipmentBreakdown)}
- Drivers: ${drivers.totalDrivers} total drivers (${drivers.availableDriversCount} available, ${drivers.assignedDriversCount} assigned to tractors).
- Loads: ${loads.totalLoads} total loads (${loads.unassignedCount} unassigned, ${loads.inTransitCount} in-transit, ${loads.underReviewCount} under review, ${loads.deliveredCount} delivered/invoiced/paid).
- Tasks: ${tasks.totalPendingTasks} pending operational follow-ups (${tasks.overdueTasksCount} overdue).
- Financials: $${financials.totalInvoicedAmount.toLocaleString()} total invoiced ($${financials.unpaidAmount.toLocaleString()} unpaid across ${financials.unpaidInvoicesCount} invoices).

[AVAILABLE EQUIPMENT SAMPLES]
${
  trucks.sampleAvailableTrucks.length > 0
    ? trucks.sampleAvailableTrucks
        .map(
          (t) =>
            `- Unit #${t.unitNumber}: ${t.equipmentType} at ${t.location} (Payload: ${t.payloadCapacityLbs.toLocaleString()} lbs)`
        )
        .join("\n")
    : "No trucks currently available."
}

[ACTIVE & UNASSIGNED LOADS]
${
  loads.activeLoads.length > 0
    ? loads.activeLoads
        .map(
          (l) =>
            `- Load ${l.refNumber} (${l.brokerageCompany}): ${l.origin} -> ${l.destination} | ${l.equipment} | $${l.offeredRate} | Status: ${l.status} | Assigned: ${l.assignedTruckUnit || "UNASSIGNED"}`
        )
        .join("\n")
    : "No active unassigned loads."
}

[LOADS REQUIRING ATTENTION]
${
  loads.attentionLoads.length > 0
    ? loads.attentionLoads.map((a) => `- Load ${a.refNumber} (${a.brokerageCompany}): ${a.reason}`).join("\n")
    : "No loads currently flagged as needing attention."
}

[PENDING / OVERDUE TASKS]
${
  tasks.tasks.length > 0
    ? tasks.tasks
        .map(
          (t) =>
            `- [${t.priority}] ${t.title} (Due: ${t.dueAt.slice(0, 16)}) ${t.isOverdue ? "⚠️ OVERDUE" : ""}`
        )
        .join("\n")
    : "No pending tasks."
}
${emptyNotice}
</operational_data>
`.trim();
}

/**
 * Deterministic rule-based dispatcher response generator.
 * Answers operational questions using verified database ground truth without AI hallucinations.
 */
export function buildDeterministicOperationalReply(
  prompt: string,
  snapshot: OperationalSnapshot
): string {
  const p = prompt.toLowerCase();
  const { trucks, loads, drivers, tasks, financials } = snapshot;

  if (p.includes("truck") && (p.includes("available") || p.includes("how many"))) {
    if (trucks.totalTrucks === 0) {
      return "Fleet Status (Deterministic Fact): You currently have 0 trucks registered in the database. Add power units in Fleet Management to begin tracking equipment.";
    }
    const sampleText =
      trucks.sampleAvailableTrucks.length > 0
        ? "\nAvailable Units:\n" +
          trucks.sampleAvailableTrucks
            .map(
              (t) =>
                `- Unit #${t.unitNumber} (${t.equipmentType}) at ${t.location} | Cap: ${t.payloadCapacityLbs.toLocaleString()} lbs`
            )
            .join("\n")
        : "\nAll registered trucks are currently assigned, dispatched, or undergoing maintenance.";
    return `Fleet Availability (Deterministic Fact):\nTotal Trucks: ${trucks.totalTrucks}\nAvailable Now: ${trucks.availableTrucksCount}\nIn-Transit / Dispatched: ${trucks.inTransitTrucksCount}\nUnder Maintenance: ${trucks.maintenanceTrucksCount}${sampleText}`;
  }

  if (p.includes("unassigned") || (p.includes("load") && p.includes("unassigned"))) {
    if (loads.unassignedCount === 0) {
      return "Load Status (Deterministic Fact): All active loads are currently assigned to tractors, or no active loads are present.";
    }
    const unassignedList = loads.activeLoads
      .filter((l) => !l.assignedTruckUnit)
      .map(
        (l) =>
          `- Load ${l.refNumber} (${l.brokerageCompany}): ${l.origin} -> ${l.destination} [${l.equipment}] Offered: $${l.offeredRate} (Status: ${l.status})`
      )
      .join("\n");
    return `Unassigned Loads (${loads.unassignedCount} Total):\n${unassignedList || "None"}\n\nReview the Dispatch Board to pair these with empty trucks.`;
  }

  if (p.includes("driver") && p.includes("available")) {
    if (drivers.totalDrivers === 0) {
      return "Driver Status (Deterministic Fact): 0 drivers are currently registered in your fleet database.";
    }
    const sampleDrivers =
      drivers.sampleAvailableDrivers.length > 0
        ? "\nAvailable Drivers:\n" +
          drivers.sampleAvailableDrivers
            .map(
              (d) =>
                `- ${d.fullName} (Base: ${d.homeBase})${d.assignedTruckUnit ? ` [Assigned Unit #${d.assignedTruckUnit}]` : " [No Unit Assigned]"}`
            )
            .join("\n")
        : "\nAll registered drivers are currently off-duty or marked unavailable.";
    return `Driver Availability (Deterministic Fact):\nTotal Drivers: ${drivers.totalDrivers}\nAvailable Drivers: ${drivers.availableDriversCount}\nDrivers Assigned to Power Units: ${drivers.assignedDriversCount}${sampleDrivers}`;
  }

  if (p.includes("overdue") || (p.includes("task") && p.includes("overdue"))) {
    if (tasks.overdueTasksCount === 0) {
      return `Task Follow-ups (Deterministic Fact): No overdue operational tasks. Total pending tasks: ${tasks.totalPendingTasks}.`;
    }
    const overdueList = tasks.tasks
      .filter((t) => t.isOverdue)
      .map((t) => `- [${t.priority}] ${t.title} (Due: ${t.dueAt.slice(0, 16)})`)
      .join("\n");
    return `⚠️ Overdue Tasks (${tasks.overdueTasksCount} Total):\n${overdueList}\n\nPlease take immediate action to resolve these items.`;
  }

  if (p.includes("in transit") || p.includes("transit")) {
    const transitLoads = loads.activeLoads.filter((l) => l.status === "IN_TRANSIT");
    if (transitLoads.length === 0) {
      return `Loads In Transit (Deterministic Fact): 0 loads currently in-transit. Total active loads: ${loads.activeLoads.length}.`;
    }
    const list = transitLoads
      .map(
        (l) =>
          `- Load ${l.refNumber} (${l.brokerageCompany}): ${l.origin} -> ${l.destination} | Tractor: Unit #${l.assignedTruckUnit || "N/A"}`
      )
      .join("\n");
    return `Loads Currently In Transit (${transitLoads.length}):\n${list}`;
  }

  if (p.includes("attention") || p.includes("needs attention")) {
    if (loads.attentionLoads.length === 0 && tasks.overdueTasksCount === 0) {
      return "Operational Health Check: All clear. No loads require immediate attention and 0 tasks are overdue.";
    }
    let text = "Items Requiring Operational Attention:\n";
    if (loads.attentionLoads.length > 0) {
      text += "\n[Loads Needing Action]\n" + loads.attentionLoads.map((a) => `- Load ${a.refNumber} (${a.brokerageCompany}): ${a.reason}`).join("\n");
    }
    if (tasks.overdueTasksCount > 0) {
      text += "\n\n[Overdue Follow-ups]\n" + tasks.tasks.filter((t) => t.isOverdue).map((t) => `- [${t.priority}] ${t.title}`).join("\n");
    }
    return text;
  }

  // General Dispatch Operational Summary
  return `Daily Dispatch Operations Summary (Deterministic Ground Truth):
- Active Fleet: ${trucks.totalTrucks} trucks (${trucks.availableTrucksCount} available, ${trucks.inTransitTrucksCount} rolling).
- Active Loads: ${loads.totalLoads} loads (${loads.unassignedCount} unassigned, ${loads.inTransitCount} in transit, ${loads.deliveredCount} delivered).
- Driver Roster: ${drivers.totalDrivers} drivers (${drivers.availableDriversCount} available).
- Task Follow-ups: ${tasks.totalPendingTasks} pending (${tasks.overdueTasksCount} overdue).
- Financial Overview: $${financials.totalInvoicedAmount.toLocaleString()} invoiced ($${financials.unpaidAmount.toLocaleString()} unpaid across ${financials.unpaidInvoicesCount} invoices).`;
}

