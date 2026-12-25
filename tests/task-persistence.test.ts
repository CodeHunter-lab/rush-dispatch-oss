import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { GET as getTasks, POST as createTask } from "../app/api/tasks/route";
import { PUT as updateTask, DELETE as deleteTask } from "../app/api/tasks/[id]/route";
import { POST as createLoad } from "../app/api/loads/route";
import { prisma } from "../lib/prisma";

describe("Task Persistence & Multi-Tenant Isolation Tests", () => {
  let createdTaskId: string;
  let testLoadId: string;
  const testRefNumber = `TASK-LD-${Date.now()}`;
  const testTitle = `Check in with receiver at Dallas ${Date.now()}`;

  it("should create a task linked to a load via POST /api/tasks and persist to SQLite", async () => {
    // 1. Create a test load to link with
    const loadReq = new NextRequest("http://localhost:3000/api/loads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        refNumber: testRefNumber,
        brokerName: "Sam Broker",
        brokerageCompany: "Task Freight Brokers",
        originCity: "Chicago",
        originState: "IL",
        destinationCity: "Dallas",
        destinationState: "TX",
        pickupDate: "2026-10-22",
        deliveryDate: "2026-10-24",
        equipmentRequired: "DRY_VAN",
        weightLbs: 38000,
        loadedMiles: 920,
        offeredRate: 2300,
      }),
    });
    const loadRes = await createLoad(loadReq);
    expect(loadRes.status).toBe(201);
    const loadData = await loadRes.json();
    testLoadId = loadData.id;

    // 2. Create task associated with this load
    const dueAt = new Date(Date.now() + 3600000 * 3).toISOString();
    const taskPayload = {
      title: testTitle,
      description: "Verify gate code and check unloading status",
      priority: "HIGH",
      status: "PENDING",
      dueAt,
      timezone: "America/Chicago",
      relatedLoadId: testLoadId,
    };

    const req = new NextRequest("http://localhost:3000/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(taskPayload),
    });

    const res = await createTask(req);
    expect(res.status).toBe(201);

    const task = await res.json();
    expect(task.id).toBeDefined();
    expect(task.title).toBe(testTitle);
    expect(task.priority).toBe("HIGH");
    expect(task.status).toBe("PENDING");
    expect(task.relatedLoadId).toBe(testLoadId);
    expect(task.load?.refNumber).toBe(testRefNumber);
    createdTaskId = task.id;

    // Direct SQLite verification
    const inDb = await prisma.task.findUnique({
      where: { id: task.id },
      include: { load: true },
    });
    expect(inDb).not.toBeNull();
    expect(inDb?.title).toBe(testTitle);
    expect(inDb?.load?.refNumber).toBe(testRefNumber);
  });

  it("should retrieve the persisted task via GET /api/tasks (simulating browser refresh)", async () => {
    const req = new NextRequest("http://localhost:3000/api/tasks");
    const res = await getTasks(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    const tasks = Array.isArray(data) ? data : data.tasks;
    expect(Array.isArray(tasks)).toBe(true);

    const match = tasks.find((t: any) => t.id === createdTaskId);
    expect(match).toBeDefined();
    expect(match.title).toBe(testTitle);
    expect(match.priority).toBe("HIGH");
    expect(match.load?.refNumber).toBe(testRefNumber);
  });

  it("should update task status to COMPLETED and update title via PUT /api/tasks/[id]", async () => {
    const req = new NextRequest(`http://localhost:3000/api/tasks/${createdTaskId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: "COMPLETED",
        title: `${testTitle} - Verified`,
      }),
    });

    const res = await updateTask(req, { params: { id: createdTaskId } });
    expect(res.status).toBe(200);

    const updated = await res.json();
    expect(updated.status).toBe("COMPLETED");
    expect(updated.title).toBe(`${testTitle} - Verified`);

    // Direct database verification
    const inDb = await prisma.task.findUnique({ where: { id: createdTaskId } });
    expect(inDb?.status).toBe("COMPLETED");
  });

  it("should enforce multi-tenant isolation for tasks", async () => {
    // Create foreign organization
    const foreignOrg = await prisma.organization.create({
      data: {
        name: `Foreign Org ${Date.now()}`,
        slug: `foreign-org-${Date.now()}`,
      },
    });

    // Create task for foreign organization
    const foreignTask = await prisma.task.create({
      data: {
        organizationId: foreignOrg.id,
        title: "Confidential Foreign Task",
        dueAt: new Date(),
        priority: "URGENT",
      },
    });

    // Default org context must NOT see foreign task
    const req = new NextRequest("http://localhost:3000/api/tasks");
    const res = await getTasks(req);
    const data = await res.json();
    const tasks = Array.isArray(data) ? data : data.tasks;

    const leaked = tasks.find((t: any) => t.id === foreignTask.id);
    expect(leaked).toBeUndefined();

    // Default org cannot delete foreign task
    const deleteReq = new NextRequest(`http://localhost:3000/api/tasks/${foreignTask.id}`, {
      method: "DELETE",
    });
    const deleteRes = await deleteTask(deleteReq, { params: { id: foreignTask.id } });
    expect(deleteRes.status).toBe(404);
  });

  it("should cleanly delete the task via DELETE /api/tasks/[id]", async () => {
    const req = new NextRequest(`http://localhost:3000/api/tasks/${createdTaskId}`, {
      method: "DELETE",
    });

    const res = await deleteTask(req, { params: { id: createdTaskId } });
    expect(res.status).toBe(200);

    const inDb = await prisma.task.findUnique({ where: { id: createdTaskId } });
    expect(inDb).toBeNull();
  });
});
