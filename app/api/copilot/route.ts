import { NextRequest, NextResponse } from "next/server";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { generateGeminiDispatchResponse } from "@/lib/ai/gemini";
import {
  getAuthorizedOperationalSnapshot,
  formatOperationalContextForPrompt,
  buildDeterministicOperationalReply,
  OperationalSnapshot,
} from "@/lib/ai/db-tools";
import {
  evaluateAndRankTrucksForLoad,
  formatProfitabilityForPrompt,
  buildDeterministicProfitabilityReply,
  LoadTruckMatchAnalysis,
} from "@/lib/ai/profitability";
import { logAuditEvent } from "@/lib/audit/logger";
import { checkFeatureEntitlement, incrementUsageCounter } from "@/lib/billing/entitlements";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { z } from "zod";

export const dynamic = "force-dynamic";

const copilotRequestSchema = z.object({
  prompt: z
    .string()
    .min(1, "Prompt cannot be empty")
    .max(4000, "Prompt cannot exceed 4000 characters"),
  context: z.record(z.any()).optional(),
  category: z.string().optional(),
  model: z.string().optional(),
  loadRef: z.string().optional(),
  deadheadMiles: z.number().optional(),
  includeOperationalContext: z.boolean().default(true),
});

/**
 * GET /api/copilot
 * Returns the current authorized organization's operational snapshot or specific load analysis.
 */
export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const loadRef = req.nextUrl.searchParams.get("loadRef");

    if (loadRef) {
      const matchAnalysis = await evaluateAndRankTrucksForLoad(orgId, loadRef);
      if (!matchAnalysis) {
        return NextResponse.json({ error: "Load not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true, matchAnalysis });
    }

    const snapshot = await getAuthorizedOperationalSnapshot(orgId);
    return NextResponse.json({ success: true, snapshot });
  } catch (error: any) {
    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: "Failed to retrieve operational context" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/copilot
 * Context-aware dispatch copilot generation with real authorized database records,
 * load profitability calculations, and deterministic truck matching.
 */
export async function POST(req: NextRequest) {
  // Rate limiting defense for Copilot API (30 requests/min per IP)
  const rateLimitResponse = enforceRateLimit(req, {
    maxRequests: 30,
    windowMs: 60 * 1000,
    endpointName: "copilot-api",
  });
  if (rateLimitResponse) return rateLimitResponse;

  try {
    const orgId = await getAuthorizedOrgId(req);

    const body = await req.json();
    const validated = copilotRequestSchema.parse(body);

    // Phase 9.3: AI Copilot quota check
    const entitlement = await checkFeatureEntitlement(orgId, "AI_REQUEST");
    if (!entitlement.allowed) {
      return NextResponse.json(
        { error: entitlement.reason, code: "QUOTA_EXCEEDED", limit: entitlement.limit },
        { status: 429 }
      );
    }

    // 1. Fetch authorized operational database snapshot
    const operationalSnapshot = await getAuthorizedOperationalSnapshot(orgId);
    const operationalContextString = formatOperationalContextForPrompt(operationalSnapshot);

    // 2. Detect if request pertains to a specific load
    let matchAnalysis: LoadTruckMatchAnalysis | null = null;
    let refCandidate =
      validated.loadRef ||
      validated.context?.loadReference ||
      validated.context?.refNumber;

    if (!refCandidate) {
      const match = validated.prompt.match(/\b([A-Z0-9]+-[A-Z0-9]+|[A-Z]{2,}\d+)\b/);
      if (match) refCandidate = match[1];
    }

    if (refCandidate) {
      matchAnalysis = await evaluateAndRankTrucksForLoad(orgId, refCandidate);
    }

    // 3. Build augmented context for prompt
    let contextBlocks = "";
    if (matchAnalysis) {
      contextBlocks += formatProfitabilityForPrompt(matchAnalysis) + "\n\n";
    }
    if (validated.includeOperationalContext) {
      contextBlocks += operationalContextString + "\n\n";
    }

    const augmentedPrompt = contextBlocks
      ? `${contextBlocks}[DISPATCHER REQUEST]\n${validated.prompt}`
      : validated.prompt;

    // 4. Attempt Gemini generation
    const result = await generateGeminiDispatchResponse({
      prompt: augmentedPrompt,
      context: validated.context,
      category: validated.category,
      model: validated.model,
    });

    if (result.success) {
      // Phase 9.3: Increment metered AI usage counter only on successful generation
      await incrementUsageCounter(orgId, "AI_REQUESTS", 1);

      await logAuditEvent({
        organizationId: orgId,
        entityType: "LOAD",
        entityId: refCandidate || "COPILOT_QUERY",
        action: "UPDATE",
        details: {
          category: validated.category || "GENERAL",
          model: result.model,
          promptTokens: result.usage?.promptTokens,
        },
      });

      return NextResponse.json({
        ...result,
        matchAnalysis,
        operationalSnapshot,
      });
    }

    // 5. If Gemini is not configured, provide deterministic factual database answer
    if (result.error === "PROVIDER_NOT_CONFIGURED") {
      const factualText = matchAnalysis
        ? buildDeterministicProfitabilityReply(matchAnalysis)
        : buildDeterministicOperationalReply(validated.prompt, operationalSnapshot);

      return NextResponse.json(
        {
          success: false,
          error: "PROVIDER_NOT_CONFIGURED",
          isSimulatedOrDeterministic: true,
          message: result.message,
          disclaimer: result.disclaimer,
          text: factualText,
          matchAnalysis,
          operationalSnapshot,
        },
        { status: 503 }
      );
    }

    // 6. Map other API errors
    let statusCode = 500;
    if (result.error === "RATE_LIMITED") statusCode = 429;
    if (result.error === "TIMEOUT") statusCode = 504;
    if (result.error === "INVALID_CREDENTIALS") statusCode = 502;
    if (result.error === "MODEL_NOT_FOUND") statusCode = 404;

    return NextResponse.json(
      {
        ...result,
        matchAnalysis,
        operationalSnapshot,
      },
      { status: statusCode }
    );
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
      { error: "Internal copilot service error" },
      { status: 500 }
    );
  }
}
