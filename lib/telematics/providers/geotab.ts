import {
  TelematicsProvider,
  TelematicsCredentials,
  VehicleLocationObservation,
  NormalizedDriverDutyObservation,
  ProviderVehicleMapping,
  ProviderDriverMapping,
} from '../types';

/**
 * Geotab Telematics & ELD Provider Adapter
 * Implements MyGeotab JSON-RPC API integration scaffold.
 *
 * Requirements:
 * - Fails safely with explicit diagnostic errors if credentials (database, sessionId/password) are missing.
 * - Does NOT claim connection is active without genuine provider handshake.
 */
export class GeotabProvider implements TelematicsProvider {
  readonly name = 'GEOTAB' as const;
  readonly isSimulation = false;
  private readonly baseUrl = 'https://my.geotab.com/apiv1';

  isConfigured(credentials: TelematicsCredentials): boolean {
    return Boolean(
      (credentials.apiKey || credentials.accessToken) &&
        (credentials.metadata?.database || credentials.metadata?.userName)
    );
  }

  async testConnection(credentials: TelematicsCredentials): Promise<{ success: boolean; message: string }> {
    if (!this.isConfigured(credentials)) {
      return {
        success: false,
        message: 'Geotab configuration incomplete: Session Token/API Key and Database Name required in settings.',
      };
    }

    try {
      const payload = {
        method: 'Authenticate',
        params: {
          database: credentials.metadata?.database,
          userName: credentials.metadata?.userName,
          sessionId: credentials.accessToken || credentials.apiKey,
        },
      };

      const response = await fetch(this.baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        return {
          success: false,
          message: `Geotab gateway returned HTTP ${response.status} ${response.statusText}`,
        };
      }

      const json = await response.json();
      if (json.error) {
        return {
          success: false,
          message: `Geotab authentication error: ${json.error?.message || 'Invalid credentials'}`,
        };
      }

      return {
        success: true,
        message: `Connected to MyGeotab Database: ${credentials.metadata?.database}`,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Geotab connection unreachable: ${err?.message || 'Network error'}`,
      };
    }
  }

  async fetchFleetMappings(
    credentials: TelematicsCredentials
  ): Promise<{ vehicles: ProviderVehicleMapping[]; drivers: ProviderDriverMapping[] }> {
    if (!this.isConfigured(credentials)) {
      throw new Error('Geotab provider is unconfigured.');
    }

    const payload = {
      method: 'Get',
      params: {
        typeName: 'Device',
        credentials: {
          database: credentials.metadata?.database,
          userName: credentials.metadata?.userName,
          sessionId: credentials.accessToken || credentials.apiKey,
        },
      },
    };

    const response = await fetch(this.baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`Geotab Get<Device> failed: HTTP ${response.status}`);
    }

    const json = await response.json();
    if (json.error) {
      throw new Error(`Geotab API error: ${json.error?.message || 'Unknown error'}`);
    }

    const rawDevices = json?.result || [];
    const vehicles: ProviderVehicleMapping[] = rawDevices.map((d: any) => ({
      externalVehicleId: String(d.id),
      unitNumber: d.name || null,
      vin: d.vehicleIdentificationNumber || null,
      licensePlate: d.licensePlate || null,
      deviceConnectivity: 'UNKNOWN',
      lastSeenAt: null,
    }));

    return { vehicles, drivers: [] };
  }

  async fetchVehicleLocations(
    credentials: TelematicsCredentials,
    _options?: { externalVehicleIds?: string[]; cursor?: string; since?: Date }
  ): Promise<{ observations: VehicleLocationObservation[]; nextCursor?: string }> {
    if (!this.isConfigured(credentials)) {
      throw new Error('Geotab provider is unconfigured.');
    }

    const payload = {
      method: 'Get',
      params: {
        typeName: 'DeviceStatusInfo',
        credentials: {
          database: credentials.metadata?.database,
          userName: credentials.metadata?.userName,
          sessionId: credentials.accessToken || credentials.apiKey,
        },
      },
    };

    const response = await fetch(this.baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`Geotab Get<DeviceStatusInfo> failed: HTTP ${response.status}`);
    }

    const json = await response.json();
    if (json.error) {
      throw new Error(`Geotab API error: ${json.error?.message || 'Unknown error'}`);
    }

    const rawData = json?.result || [];
    const now = new Date();

    const observations: VehicleLocationObservation[] = rawData.map((d: any) => {
      const obsTime = d.dateTime ? new Date(d.dateTime) : now;
      const speed = d.speed ? d.speed * 0.621371 : 0;

      return {
        externalVehicleId: String(d.device?.id || d.id),
        latitude: d.latitude,
        longitude: d.longitude,
        speedMph: speed,
        headingDegrees: d.bearing || null,
        movementState: speed > 2 ? 'MOVING' : 'STOPPED',
        observationTime: obsTime,
        ingestedAt: now,
        dataSource: 'PROVIDER_REPORTED',
        isStale: now.getTime() - obsTime.getTime() > 30 * 60 * 1000,
        rawPayload: d,
      };
    });

    return { observations };
  }

  async fetchDriverDutyStatuses(
    _credentials: TelematicsCredentials,
    _options?: { externalDriverIds?: string[]; since?: Date }
  ): Promise<{ dutyEvents: NormalizedDriverDutyObservation[] }> {
    // Geotab HOS requires custom add-in or Get<DutyStatusLog> search
    return { dutyEvents: [] };
  }
}
