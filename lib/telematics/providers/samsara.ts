import {
  TelematicsProvider,
  TelematicsCredentials,
  VehicleLocationObservation,
  NormalizedDriverDutyObservation,
  ProviderVehicleMapping,
  ProviderDriverMapping,
} from '../types';

/**
 * Samsara Telematics & ELD Provider Adapter
 * Implements Samsara REST API v1/v2 integration scaffold.
 *
 * Requirements:
 * - Does NOT invent fake live endpoints or credentials.
 * - Fails safely with explicit diagnostic errors if API token is missing or unauthorized.
 * - Does NOT claim connection is active without genuine provider handshake.
 */
export class SamsaraProvider implements TelematicsProvider {
  readonly name = 'SAMSARA' as const;
  readonly isSimulation = false;
  private readonly baseUrl = 'https://api.samsara.com';

  isConfigured(credentials: TelematicsCredentials): boolean {
    return Boolean(credentials.apiKey || credentials.accessToken);
  }

  async testConnection(credentials: TelematicsCredentials): Promise<{ success: boolean; message: string }> {
    if (!this.isConfigured(credentials)) {
      return {
        success: false,
        message: 'Samsara configuration incomplete: API Token or Bearer Access Token is required.',
      };
    }

    const token = credentials.apiKey || credentials.accessToken;

    try {
      const response = await fetch(`${this.baseUrl}/me`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          return {
            success: false,
            message: `Samsara authentication failed (HTTP ${response.status}): Invalid API token or insufficient permissions.`,
          };
        }
        return {
          success: false,
          message: `Samsara gateway returned error: HTTP ${response.status} ${response.statusText}`,
        };
      }

      const data = await response.json();
      return {
        success: true,
        message: `Connected to Samsara Organization: ${data?.data?.name || data?.name || 'Verified Organization'}`,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Samsara connection unreachable: ${err?.message || 'Network error'}`,
      };
    }
  }

  async fetchFleetMappings(
    credentials: TelematicsCredentials
  ): Promise<{ vehicles: ProviderVehicleMapping[]; drivers: ProviderDriverMapping[] }> {
    if (!this.isConfigured(credentials)) {
      throw new Error('Samsara provider is unconfigured. Cannot fetch fleet mappings without valid credentials.');
    }

    const token = credentials.apiKey || credentials.accessToken;
    const response = await fetch(`${this.baseUrl}/fleet/vehicles`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Samsara fetch vehicles failed: HTTP ${response.status} ${response.statusText}`);
    }

    const json = await response.json();
    const rawVehicles = json?.data || [];

    const vehicles: ProviderVehicleMapping[] = rawVehicles.map((v: any) => ({
      externalVehicleId: String(v.id),
      unitNumber: v.name || null,
      vin: v.vin || null,
      make: v.make || null,
      model: v.model || null,
      year: v.year ? parseInt(v.year, 10) : null,
      licensePlate: v.licensePlate || null,
      deviceConnectivity: 'UNKNOWN',
      lastSeenAt: null,
    }));

    return { vehicles, drivers: [] };
  }

  async fetchVehicleLocations(
    credentials: TelematicsCredentials,
    options?: { externalVehicleIds?: string[]; cursor?: string; since?: Date }
  ): Promise<{ observations: VehicleLocationObservation[]; nextCursor?: string }> {
    if (!this.isConfigured(credentials)) {
      throw new Error('Samsara provider is unconfigured. Set SAMSARA_API_KEY in environment or configure via settings.');
    }

    const token = credentials.apiKey || credentials.accessToken;
    let url = `${this.baseUrl}/fleet/vehicles/locations`;
    if (options?.cursor) {
      url += `?after=${encodeURIComponent(options.cursor)}`;
    }

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Samsara location request failed: HTTP ${response.status} ${response.statusText}`);
    }

    const json = await response.json();
    const rawData = json?.data || [];
    const now = new Date();

    const observations: VehicleLocationObservation[] = rawData.map((item: any) => {
      const loc = item.location || {};
      const obsTime = loc.time ? new Date(loc.time) : now;
      const speed = loc.speed ? loc.speed * 0.621371 : 0; // km/h to mph conversion

      return {
        externalVehicleId: String(item.id),
        latitude: loc.latitude,
        longitude: loc.longitude,
        headingDegrees: loc.heading || null,
        speedMph: speed,
        accuracyMeters: loc.accuracyMeters || null,
        movementState: speed > 2 ? 'MOVING' : 'STOPPED',
        locationDescription: loc.reverseGeo?.formattedLocation || null,
        observationTime: obsTime,
        ingestedAt: now,
        dataSource: 'PROVIDER_REPORTED',
        isStale: now.getTime() - obsTime.getTime() > 30 * 60 * 1000,
        rawPayload: item,
      };
    });

    return {
      observations,
      nextCursor: json?.pagination?.endCursor,
    };
  }

  async fetchDriverDutyStatuses(
    credentials: TelematicsCredentials,
    _options?: { externalDriverIds?: string[]; since?: Date }
  ): Promise<{ dutyEvents: NormalizedDriverDutyObservation[] }> {
    if (!this.isConfigured(credentials)) {
      throw new Error('Samsara provider is unconfigured. Cannot fetch HOS records.');
    }

    const token = credentials.apiKey || credentials.accessToken;
    const response = await fetch(`${this.baseUrl}/fleet/hos/clocks`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Samsara HOS clocks request failed: HTTP ${response.status}`);
    }

    const json = await response.json();
    const rawClocks = json?.data || [];
    const now = new Date();

    const dutyEvents: NormalizedDriverDutyObservation[] = rawClocks.map((item: any) => {
      const currentDuty = item.currentDutyStatus?.type?.toUpperCase() || 'OFF_DUTY';
      let status: NormalizedDriverDutyObservation['status'] = 'OFF_DUTY';
      if (currentDuty === 'DRIVING') status = 'DRIVING';
      else if (currentDuty === 'ON_DUTY') status = 'ON_DUTY_NOT_DRIVING';
      else if (currentDuty === 'SLEEPER_BERTH') status = 'SLEEPER_BERTH';

      return {
        externalDriverId: String(item.driver?.id || item.id),
        status,
        startTime: item.currentDutyStatus?.startTime ? new Date(item.currentDutyStatus.startTime) : now,
        dataSource: 'PROVIDER_REPORTED',
        externalEventId: item.currentDutyStatus?.id || null,
        availableDrivingMinutes: item.clocks?.drive?.driveRemainingDurationMs
          ? Math.round(item.clocks.drive.driveRemainingDurationMs / 60000)
          : null,
        availableShiftMinutes: item.clocks?.shift?.shiftRemainingDurationMs
          ? Math.round(item.clocks.shift.shiftRemainingDurationMs / 60000)
          : null,
        availableCycleMinutes: item.clocks?.cycle?.cycleRemainingDurationMs
          ? Math.round(item.clocks.cycle.cycleRemainingDurationMs / 60000)
          : null,
      };
    });

    return { dutyEvents };
  }
}
