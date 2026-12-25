import { prisma } from '@/lib/prisma';
import { isObservationStale } from './gps';

export type AlertType =
  | 'STALE_GPS'
  | 'LOST_CONNECTION'
  | 'HOS_WARNING'
  | 'HOS_VIOLATION'
  | 'POSSIBLE_DELAY'
  | 'ASSIGNMENT_MISMATCH'
  | 'UNMAPPED_DEVICE';

export type AlertSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type AlertStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED' | 'DISMISSED';

/**
 * Scans fleet telematics records for an organization and produces deduplicated alerts
 */
export async function evaluateFleetTelematicsAlerts(organizationId: string): Promise<{
  activeCount: number;
  newAlertsCount: number;
}> {
  let newAlertsCount = 0;

  // 1. Scan for Stale GPS on trucks marked as in-transit or dispatched
  const activeTrucks = await prisma.truck.findMany({
    where: {
      organizationId,
      status: { in: ['ASSIGNED', 'IN_TRANSIT'] },
    },
    include: {
      drivers: true,
      loads: {
        where: { status: { in: ['BOOKED', 'DISPATCHED', 'IN_TRANSIT'] } },
        take: 1,
      },
    },
  });

  for (const truck of activeTrucks) {
    if (truck.lastLocationTime && isObservationStale(truck.lastLocationTime)) {
      const title = `Stale GPS: Unit ${truck.unitNumber}`;
      const existing = await prisma.telematicsAlert.findFirst({
        where: { organizationId, truckId: truck.id, alertType: 'STALE_GPS', status: 'ACTIVE' },
      });

      if (!existing) {
        await prisma.telematicsAlert.create({
          data: {
            organizationId,
            truckId: truck.id,
            alertType: 'STALE_GPS',
            severity: 'MEDIUM',
            title,
            message: `Unit ${truck.unitNumber} last reported GPS over 30 minutes ago (${truck.lastLocationAddress || 'Unknown location'}). Check driver telematics connectivity.`,
            status: 'ACTIVE',
          },
        });
        newAlertsCount++;
      }
    }
  }

  // 2. Scan for Lost Provider Connections
  const errorConnections = await prisma.telematicsConnection.findMany({
    where: { organizationId, status: 'ERROR' },
  });

  for (const conn of errorConnections) {
    const title = `Telematics Outage: ${conn.displayName || conn.provider}`;
    const existing = await prisma.telematicsAlert.findFirst({
      where: { organizationId, connectionId: conn.id, alertType: 'LOST_CONNECTION', status: 'ACTIVE' },
    });

    if (!existing) {
      await prisma.telematicsAlert.create({
        data: {
          organizationId,
          connectionId: conn.id,
          alertType: 'LOST_CONNECTION',
          severity: 'HIGH',
          title,
          message: `Telematics connection "${conn.displayName}" encountered errors: ${conn.lastError || 'Gateway failure'}.`,
          status: 'ACTIVE',
        },
      });
      newAlertsCount++;
    }
  }

  // Count all active alerts for this organization
  const activeCount = await prisma.telematicsAlert.count({
    where: { organizationId, status: 'ACTIVE' },
  });

  return { activeCount, newAlertsCount };
}
