import { prisma } from "../prisma";

export async function logAuditEvent(params: {
  organizationId: string;
  userId?: string;
  entityType: string;
  entityId: string;
  action: "CREATE" | "UPDATE" | "DELETE" | "ASSIGN" | "STATUS_CHANGE" | "VERIFY" | "LOGIN" | "LOGOUT";
  details?: Record<string, any>;
}) {
  try {
    let validUserId: string | null = null;
    if (params.userId) {
      const userExists = await prisma.user.findUnique({
        where: { id: params.userId },
        select: { id: true },
      });
      if (userExists) validUserId = userExists.id;
    }

    await prisma.auditEvent.create({
      data: {
        organizationId: params.organizationId,
        userId: validUserId,
        entityType: params.entityType,
        entityId: params.entityId,
        action: params.action,
        detailsJson: params.details ? JSON.stringify(params.details) : null,
      },
    });
  } catch (error) {
    console.error("Failed to write audit event:", error);
  }
}
