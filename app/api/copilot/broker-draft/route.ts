import { NextRequest, NextResponse } from "next/server";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { generateGeminiDispatchResponse } from "@/lib/ai/gemini";
import {
  BrokerCommWorkflowId,
  getAuthorizedBrokerCommContext,
  generateDeterministicBrokerDraft,
  buildBrokerCommGeminiPrompt,
  calculateCounteroffer,
  CounterofferAnalysis,
} from "@/lib/ai/broker-comm";
import { logAuditEvent } from "@/lib/audit/logger";
import { checkFeatureEntitlement } from "@/lib/billing/entitlements";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { z } from "zod";

export const dynamic = "force-dynamic";

const brokerDraftRequestSchema = z.object({
  workflowId: z.enum([
    "initial_inquiry",
    "rate_negotiation",
    "pickup_confirmation",
    "check_call",
    "delay_notice",
    "detention_request",
    "delivery_confirmation",
    "pod_followup",
    "payment_followup",
    "broker_relationship",
  ]),
  loadId: z.string().optional(),
  loadRef: z.string().optional(),
  contactId: z.string().optional(),
  deadheadMiles: z.number().optional(),
  currentLocation: z.string().optional(),
  updatedEta: z.string().optional(),
  delayReason: z.string().optional(),
  detentionHours: z.number().optional(),
  hourlyDetentionRate: z.number().optional(),
  invoiceNumber: z.string().optional(),
  invoiceAmount: z.number().optional(),
  targetMarginPercent: z.number().optional(),
  counterRate: z.number().optional(),
  customNotes: z.string().optional(),
  model: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const rateLimitResponse = enforceRateLimit(req, {
    maxRequests: 30,
    windowMs: 60 * 1000,
    endpointName: "copilot-broker-draft",
  });
  if (rateLimitResponse) return rateLimitResponse;

  try {
    const orgId = await getAuthorizedOrgId(req);
    const entitlement = await checkFeatureEntitlement(orgId, "AI_REQUEST");
    if (!entitlement.allowed) {
      return NextResponse.json(
        { error: entitlement.reason, code: "QUOTA_EXCEEDED", limit: entitlement.limit },
        { status: 429 }
      );
    }

    const body = await req.json();
    const validated = brokerDraftRequestSchema.parse(body);

    // 1. Fetch authorized database context
    const context = await getAuthorizedBrokerCommContext(orgId, validated);

    // 2. Perform deterministic counteroffer analysis if load or negotiation is involved
    let counterAnalysis: CounterofferAnalysis | undefined;
    if (validated.workflowId === "rate_negotiation" || context.offeredRate > 0) {
      counterAnalysis = calculateCounteroffer({
        offeredRate: context.offeredRate,
        loadedMiles: context.loadedMiles > 0 ? context.loadedMiles : 600,
        deadheadMiles: context.deadheadMiles,
        targetMarginPercent: validated.targetMarginPercent ?? context.targetMarginPercent,
      });
    }

    // 3. Attempt Gemini generation with anti-injection and strict placeholder rules
    const geminiPrompt = buildBrokerCommGeminiPrompt(validated.workflowId, context, counterAnalysis);
    const geminiResult = await generateGeminiDispatchResponse({
      prompt: geminiPrompt,
      category: `BROKER_COMM_${validated.workflowId.toUpperCase()}`,
      model: validated.model,
    });

    let finalText: string;
    let providerUsed: "GEMINI" | "DETERMINISTIC";

    if (geminiResult.success && geminiResult.text) {
      finalText = geminiResult.text.trim();
      providerUsed = "GEMINI";
    } else {
      // Deterministic expert template fallback
      finalText = generateDeterministicBrokerDraft(validated.workflowId, context, counterAnalysis);
      providerUsed = "DETERMINISTIC";
    }

    // 4. Log audit event
    await logAuditEvent({
      organizationId: orgId,
      entityType: "COMMUNICATION",
      entityId: context.refNumber || "DRAFT",
      action: "CREATE",
      details: {
        workflowId: validated.workflowId,
        provider: providerUsed,
        loadRef: context.refNumber,
        contactId: context.contactId,
      },
    });

    return NextResponse.json({
      success: true,
      text: finalText,
      workflowId: validated.workflowId,
      provider: providerUsed,
      isSimulatedOrDeterministic: providerUsed === "DETERMINISTIC",
      requiresHumanApproval: true,
      disclaimer: geminiResult.disclaimer,
      context,
      counterAnalysis,
    });
  } catch (error: any) {
    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.errors[0]?.message },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: "Failed to generate broker communication draft" },
      { status: 500 }
    );
  }
}
