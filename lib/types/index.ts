import { ProvenanceSource } from "../utils";

export type EquipmentType =
  | "DRY_VAN"
  | "REEFER"
  | "FLATBED"
  | "STEP_DECK"
  | "POWER_ONLY"
  | "BOX_TRUCK"
  | "HOTSHOT"
  | "OTHER";

export type TruckStatus =
  | "AVAILABLE"
  | "RESERVED"
  | "DISPATCHED"
  | "IN_TRANSIT"
  | "UNAVAILABLE"
  | "UNDER_MAINTENANCE"
  | "INACTIVE";

export type LoadStatus =
  | "NEW_UNPROCESSED"
  | "UNDER_REVIEW"
  | "MATCHED"
  | "IN_NEGOTIATION"
  | "RATE_CON_PENDING"
  | "BOOKED"
  | "DISPATCHED"
  | "AT_PICKUP"
  | "IN_TRANSIT"
  | "AT_DELIVERY"
  | "DELIVERED"
  | "POD_RECEIVED"
  | "INVOICED"
  | "PAID"
  | "CANCELLED_TONU"
  | "REJECTED";

export type TaskPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
export type TaskStatus = "PENDING" | "IN_PROGRESS" | "COMPLETED" | "OVERDUE" | "CANCELLED";

export interface TruckUnit {
  id: string;
  unitNumber: string;
  name: string;
  truckType: string;
  equipmentType: EquipmentType;
  trailerType: string;
  trailerDimensions?: string;
  payloadCapacityLbs: number;
  currentLocationCity: string;
  currentLocationState: string;
  currentLocationZip?: string;
  locationUpdatedAt: string;
  homeBaseCity: string;
  homeBaseState: string;
  status: TruckStatus;
  assignedDriverId?: string;
  assignedDriverName?: string;
  preferredRegions: string[];
  maxDeadheadMiles: number;
  fuelMpg: number;
  fuelPricePerGallonDefault: number;
  driverCostPerMile: number;
  maintenanceCostPerMile: number;
  insuranceCostPerMile: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DriverRecord {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  assignedTruckId?: string;
  assignedTruckUnit?: string;
  assignedTruck?: { id: string; unitNumber: string; truckType?: string };
  isAvailable: boolean;
  currentLocation?: string;
  homeBase: string;
  cdlNumberMasked?: string;
  licenseVerified: boolean;
  medicalCertVerified: boolean;
  notes?: string;
  hosRuleSet?: "70_8" | "60_7";
  isShortHaul?: boolean;
  hasSleeperBerth?: boolean;
  adverseConditionsActive?: boolean;
  hosStatus?: any;
  createdAt: string;
}

export interface LoadRecord {
  id: string;
  refNumber: string;
  brokerName: string;
  brokerageCompany: string;
  brokerPhone?: string;
  brokerEmail?: string;
  rawListingText: string;
  originCity: string;
  originState: string;
  originZip?: string;
  destinationCity: string;
  destinationState: string;
  destinationZip?: string;
  pickupDate: string;
  pickupTimeWindow?: string;
  deliveryDate: string;
  deliveryTimeWindow?: string;
  equipmentRequired: EquipmentType;
  commodity: string;
  weightLbs: number;
  loadedMiles: number;
  loadedMilesProvenance: ProvenanceSource;
  offeredRate: number;
  finalRate?: number;
  rateProvenance: ProvenanceSource;
  stopsCount: number;
  status: LoadStatus;
  assignedTruckId?: string;
  assignedTruckUnit?: string;
  assignedDriverId?: string;
  assignedDriverName?: string;
  specialInstructions?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OperationalMetrics {
  totalTrucks: number;
  availableTrucks: number;
  dispatchedTrucks: number;
  maintenanceTrucks: number;
  newLoads: number;
  loadsUnderReview: number;
  loadsNeedsVerification: number;
  matchedLoads: number;
  bookedLoads: number;
  inTransitLoads: number;
  deliveredLoads: number;
  unpaidInvoicesCount: number;
  unpaidInvoicesTotal: number;
  recordedRevenue: number;
  recordedExpenses: number;
  estimatedMarginTotal: number;
  overdueTasksCount: number;
}

export interface DispatchTask {
  id: string;
  title: string;
  description?: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueAt: string;
  timezone: string;
  relatedLoadId?: string | null;
  relatedLoadRef?: string;
  load?: { id: string; refNumber: string };
  relatedTruckId?: string | null;
  relatedTruckUnit?: string;
  truck?: { id: string; unitNumber: string };
  createdAt: string;
}

export interface ActivityNotification {
  id: string;
  title: string;
  description: string;
  type: "INFO" | "WARNING" | "CRITICAL" | "SUCCESS";
  timestamp: string;
  read: boolean;
  link?: string;
}
