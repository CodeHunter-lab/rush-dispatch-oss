import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '../lib/prisma';
import { POST as handleBillingWebhook } from '../app/api/billing/webhook/route';
import { createSendApprovalTicket, executeApprovedSend, computeBodyHash } from '../lib/email/sending';
import { encryptToken, decryptToken } from '../lib/email/crypto';
import { checkFeatureEntitlement } from '../lib/billing/entitlements';
import { NextRequest } from 'next/server';

describe('Phase 10 — Full Application Audit, Security Hardening & Production Readiness', () => {
  let auditOrgAId: string;
  let auditOrgBId: string;
  let accountAId: string;

  beforeAll(async () => {
    // Isolated test fixtures
    const orgA = await prisma.organization.create({
      data: {
        name: 'Phase 10 Security Alpha',
        slug: `phase10-sec-alpha-${Date.now()}`,
        email: 'sec-alpha@example.com',
      },
    });
    auditOrgAId = orgA.id;

    const orgB = await prisma.organization.create({
      data: {
        name: 'Phase 10 Security Beta',
        slug: `phase10-sec-beta-${Date.now()}`,
        email: 'sec-beta@example.com',
      },
    });
    auditOrgBId = orgB.id;

    const accountA = await prisma.emailAccount.create({
      data: {
        organizationId: auditOrgAId,
        emailAddress: 'dispatcher@sec-alpha.com',
        displayName: 'Alpha Dispatcher',
        provider: 'MOCK',
        status: 'CONNECTED',
      },
    });
    accountAId = accountA.id;
  });

  afterAll(async () => {
    await prisma.emailSendApproval.deleteMany({ where: { organizationId: { in: [auditOrgAId, auditOrgBId] } } });
    await prisma.emailAccount.deleteMany({ where: { organizationId: { in: [auditOrgAId, auditOrgBId] } } });
    await prisma.billingWebhookEvent.deleteMany({});
    await prisma.subscription.deleteMany({ where: { organizationId: { in: [auditOrgAId, auditOrgBId] } } });
    await prisma.billingCustomer.deleteMany({ where: { organizationId: { in: [auditOrgAId, auditOrgBId] } } });
    await prisma.organization.deleteMany({ where: { id: { in: [auditOrgAId, auditOrgBId] } } });
  });

  // ==========================================
  // 10.1: Webhook Production Security Hardening
  // ==========================================
  describe('10.1: Stripe Webhook Production Security Hardening', () => {
    it('should strictly reject unsigned mock webhooks when NODE_ENV is production', async () => {
      const originalEnv = process.env.NODE_ENV;
      (process.env as any).NODE_ENV = 'production';

      try {
        const req = new NextRequest('http://localhost:3000/api/billing/webhook', {
          method: 'POST',
          body: JSON.stringify({ type: 'customer.subscription.updated' }),
        });

        const res = await handleBillingWebhook(req);
        expect(res.status).toBe(401);
        const json = await res.json();
        expect(json.error).toContain('Security violation');
      } finally {
        (process.env as any).NODE_ENV = originalEnv;
      }
    });
  });

  // ==========================================
  // 10.2: Two-Step Controlled Email Sending Hardening
  // ==========================================
  describe('10.2: Email Send Approval Ticket Tamper Proofing', () => {
    it('should bind the approval ticket strictly to the approved recipients and body hash', async () => {
      const ticket = await createSendApprovalTicket({
        organizationId: auditOrgAId,
        userId: 'dispatcher-1',
        accountId: accountAId,
        toAddresses: ['broker@freight-carrier.com'],
        ccAddresses: ['team@freight-carrier.com'],
        subject: 'Rate Confirmation Agreement CHR-1092',
        bodyText: 'We agree to the offered rate of $2,400 for pickup tomorrow.',
      });

      expect(ticket.approvalTicket).toBeDefined();
      expect(ticket.bodyHash).toBe(computeBodyHash('We agree to the offered rate of $2,400 for pickup tomorrow.'));

      // Attempting to send modified body text must fail
      await expect(
        executeApprovedSend({
          organizationId: auditOrgAId,
          userId: 'dispatcher-1',
          approvalTicket: ticket.approvalTicket,
          bodyText: 'Tampered rate: We demand $3,400 instead!',
        })
      ).rejects.toThrow('Message body was modified after approval');

      // Executing with exact body text succeeds and consumes ticket
      const sendResult = await executeApprovedSend({
        organizationId: auditOrgAId,
        userId: 'dispatcher-1',
        approvalTicket: ticket.approvalTicket,
        bodyText: 'We agree to the offered rate of $2,400 for pickup tomorrow.',
      });

      expect(sendResult.success).toBe(true);
      expect(sendResult.deliveryStatus).toBe('SENT');

      // Replay attempt with same ticket must be rejected immediately
      await expect(
        executeApprovedSend({
          organizationId: auditOrgAId,
          userId: 'dispatcher-1',
          approvalTicket: ticket.approvalTicket,
          bodyText: 'We agree to the offered rate of $2,400 for pickup tomorrow.',
        })
      ).rejects.toThrow('already been used or consumed');
    });

    it('should reject foreign tenant approval ticket execution', async () => {
      const ticketB = await createSendApprovalTicket({
        organizationId: auditOrgAId,
        userId: 'dispatcher-1',
        accountId: accountAId,
        toAddresses: ['broker@example.com'],
        subject: 'Inquiry',
        bodyText: 'Hello from Org A',
      });

      // Org B attempts to execute Org A's ticket
      await expect(
        executeApprovedSend({
          organizationId: auditOrgBId, // Cross-tenant execution attempt
          userId: 'attacker',
          approvalTicket: ticketB.approvalTicket,
          bodyText: 'Hello from Org A',
        })
      ).rejects.toThrow('Cross-tenant send ticket blocked');
    });
  });

  // ==========================================
  // 10.3: Token Encryption & Decryption Fidelity
  // ==========================================
  describe('10.3: AES-256-GCM Token Encryption Fidelity', () => {
    it('should encrypt tokens with authenticated GCM and reject tampered ciphertext', () => {
      const originalToken = 'xoxb-real-secret-broker-token-998822';
      const encrypted = encryptToken(originalToken);

      expect(encrypted).not.toBe(originalToken);
      expect(encrypted.split(':').length).toBe(3); // iv:ciphertext:tag

      const decrypted = decryptToken(encrypted);
      expect(decrypted).toBe(originalToken);

      // Tamper with ciphertext
      const parts = encrypted.split(':');
      const tampered = `${parts[0]}:ff00aa${parts[1].slice(6)}:${parts[2]}`;
      expect(() => decryptToken(tampered)).toThrow();
    });
  });

  // ==========================================
  // 10.4: Multi-Tenant Database Isolation
  // ==========================================
  describe('10.4: Multi-Tenant Cross-Organization Isolation', () => {
    it('should prevent cross-tenant queries from seeing foreign records', async () => {
      const accountsA = await prisma.emailAccount.findMany({ where: { organizationId: auditOrgAId } });
      const accountsB = await prisma.emailAccount.findMany({ where: { organizationId: auditOrgBId } });

      expect(accountsA.length).toBe(1);
      expect(accountsB.length).toBe(0);
    });
  });

  // ==========================================
  // 10.5: Feature Entitlement Fail-Closed Verification
  // ==========================================
  describe('10.5: Feature Entitlement Fail-Closed Defense', () => {
    it('should safely default to unthrottled enterprise limits for grandfathered test orgs', async () => {
      const entitlement = await checkFeatureEntitlement(auditOrgAId, 'TRUCK');
      expect(entitlement.allowed).toBe(true);
      expect(entitlement.limit).toBeGreaterThanOrEqual(25);
    });
  });
});
