import { NextRequest, NextResponse } from "next/server";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { extractLoadFromText } from "@/lib/ai/load-extractor";
import { logAuditEvent } from "@/lib/audit/logger";
import { checkFeatureEntitlement } from "@/lib/billing/entitlements";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { z } from "zod";

export const dynamic = "force-dynamic";

const extractLoadRequestSchema = z.object({
  rawText: z
    .string()
    .min(5, "Load text is too short to extract details")
    .max(15000, "Load text exceeds the 15,000 character limit"),
});

export async function POST(req: NextRequest) {
  const rateLimitResponse = enforceRateLimit(req, {
    maxRequests: 30,
    windowMs: 60 * 1000,
    endpointName: "copilot-extract-load",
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
    const validated = extractLoadRequestSchema.parse(body);

    const result = await extractLoadFromText(validated.rawText);

    // Audit log extraction activity (pure read-only extraction, no database mutation)
    await logAuditEvent({
      organizationId: orgId,
      entityType: "LOAD",
      entityId: result.extracted.refNumber || "LOAD_EXTRACTION",
      action: "UPDATE",
      details: {
        action: "AI_LOAD_TEXT_EXTRACTION",
        provider: result.provider,
        refNumber: result.extracted.refNumber,
        confidence: result.confidence,
        missingFieldsCount: result.missingFields.length,
      },
    });

    return NextResponse.json({
      ...result,
      isSimulatedOrDeterministic: result.provider !== "GEMINI",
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
      { error: "Failed to extract load attributes from text" },
      { status: 500 }
    );
  }
}
