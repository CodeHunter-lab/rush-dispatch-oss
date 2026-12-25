import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim();

    if (q.length < 2) {
      return NextResponse.json({ results: [] });
    }

    const [loads, trucks, drivers, contacts, invoices] = await Promise.all([
      prisma.load.findMany({
        where: {
          organizationId: orgId,
          OR: [
            { refNumber: { contains: q } },
            { brokerageCompany: { contains: q } },
            { originCity: { contains: q } },
            { destinationCity: { contains: q } },
          ],
        },
        take: 5,
        orderBy: { createdAt: "desc" },
      }),
      prisma.truck.findMany({
        where: {
          organizationId: orgId,
          OR: [{ unitNumber: { contains: q } }, { name: { contains: q } }],
        },
        take: 5,
      }),
      prisma.driver.findMany({
        where: {
          organizationId: orgId,
          OR: [{ fullName: { contains: q } }, { homeBase: { contains: q } }],
        },
        take: 5,
      }),
      prisma.contact.findMany({
        where: {
          organizationId: orgId,
          OR: [{ name: { contains: q } }, { company: { contains: q } }],
        },
        take: 5,
      }),
      prisma.invoice.findMany({
        where: {
          organizationId: orgId,
          OR: [{ invoiceNumber: { contains: q } }, { customerName: { contains: q } }],
        },
        take: 5,
      }),
    ]);

    const results = [
      ...loads.map((l) => ({
        type: "LOAD",
        id: l.id,
        title: `Load ${l.refNumber} (${l.status})`,
        subtitle: `${l.originCity}, ${l.originState} → ${l.destinationCity}, ${l.destinationState} • ${l.brokerageCompany}`,
        href: `/loads?search=${encodeURIComponent(l.refNumber)}`,
      })),
      ...trucks.map((t) => ({
        type: "TRUCK",
        id: t.id,
        title: `Unit #${t.unitNumber} — ${t.name}`,
        subtitle: `${t.equipmentType} • ${t.status} • ${t.currentLocationCity}, ${t.currentLocationState}`,
        href: "/fleet",
      })),
      ...drivers.map((d) => ({
        type: "DRIVER",
        id: d.id,
        title: d.fullName,
        subtitle: `Driver • ${d.homeBase} • ${d.isAvailable ? "Available" : "Unavailable"}`,
        href: "/drivers",
      })),
      ...contacts.map((c) => ({
        type: "BROKER",
        id: c.id,
        title: `${c.name} (${c.company})`,
        subtitle: `${c.role}${c.email ? ` • ${c.email}` : ""}`,
        href: "/contacts",
      })),
      ...invoices.map((i) => ({
        type: "INVOICE",
        id: i.id,
        title: `Invoice #${i.invoiceNumber} (${i.status})`,
        subtitle: `${i.customerName} • $${i.amount.toLocaleString()}`,
        href: "/financials",
      })),
    ];

    return NextResponse.json({ results });
  } catch (error: any) {
    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
