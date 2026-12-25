import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const task = await prisma.task.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: { load: true, truck: true },
    });
    if (!task) return NextResponse.json({ error: "Task not found" }, { status: 404 });
    return NextResponse.json(task);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch task" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();

    const existing = await prisma.task.findFirst({
      where: { id: params.id, organizationId: orgId },
    });
    if (!existing) return NextResponse.json({ error: "Task not found" }, { status: 404 });

    const updated = await prisma.task.update({
      where: { id: params.id },
      data: {
        title: body.title ?? existing.title,
        description: body.description ?? existing.description,
        priority: body.priority ?? existing.priority,
        status: body.status ?? existing.status,
        dueAt: body.dueAt ? new Date(body.dueAt) : existing.dueAt,
        relatedLoadId: body.relatedLoadId !== undefined ? body.relatedLoadId : existing.relatedLoadId,
        relatedTruckId: body.relatedTruckId !== undefined ? body.relatedTruckId : existing.relatedTruckId,
      },
      include: { load: true, truck: true },
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: "Failed to update task" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const existing = await prisma.task.findFirst({
      where: { id: params.id, organizationId: orgId },
    });
    if (!existing) return NextResponse.json({ error: "Task not found" }, { status: 404 });

    await prisma.task.delete({ where: { id: params.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "Failed to delete task" }, { status: 500 });
  }
}
