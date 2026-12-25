/**
 * Rush Dispatch — Telematics & ELD Normalized Data Contracts (Phase 8.1)
 *
 * Defines normalized interfaces for fleet telematics and ELD providers:
 * - Samsara
 * - Motive (formerly KeepTruckin)
 * - Geotab
 * - Local Mock / Deterministic Simulation Provider
 *
 * All observations maintain strict data provenance:
 * MANUAL | SIMULATED | PROVIDER_REPORTED | CALCULATED_ESTIMATE
 */

export type TelematicsProviderName = 'SAMSARA' | 'MOTIVE' | 'GEOTAB' | 'MOCK';

export type TelematicsConnectionStatus = 'CONNECTED' | 'DISCONNECTED' | 'ERROR' | 'REVOKED';

export type MovementState = 'MOVING' | 'IDLE' | 'STOPPED' | 'UNKNOWN';

export type EngineState = 'ON' | 'OFF' | 'IDLE';

export type DataProvenance = 'MANUAL' | 'SIMULATED' | 'PROVIDER_REPORTED' | 'CALCULATED_ESTIMATE';

export interface TelematicsCredentials {
  apiKey?: string;
  apiSecret?: string;
  accessToken?: string;
  refreshToken?: string;
  tokenExpiresAt?: Date;
  webhookSecret?: string;
  metadata?: Record<string, any>;
}

export interface VehicleLocationObservation {
  externalVehicleId: string;
  latitude: number;
  longitude: number;
  altitudeMeters?: number | null;
  headingDegrees?: number | null;
  speedMph?: number | null;
  accuracyMeters?: number | null;
  movementState: MovementState;
  engineState?: EngineState | null;
  odometerMiles?: number | null;
  fuelPercent?: number | null;
  locationCity?: string | null;
  locationState?: string | null;
  locationDescription?: string | null;
  observationTime: Date;
  ingestedAt: Date;
  dataSource: DataProvenance;
  isStale?: boolean;
  rawPayload?: Record<string, any>;
}

export interface NormalizedDriverDutyObservation {
  externalDriverId: string;
  status: 'OFF_DUTY' | 'SLEEPER_BERTH' | 'DRIVING' | 'ON_DUTY_NOT_DRIVING';
  startTime: Date;
  endTime?: Date | null;
  locationCity?: string | null;
  locationState?: string | null;
  dataSource: DataProvenance;
  externalEventId?: string | null;
  availableDrivingMinutes?: number | null;
  availableShiftMinutes?: number | null;
  availableCycleMinutes?: number | null;
  breakRequirementMinutes?: number | null;
  remarks?: string | null;
}

export interface ProviderVehicleMapping {
  externalVehicleId: string;
  vin?: string | null;
  unitNumber?: string | null;
  make?: string | null;
  model?: string | null;
  year?: number | null;
  licensePlate?: string | null;
  deviceConnectivity?: 'ONLINE' | 'OFFLINE' | 'UNKNOWN';
  lastSeenAt?: Date | null;
}

export interface ProviderDriverMapping {
  externalDriverId: string;
  fullName: string;
  username?: string | null;
  email?: string | null;
  phone?: string | null;
  assignedVehicleId?: string | null;
  lastSeenAt?: Date | null;
}

export interface SyncResult {
  success: boolean;
  provider: TelematicsProviderName;
  vehiclesFetched: number;
  locationsIngested: number;
  dutyEventsIngested: number;
  errors: string[];
  syncCursor?: string | null;
  syncedAt: Date;
}

export interface TelematicsProvider {
  readonly name: TelematicsProviderName;
  readonly isSimulation: boolean;
  isConfigured(credentials: TelematicsCredentials): boolean;
  testConnection(credentials: TelematicsCredentials): Promise<{ success: boolean; message: string }>;
  fetchVehicleLocations(
    credentials: TelematicsCredentials,
    options?: { externalVehicleIds?: string[]; cursor?: string; since?: Date }
  ): Promise<{ observations: VehicleLocationObservation[]; nextCursor?: string }>;
  fetchDriverDutyStatuses(
    credentials: TelematicsCredentials,
    options?: { externalDriverIds?: string[]; since?: Date }
  ): Promise<{ dutyEvents: NormalizedDriverDutyObservation[] }>;
  fetchFleetMappings(
    credentials: TelematicsCredentials
  ): Promise<{ vehicles: ProviderVehicleMapping[]; drivers: ProviderDriverMapping[] }>;
}
