import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { toCsv } from "@/lib/utils/csv";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const { searchParams } = new URL(req.url);
    const entityType = searchParams.get("entityType");
    const action = searchParams.get("action");
    const format = searchParams.get("format");
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "50", 10) || 50));

    const where: any = { organizationId: orgId };
    if (entityType && entityType !== "ALL") where.entityType = entityType;
    if (action && action !== "ALL") where.action = action;

    const events = await prisma.auditEvent.findMany({
      where,
      include: {
        user: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    if (format === "csv") {
      const csv = toCsv(
        ["Timestamp", "Entity Type", "Entity ID", "Action", "Actor", "Details"],
        events.map((e) => [
          e.createdAt.toISOString(),
          e.entityType,
          e.entityId,
          e.action,
          e.user?.email || "System",
          e.detailsJson || "",
        ])
      );
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="rush-audit-logs-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    return NextResponse.json(events);
  } catch (error: any) {
    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to fetch audit logs" }, { status: 500 });
  }
}
