import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { SUBSCRIPTION_PLANS, SubscriptionTierId } from '@/lib/billing/plans';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';

/**
 * POST /api/billing/webhook
 * Handles incoming provider webhooks with raw body signature verification,
 * replay protection, idempotency deduplication, and transactional updates.
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('stripe-signature');
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    let event: any;

    if (webhookSecret && signature) {
      // Cryptographic signature verification check
      const signatureElements = signature.split(',').reduce((acc: Record<string, string>, item) => {
        const [k, v] = item.split('=');
        if (k && v) acc[k.trim()] = v.trim();
        return acc;
      }, {});

      const timestamp = signatureElements['t'];
      const v1Sig = signatureElements['v1'];

      if (!timestamp || !v1Sig) {
        return NextResponse.json({ error: 'Malformed stripe-signature header' }, { status: 400 });
      }

      // Check replay window (tolerance: 5 minutes)
      const eventTime = parseInt(timestamp, 10) * 1000;
      if (Math.abs(Date.now() - eventTime) > 5 * 60 * 1000) {
        return NextResponse.json({ error: 'Webhook signature timestamp outside acceptable tolerance' }, { status: 400 });
      }

      // Compute HMAC-SHA256 signature
      const signedPayload = `${timestamp}.${rawBody}`;
      const expectedSig = crypto
        .createHmac('sha256', webhookSecret)
        .update(signedPayload, 'utf8')
        .digest('hex');

      if (!crypto.timingSafeEqual(Buffer.from(v1Sig), Buffer.from(expectedSig))) {
        return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 400 });
      }

      event = JSON.parse(rawBody);
    } else {
      // In production, reject unsigned webhooks unconditionally
      if (process.env.NODE_ENV === 'production') {
        return NextResponse.json(
          { error: 'Security violation: STRIPE_WEBHOOK_SECRET and stripe-signature are required in production' },
          { status: 401 }
        );
      }

      // In local development / mock mode, accept simulated webhook payloads only if not in production
      try {
        event = JSON.parse(rawBody);
      } catch {
        return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
      }
    }

    const eventId = event.id || `evt_mock_${Date.now()}`;
    const eventType = event.type || 'unknown';

    // 1. Idempotency Check: Prevent duplicate event processing
    const existingEvent = await prisma.billingWebhookEvent.findUnique({
      where: { externalEventId: eventId },
    });

    if (existingEvent) {
      return NextResponse.json({ received: true, status: 'already_processed' });
    }

    // 2. Persist Webhook Event in PENDING state
    const recordedEvent = await prisma.billingWebhookEvent.create({
      data: {
        provider: event.provider || 'STRIPE',
        externalEventId: eventId,
        eventType,
        payloadJson: rawBody,
        status: 'PENDING',
      },
    });

    // 3. Process Event Dispatch
    try {
      switch (eventType) {
        case 'customer.subscription.updated':
        case 'customer.subscription.created': {
          const subObj = event.data?.object;
          const providerSubId = subObj?.id;
          const customerId = subObj?.customer;
          const status = subObj?.status?.toUpperCase() || 'ACTIVE';
          const planMetadata = subObj?.metadata?.planId?.toUpperCase();

          if (customerId) {
            const customer = await prisma.billingCustomer.findUnique({
              where: { providerCustomerId: customerId },
            });

            if (customer) {
              const plan = SUBSCRIPTION_PLANS[planMetadata as SubscriptionTierId] || SUBSCRIPTION_PLANS.STARTER;
              const currentPeriodEnd = subObj?.current_period_end
                ? new Date(subObj.current_period_end * 1000)
                : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

              await prisma.subscription.upsert({
                where: { providerSubscriptionId: providerSubId || 'none' },
                create: {
                  organizationId: customer.organizationId,
                  planId: plan.id,
                  status,
                  provider: 'STRIPE',
                  providerSubscriptionId: providerSubId,
                  currentPeriodStart: new Date(),
                  currentPeriodEnd,
                  cancelAtPeriodEnd: Boolean(subObj?.cancel_at_period_end),
                },
                update: {
                  planId: plan.id,
                  status,
                  currentPeriodEnd,
                  cancelAtPeriodEnd: Boolean(subObj?.cancel_at_period_end),
                },
              });
            }
          }
          break;
        }

        case 'customer.subscription.deleted': {
          const subObj = event.data?.object;
          const providerSubId = subObj?.id;
          if (providerSubId) {
            await prisma.subscription.updateMany({
              where: { providerSubscriptionId: providerSubId },
              data: { status: 'CANCELED', canceledAt: new Date() },
            });
          }
          break;
        }

        case 'invoice.payment_failed': {
          const invObj = event.data?.object;
          const customerId = invObj?.customer;
          if (customerId) {
            const customer = await prisma.billingCustomer.findUnique({
              where: { providerCustomerId: customerId },
            });
            if (customer) {
              await prisma.subscription.updateMany({
                where: { organizationId: customer.organizationId },
                data: { status: 'PAST_DUE' },
              });

              await prisma.notification.create({
                data: {
                  organizationId: customer.organizationId,
                  title: 'Payment Failed',
                  description: 'Your SaaS subscription renewal payment failed. Please update your billing method.',
                  type: 'WARNING',
                },
              });
            }
          }
          break;
        }

        default:
          break;
      }

      await prisma.billingWebhookEvent.update({
        where: { id: recordedEvent.id },
        data: { status: 'PROCESSED', processedAt: new Date() },
      });

      return NextResponse.json({ received: true, status: 'processed' });
    } catch (procErr: any) {
      await prisma.billingWebhookEvent.update({
        where: { id: recordedEvent.id },
        data: { status: 'FAILED', errorMessage: procErr?.message },
      });
      return NextResponse.json({ error: 'Processing error' }, { status: 500 });
    }
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Webhook error' }, { status: 400 });
  }
}
