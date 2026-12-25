import { TelematicsProvider, TelematicsProviderName } from './types';
import { MockTelematicsProvider } from './providers/mock';
import { SamsaraProvider } from './providers/samsara';
import { MotiveProvider } from './providers/motive';
import { GeotabProvider } from './providers/geotab';

const providers: Record<TelematicsProviderName, TelematicsProvider> = {
  MOCK: new MockTelematicsProvider(),
  SAMSARA: new SamsaraProvider(),
  MOTIVE: new MotiveProvider(),
  GEOTAB: new GeotabProvider(),
};

/**
 * Returns the requested telematics provider adapter
 */
export function getTelematicsProvider(name: TelematicsProviderName): TelematicsProvider {
  const provider = providers[name];
  if (!provider) {
    throw new Error(`Unsupported telematics provider: ${name}`);
  }
  return provider;
}

export * from './types';
export * from './crypto';
