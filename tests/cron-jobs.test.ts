import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as emailSyncPost } from '../app/api/cron/email-sync/route';
import { POST as telematicsSyncPost } from '../app/api/cron/telematics-sync/route';
import { POST as quotaResetPost } from '../app/api/cron/quota-reset/route';
import { POST as maintenancePost } from '../app/api/cron/maintenance/route';

describe('Phase 11.4.2 — Background Job Scheduler & Cron Endpoints', () => {
  beforeEach(() => {
    process.env.CRON_SECRET = 'unit_test_cron_secret_2026';
  });

  it('should reject unauthenticated invocation of email-sync cron endpoint', async () => {
    const req = new NextRequest('http://localhost:3000/api/cron/email-sync', {
      method: 'POST',
      headers: {
        authorization: 'Bearer wrong-secret',
      },
    });

    const res = await emailSyncPost(req);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toBeDefined();
  });

  it('should successfully execute email-sync with valid CRON_SECRET', async () => {
    const req = new NextRequest('http://localhost:3000/api/cron/email-sync', {
      method: 'POST',
      headers: {
        authorization: 'Bearer unit_test_cron_secret_2026',
      },
    });

    const res = await emailSyncPost(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.job).toBe('email-sync');
    expect(data.status).toBe('COMPLETED');
    expect(typeof data.durationMs).toBe('number');
  });

  it('should successfully execute telematics-sync with valid CRON_SECRET', async () => {
    const req = new NextRequest('http://localhost:3000/api/cron/telematics-sync', {
      method: 'POST',
      headers: {
        'x-cron-secret': 'unit_test_cron_secret_2026',
      },
    });

    const res = await telematicsSyncPost(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.job).toBe('telematics-sync');
    expect(data.status).toBe('COMPLETED');
  });

  it('should execute quota-reset and return current period key', async () => {
    const req = new NextRequest('http://localhost:3000/api/cron/quota-reset', {
      method: 'POST',
      headers: {
        authorization: 'Bearer unit_test_cron_secret_2026',
      },
    });

    const res = await quotaResetPost(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.job).toBe('quota-reset');
    expect(data.currentPeriodKey).toMatch(/^\d{4}-\d{2}$/);
  });

  it('should execute maintenance job and report cleaned resources', async () => {
    const req = new NextRequest('http://localhost:3000/api/cron/maintenance', {
      method: 'POST',
      headers: {
        authorization: 'Bearer unit_test_cron_secret_2026',
      },
    });

    const res = await maintenancePost(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.job).toBe('system-maintenance');
    expect(typeof data.expiredTicketsCleaned).toBe('number');
  });
});
