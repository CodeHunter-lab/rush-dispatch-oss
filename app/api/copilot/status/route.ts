import { NextRequest, NextResponse } from "next/server";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { getGeminiProviderStatus } from "@/lib/ai/gemini";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    // Multi-tenant organization verification
    await getAuthorizedOrgId(req);

    const status = getGeminiProviderStatus();
    return NextResponse.json(status);
  } catch (error: any) {
    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: "Failed to determine AI provider status" },
      { status: 500 }
    );
  }
}
