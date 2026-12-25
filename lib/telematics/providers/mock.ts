import {
  TelematicsProvider,
  TelematicsCredentials,
  VehicleLocationObservation,
  NormalizedDriverDutyObservation,
  ProviderVehicleMapping,
  ProviderDriverMapping,
} from '../types';

export interface MockSimulationOptions {
  includeStaleGps?: boolean;
  simulateOfflineDevice?: boolean;
  simulateSyncError?: boolean;
}

/**
 * Deterministic Mock Telematics Provider
 * Generates realistic US freight fleet telematics observations with explicit SIMULATED provenance.
 */
export class MockTelematicsProvider implements TelematicsProvider {
  readonly name = 'MOCK' as const;
  readonly isSimulation = true;

  private mockVehicles: ProviderVehicleMapping[] = [
    {
      externalVehicleId: 'mock-veh-101',
      unitNumber: 'T-101',
      vin: '1FTFW1ED4MFA00101',
      make: 'Freightliner',
      model: 'Cascadia',
      year: 2023,
      licensePlate: 'IL-TK101',
      deviceConnectivity: 'ONLINE',
      lastSeenAt: new Date(),
    },
    {
      externalVehicleId: 'mock-veh-102',
      unitNumber: 'T-102',
      vin: '1FTFW1ED4MFA00102',
      make: 'Kenworth',
      model: 'T680',
      year: 2022,
      licensePlate: 'TX-TK102',
      deviceConnectivity: 'ONLINE',
      lastSeenAt: new Date(),
    },
    {
      externalVehicleId: 'mock-veh-103',
      unitNumber: 'T-103',
      vin: '1FTFW1ED4MFA00103',
      make: 'Peterbilt',
      model: '579',
      year: 2024,
      licensePlate: 'GA-TK103',
      deviceConnectivity: 'ONLINE',
      lastSeenAt: new Date(),
    },
    {
      externalVehicleId: 'mock-veh-104',
      unitNumber: 'T-104',
      vin: '1FTFW1ED4MFA00104',
      make: 'Volvo',
      model: 'VNL 860',
      year: 2021,
      licensePlate: 'MO-TK104',
      deviceConnectivity: 'OFFLINE',
      lastSeenAt: new Date(Date.now() - 4 * 60 * 60 * 1000), // 4 hours ago
    },
  ];

  private mockDrivers: ProviderDriverMapping[] = [
    {
      externalDriverId: 'mock-drv-01',
      fullName: 'Ray Vance',
      username: 'rvance',
      email: 'ray.vance@carrier.test',
      phone: '(312) 555-0144',
      assignedVehicleId: 'mock-veh-101',
      lastSeenAt: new Date(),
    },
    {
      externalDriverId: 'mock-drv-02',
      fullName: 'Bill Miller',
      username: 'bmiller',
      email: 'bill.miller@carrier.test',
      phone: '(214) 555-0188',
      assignedVehicleId: 'mock-veh-102',
      lastSeenAt: new Date(),
    },
    {
      externalDriverId: 'mock-drv-03',
      fullName: 'Sarah Jenkins',
      username: 'sjenkins',
      email: 'sarah.jenkins@carrier.test',
      phone: '(404) 555-0177',
      assignedVehicleId: 'mock-veh-103',
      lastSeenAt: new Date(),
    },
  ];

  isConfigured(_credentials: TelematicsCredentials): boolean {
    return true; // Mock provider is always available locally
  }

  async testConnection(credentials: TelematicsCredentials): Promise<{ success: boolean; message: string }> {
    if (credentials.metadata?.simulateError) {
      return {
        success: false,
        message: 'Simulated connection failure: Mock gateway timeout (test mode)',
      };
    }
    return {
      success: true,
      message: 'Successfully connected to Local Mock Telematics Simulation Gateway',
    };
  }

  async fetchFleetMappings(
    _credentials: TelematicsCredentials
  ): Promise<{ vehicles: ProviderVehicleMapping[]; drivers: ProviderDriverMapping[] }> {
    return {
      vehicles: this.mockVehicles,
      drivers: this.mockDrivers,
    };
  }

