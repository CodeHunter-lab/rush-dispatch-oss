import {
  TelematicsProvider,
  TelematicsCredentials,
  VehicleLocationObservation,
  NormalizedDriverDutyObservation,
  ProviderVehicleMapping,
  ProviderDriverMapping,
} from '../types';

/**
 * Motive (formerly KeepTruckin) Telematics & ELD Provider Adapter
 * Implements Motive API v1 integration scaffold.
 *
 * Requirements:
 * - Fails safely with explicit diagnostic errors if API key is missing or unauthorized.
 * - Does NOT claim connection is active without genuine provider handshake.
 */
export class MotiveProvider implements TelematicsProvider {
  readonly name = 'MOTIVE' as const;
  readonly isSimulation = false;
  private readonly baseUrl = 'https://api.keeptruckin.com/v1';

  isConfigured(credentials: TelematicsCredentials): boolean {
    return Boolean(credentials.apiKey || credentials.accessToken);
  }

  async testConnection(credentials: TelematicsCredentials): Promise<{ success: boolean; message: string }> {
    if (!this.isConfigured(credentials)) {
      return {
        success: false,
        message: 'Motive configuration incomplete: API Key or Access Token is required.',
      };
    }

    const key = credentials.apiKey || credentials.accessToken;

    try {
      const response = await fetch(`${this.baseUrl}/company`, {
        method: 'GET',
        headers: {
          'X-Api-Key': key!,
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          return {
            success: false,
            message: `Motive authentication failed (HTTP ${response.status}): Invalid API Key.`,
          };
        }
        return {
          success: false,
          message: `Motive gateway returned error: HTTP ${response.status} ${response.statusText}`,
        };
      }

      const data = await response.json();
      return {
        success: true,
        message: `Connected to Motive Company: ${data?.company?.name || 'Verified Carrier Account'}`,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Motive connection unreachable: ${err?.message || 'Network error'}`,
      };
    }
  }

  async fetchFleetMappings(
    credentials: TelematicsCredentials
  ): Promise<{ vehicles: ProviderVehicleMapping[]; drivers: ProviderDriverMapping[] }> {
    if (!this.isConfigured(credentials)) {
      throw new Error('Motive provider is unconfigured.');
    }

    const key = credentials.apiKey || credentials.accessToken;
    const response = await fetch(`${this.baseUrl}/vehicles`, {
      headers: { 'X-Api-Key': key!, Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`Motive fetch vehicles failed: HTTP ${response.status}`);
    }

    const json = await response.json();
    const rawVehicles = json?.vehicles || [];

    const vehicles: ProviderVehicleMapping[] = rawVehicles.map((item: any) => {
      const v = item.vehicle || item;
      return {
        externalVehicleId: String(v.id),
        unitNumber: v.number || null,
        vin: v.vin || null,
        make: v.make || null,
        model: v.model || null,
        year: v.year ? parseInt(v.year, 10) : null,
        licensePlate: v.license_plate || null,
        deviceConnectivity: 'UNKNOWN',
        lastSeenAt: null,
      };
    });

    return { vehicles, drivers: [] };
  }

  async fetchVehicleLocations(
    credentials: TelematicsCredentials,
    _options?: { externalVehicleIds?: string[]; cursor?: string; since?: Date }
  ): Promise<{ observations: VehicleLocationObservation[]; nextCursor?: string }> {
    if (!this.isConfigured(credentials)) {
      throw new Error('Motive provider is unconfigured. Set MOTIVE_API_KEY in environment or configure in settings.');
    }

    const key = credentials.apiKey || credentials.accessToken;
    const response = await fetch(`${this.baseUrl}/vehicle_locations`, {
      headers: { 'X-Api-Key': key!, Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`Motive vehicle locations failed: HTTP ${response.status}`);
    }

    const json = await response.json();
    const rawData = json?.vehicle_locations || [];
    const now = new Date();

    const observations: VehicleLocationObservation[] = rawData.map((item: any) => {
      const loc = item.vehicle_location || item;
      const obsTime = loc.located_at ? new Date(loc.located_at) : now;
      const speed = loc.speed ? parseFloat(loc.speed) : 0;

      return {
        externalVehicleId: String(loc.vehicle_id),
        latitude: parseFloat(loc.lat),
        longitude: parseFloat(loc.lon),
        headingDegrees: loc.bearing ? parseFloat(loc.bearing) : null,
        speedMph: speed,
        movementState: speed > 2 ? 'MOVING' : 'STOPPED',
        locationDescription: loc.description || null,
        observationTime: obsTime,
        ingestedAt: now,
        dataSource: 'PROVIDER_REPORTED',
        isStale: now.getTime() - obsTime.getTime() > 30 * 60 * 1000,
        rawPayload: item,
      };
    });

    return { observations };
  }

  async fetchDriverDutyStatuses(
    credentials: TelematicsCredentials,
    _options?: { externalDriverIds?: string[]; since?: Date }
  ): Promise<{ dutyEvents: NormalizedDriverDutyObservation[] }> {
    if (!this.isConfigured(credentials)) {
      throw new Error('Motive provider is unconfigured.');
    }

    const key = credentials.apiKey || credentials.accessToken;
    const response = await fetch(`${this.baseUrl}/hos/clocks`, {
      headers: { 'X-Api-Key': key!, Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`Motive HOS clocks request failed: HTTP ${response.status}`);
    }

    const json = await response.json();
    const rawClocks = json?.clocks || [];
    const now = new Date();

    const dutyEvents: NormalizedDriverDutyObservation[] = rawClocks.map((item: any) => {
      const c = item.clock || item;
      const statusRaw = c.current_duty_status || 'off_duty';
      let status: NormalizedDriverDutyObservation['status'] = 'OFF_DUTY';
      if (statusRaw === 'driving') status = 'DRIVING';
      else if (statusRaw === 'on_duty') status = 'ON_DUTY_NOT_DRIVING';
      else if (statusRaw === 'sleeper_berth') status = 'SLEEPER_BERTH';

      return {
        externalDriverId: String(c.user_id || c.driver_id),
        status,
        startTime: c.duty_status_started_at ? new Date(c.duty_status_started_at) : now,
        dataSource: 'PROVIDER_REPORTED',
        externalEventId: c.id ? String(c.id) : null,
        availableDrivingMinutes: c.driving_time_remaining_minutes || null,
        availableShiftMinutes: c.shift_time_remaining_minutes || null,
        availableCycleMinutes: c.cycle_time_remaining_minutes || null,
      };
    });

    return { dutyEvents };
  }
}
