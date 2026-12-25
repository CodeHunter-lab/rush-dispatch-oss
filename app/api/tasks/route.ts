import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";
import { z } from "zod";

export const dynamic = "force-dynamic";

const createTaskSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  priority: z.string().default("NORMAL"),
  status: z.string().default("PENDING"),
  dueAt: z.string().optional(),
  timezone: z.string().default("America/Chicago"),
  relatedLoadId: z.string().optional().nullable(),
  relatedTruckId: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const tasks = await prisma.task.findMany({
      where: { organizationId: orgId },
      include: { load: true, truck: true },
      orderBy: { dueAt: "asc" },
    });
    return NextResponse.json(tasks);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch tasks" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();
    const validated = createTaskSchema.parse(body);

    const dueAt = validated.dueAt ? new Date(validated.dueAt) : new Date(Date.now() + 3600000 * 2);

    const task = await prisma.task.create({
      data: {
        organizationId: orgId,
        title: validated.title,
        description: validated.description,
        priority: validated.priority,
        status: validated.status,
        dueAt,
        timezone: validated.timezone,
        relatedLoadId: validated.relatedLoadId || null,
        relatedTruckId: validated.relatedTruckId || null,
      },
      include: { load: true, truck: true },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "TASK",
      entityId: task.id,
      action: "CREATE",
      details: { title: task.title, priority: task.priority },
    });

    return NextResponse.json(task, { status: 201 });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to create task" }, { status: 500 });
  }
}
