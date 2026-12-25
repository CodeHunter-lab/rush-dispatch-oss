import {
  TruckUnit,
  DriverRecord,
  LoadRecord,
  DispatchTask,
  ActivityNotification,
  OperationalMetrics,
} from "../types";

// In-memory operational store for Phase 1 (will be connected to Prisma/PostgreSQL in Phase 2)
let trucks: TruckUnit[] = [];
let drivers: DriverRecord[] = [];
let loads: LoadRecord[] = [];
let tasks: DispatchTask[] = [];
let notifications: ActivityNotification[] = [
  {
    id: "notif-welcome",
    title: "Welcome to Rush Dispatch",
    description: "System initialized. Complete Phase 1 foundation checks and add your first truck unit.",
    type: "INFO",
    timestamp: new Date().toISOString(),
    read: false,
  },
];

export function getTrucks(): TruckUnit[] {
  return trucks;
}

export function getDrivers(): DriverRecord[] {
  return drivers;
}

export function getLoads(): LoadRecord[] {
  return loads;
}

export function getTasks(): DispatchTask[] {
  return tasks;
}

export function getNotifications(): ActivityNotification[] {
  return notifications;
}

export function addTruck(truck: TruckUnit): void {
  trucks.push(truck);
  notifications.unshift({
    id: `notif-truck-${Date.now()}`,
    title: `Unit #${truck.unitNumber} Added`,
    description: `Registered ${truck.truckType} (${truck.equipmentType}) based in ${truck.homeBaseCity}, ${truck.homeBaseState}.`,
    type: "SUCCESS",
    timestamp: new Date().toISOString(),
    read: false,
  });
}

export function addLoad(load: LoadRecord): void {
  loads.push(load);
  notifications.unshift({
    id: `notif-load-${Date.now()}`,
    title: `Load ${load.refNumber} Captured`,
    description: `${load.originCity}, ${load.originState} -> ${load.destinationCity}, ${load.destinationState} ($${load.offeredRate}).`,
    type: "INFO",
    timestamp: new Date().toISOString(),
    read: false,
  });
}

export function addDriver(driver: DriverRecord): void {
  drivers.push(driver);
  notifications.unshift({
    id: `notif-driver-${Date.now()}`,
    title: `Driver ${driver.fullName} Added`,
    description: `CDL driver staged out of ${driver.homeBase}.`,
    type: "SUCCESS",
    timestamp: new Date().toISOString(),
    read: false,
  });
}

export function addTask(task: DispatchTask): void {
  tasks.push(task);
}

export function markNotificationRead(id: string): void {
  const notif = notifications.find((n) => n.id === id);
  if (notif) notif.read = true;
}

export function calculateOperationalMetrics(): OperationalMetrics {
  const totalTrucks = trucks.length;
  const availableTrucks = trucks.filter((t) => t.status === "AVAILABLE").length;
  const dispatchedTrucks = trucks.filter(
    (t) => t.status === "DISPATCHED" || t.status === "IN_TRANSIT"
  ).length;
  const maintenanceTrucks = trucks.filter((t) => t.status === "UNDER_MAINTENANCE").length;

  const newLoads = loads.filter((l) => l.status === "NEW_UNPROCESSED").length;
  const loadsUnderReview = loads.filter((l) => l.status === "UNDER_REVIEW").length;
  const loadsNeedsVerification = loads.filter(
    (l) => l.rateProvenance === "NEEDS_VERIFICATION" || l.loadedMilesProvenance === "NEEDS_VERIFICATION"
  ).length;
  const matchedLoads = loads.filter((l) => l.status === "MATCHED").length;
  const bookedLoads = loads.filter((l) => l.status === "BOOKED").length;
  const inTransitLoads = loads.filter(
    (l) => l.status === "DISPATCHED" || l.status === "IN_TRANSIT" || l.status === "AT_PICKUP"
  ).length;
  const deliveredLoads = loads.filter((l) => l.status === "DELIVERED").length;

  const unpaidInvoicesCount = loads.filter((l) => l.status === "INVOICED").length;
  const unpaidInvoicesTotal = loads
    .filter((l) => l.status === "INVOICED")
    .reduce((sum, l) => sum + (l.finalRate || l.offeredRate || 0), 0);

  const recordedRevenue = loads
    .filter((l) => l.status === "PAID")
    .reduce((sum, l) => sum + (l.finalRate || l.offeredRate || 0), 0);

  // In zero state, everything starts at 0
  return {
    totalTrucks,
    availableTrucks,
    dispatchedTrucks,
    maintenanceTrucks,
    newLoads,
    loadsUnderReview,
    loadsNeedsVerification,
    matchedLoads,
    bookedLoads,
    inTransitLoads,
    deliveredLoads,
    unpaidInvoicesCount,
    unpaidInvoicesTotal,
    recordedRevenue,
    recordedExpenses: 0,
    estimatedMarginTotal: 0,
    overdueTasksCount: tasks.filter((t) => t.status === "OVERDUE").length,
  };
}