  async fetchVehicleLocations(
    credentials: TelematicsCredentials,
    options?: { externalVehicleIds?: string[]; cursor?: string; since?: Date }
  ): Promise<{ observations: VehicleLocationObservation[]; nextCursor?: string }> {
    if (credentials.metadata?.simulateSyncError) {
      throw new Error('Simulated sync error: Provider rate limit exceeded (HTTP 429)');
    }

    const now = new Date();
    const staleTime = new Date(Date.now() - 45 * 60 * 1000); // 45 minutes stale

    const simulatedObservations: VehicleLocationObservation[] = [
      // T-101: Moving on I-80 Near Joliet, IL
      {
        externalVehicleId: 'mock-veh-101',
        latitude: 41.525,
        longitude: -88.0817,
        altitudeMeters: 180,
        headingDegrees: 270,
        speedMph: 64.5,
        accuracyMeters: 4.2,
        movementState: 'MOVING',
        engineState: 'ON',
        odometerMiles: 142850.4,
        fuelPercent: 78.5,
        locationCity: 'Joliet',
        locationState: 'IL',
        locationDescription: 'I-80 W Mile Marker 132',
        observationTime: now,
        ingestedAt: now,
        dataSource: 'SIMULATED',
        isStale: false,
      },
      // T-102: Idling at Pilot Travel Center, Dallas TX
      {
        externalVehicleId: 'mock-veh-102',
        latitude: 32.7767,
        longitude: -96.797,
        altitudeMeters: 140,
        headingDegrees: 180,
        speedMph: 0.0,
        accuracyMeters: 3.5,
        movementState: 'IDLE',
        engineState: 'IDLE',
        odometerMiles: 98410.2,
        fuelPercent: 62.0,
        locationCity: 'Dallas',
        locationState: 'TX',
        locationDescription: 'Pilot Flying J Travel Plaza',
        observationTime: now,
        ingestedAt: now,
        dataSource: 'SIMULATED',
        isStale: false,
      },
      // T-103: Stopped at Shipper Dock, Atlanta GA
      {
        externalVehicleId: 'mock-veh-103',
        latitude: 33.749,
        longitude: -84.388,
        altitudeMeters: 310,
        headingDegrees: 0,
        speedMph: 0.0,
        accuracyMeters: 5.0,
        movementState: 'STOPPED',
        engineState: 'OFF',
        odometerMiles: 215300.8,
        fuelPercent: 44.0,
        locationCity: 'Atlanta',
        locationState: 'GA',
        locationDescription: 'Shipper Dock 4B, Forest Park',
        observationTime: now,
        ingestedAt: now,
        dataSource: 'SIMULATED',
        isStale: false,
      },
      // T-104: Offline device with Stale Observation (Kansas City, MO)
      {
        externalVehicleId: 'mock-veh-104',
        latitude: 39.0997,
        longitude: -94.5786,
        altitudeMeters: 260,
        headingDegrees: 90,
        speedMph: 0.0,
        accuracyMeters: 15.0,
        movementState: 'STOPPED',
        engineState: 'OFF',
        odometerMiles: 310200.0,
        fuelPercent: 22.0,
        locationCity: 'Kansas City',
        locationState: 'MO',
        locationDescription: 'Terminal Yard East',
        observationTime: staleTime,
        ingestedAt: now,
        dataSource: 'SIMULATED',
        isStale: true,
      },
    ];

    let filtered = simulatedObservations;
    if (options?.externalVehicleIds && options.externalVehicleIds.length > 0) {
      filtered = filtered.filter((obs) => options.externalVehicleIds!.includes(obs.externalVehicleId));
    }

    return { observations: filtered };
  }

  async fetchDriverDutyStatuses(
    _credentials: TelematicsCredentials,
    _options?: { externalDriverIds?: string[]; since?: Date }
  ): Promise<{ dutyEvents: NormalizedDriverDutyObservation[] }> {
    const now = new Date();
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000);

    const dutyEvents: NormalizedDriverDutyObservation[] = [
      // Ray Vance: Driving on I-80
      {
        externalDriverId: 'mock-drv-01',
        status: 'DRIVING',
        startTime: twoHoursAgo,
        endTime: null, // Active
        locationCity: 'Joliet',
        locationState: 'IL',
        dataSource: 'SIMULATED',
        externalEventId: `mock_duty_01_${now.toISOString().substring(0, 10)}`,
        availableDrivingMinutes: 9 * 60, // 9h left of 11h
        availableShiftMinutes: 12 * 60, // 12h left of 14h
        availableCycleMinutes: 48 * 60, // 48h left of 70h
        breakRequirementMinutes: 6 * 60, // 6h until 30m break needed
        remarks: 'En route to receiver',
      },
      // Bill Miller: On Duty Not Driving (Pre-Trip in Dallas)
      {
        externalDriverId: 'mock-drv-02',
        status: 'ON_DUTY_NOT_DRIVING',
        startTime: new Date(Date.now() - 30 * 60 * 1000),
        endTime: null,
        locationCity: 'Dallas',
        locationState: 'TX',
        dataSource: 'SIMULATED',
        externalEventId: `mock_duty_02_${now.toISOString().substring(0, 10)}`,
        availableDrivingMinutes: 11 * 60,
        availableShiftMinutes: 13.5 * 60,
        availableCycleMinutes: 52 * 60,
        breakRequirementMinutes: 8 * 60,
        remarks: 'Pre-trip inspection at travel plaza',
      },
      // Sarah Jenkins: Sleeper Berth in Atlanta
      {
        externalDriverId: 'mock-drv-03',
        status: 'SLEEPER_BERTH',
        startTime: sixHoursAgo,
        endTime: null,
        locationCity: 'Atlanta',
        locationState: 'GA',
        dataSource: 'SIMULATED',
        externalEventId: `mock_duty_03_${now.toISOString().substring(0, 10)}`,
        availableDrivingMinutes: 8 * 60,
        availableShiftMinutes: 8 * 60,
        availableCycleMinutes: 34 * 60,
        breakRequirementMinutes: 8 * 60,
        remarks: 'Rest period in sleeper berth',
      },
    ];

    return { dutyEvents };
  }
}
