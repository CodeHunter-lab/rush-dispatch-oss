"use client";

import React, { useState, useEffect } from "react";
import {
  CheckSquare,
  Square,
  Plus,
  Clock,
  AlertCircle,
  Trash2,
  Calendar,
  CheckCircle2,
  Filter,
} from "lucide-react";
import { getTasks, addTask } from "@/lib/data/store";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { DispatchTask, TaskPriority, TaskStatus, LoadRecord } from "@/lib/types";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";

export default function TasksPage() {
  const { toast } = useToast();
  const [tasks, setTasks] = useState<DispatchTask[]>([]);
  const [loads, setLoads] = useState<LoadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("NORMAL");
  const [dueHours, setDueHours] = useState("2");
  const [relatedLoadId, setRelatedLoadId] = useState("");
  const [filter, setFilter] = useState<string>("ALL");
  const [taskToDelete, setTaskToDelete] = useState<DispatchTask | null>(null);

  const refreshTasks = async () => {
    try {
      const [tasksRes, loadsRes] = await Promise.all([
        fetch("/api/tasks"),
        fetch("/api/loads"),
      ]);

      if (tasksRes.ok) {
        const data = await tasksRes.json();
        setTasks(Array.isArray(data) ? data : data.tasks || []);
      } else {
        setTasks(getTasks());
      }

      if (loadsRes.ok) {
        const data = await loadsRes.json();
        setLoads(Array.isArray(data) ? data : data.loads || []);
      }
    } catch {
      setTasks(getTasks());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshTasks();
    const handleStorageChange = () => refreshTasks();
    window.addEventListener("rush-data-changed", handleStorageChange);
    return () => window.removeEventListener("rush-data-changed", handleStorageChange);
  }, []);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Task Title Required", "Please describe the dispatch task or check-call.");
      return;
    }

    setIsSubmitting(true);
    const hours = parseInt(dueHours, 10) || 2;
    const dueAt = new Date(Date.now() + hours * 3600000).toISOString();

    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          priority,
          status: "PENDING",
          dueAt,
          relatedLoadId: relatedLoadId || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create task");
      }

      addTask(data);
      window.dispatchEvent(new Event("rush-data-changed"));
      toast.success("Task Created", `Due in ${hours} hour${hours > 1 ? "s" : ""} (${priority} priority).`);
      setTitle("");
      setRelatedLoadId("");
      refreshTasks();
    } catch (err: any) {
      toast.error("Failed to Create Task", err?.message || "Could not save task.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleTaskStatus = async (task: DispatchTask) => {
    const newStatus: TaskStatus = task.status === "COMPLETED" ? "PENDING" : "COMPLETED";

    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update task");
      }

      const updated = tasks.map((t) => (t.id === task.id ? { ...t, status: newStatus } : t));
      localStorage.setItem("rush_tasks", JSON.stringify(updated));
      window.dispatchEvent(new Event("rush-data-changed"));
      toast.info(
        newStatus === "COMPLETED" ? "Task Marked Complete" : "Task Reopened",
        task.title
      );
      refreshTasks();
    } catch (err: any) {
      toast.error("Failed to Update Task", err?.message || "Could not update status.");
    }
  };

  const handleDeleteTask = async () => {
    if (!taskToDelete) return;
    setIsDeleting(true);

    try {
      const res = await fetch(`/api/tasks/${taskToDelete.id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to delete task");
      }

      const updated = tasks.filter((t) => t.id !== taskToDelete.id);
      localStorage.setItem("rush_tasks", JSON.stringify(updated));
      window.dispatchEvent(new Event("rush-data-changed"));
      toast.success("Task Deleted", taskToDelete.title);
      setTaskToDelete(null);
      refreshTasks();
    } catch (err: any) {
      toast.error("Failed to Delete Task", err?.message || "Could not delete task.");
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredTasks = tasks.filter((t) => {
    if (filter === "PENDING") return t.status !== "COMPLETED";
    if (filter === "COMPLETED") return t.status === "COMPLETED";
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">Follow-Ups & Dispatch Tasks</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 11
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Never miss an appointment check-call, detention time log, or broker rate confirmation follow-up.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Task Creation Card */}
        <div className="rounded-xl border border-border bg-navy-900/60 p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-primary" />
            <span>Create Follow-Up Reminder</span>
          </h3>

          <form onSubmit={handleCreateTask} className="space-y-3.5 text-xs">
            <div>
              <label className="block text-zinc-400 mb-1 font-medium">Task / Reminder Title *</label>
              <input
                type="text"
                required
                placeholder="e.g. Call broker for gate code, Check in with driver"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-zinc-400 mb-1 font-medium">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="w-full h-9 px-2.5 rounded-lg bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                >
                  <option value="LOW">Low</option>
                  <option value="NORMAL">Normal</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent Action</option>
                </select>
              </div>

              <div>
                <label className="block text-zinc-400 mb-1 font-medium">Due In</label>
                <select
                  value={dueHours}
                  onChange={(e) => setDueHours(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                >
                  <option value="1">1 Hour (Quick Call)</option>
                  <option value="2">2 Hours (Check Call)</option>
                  <option value="4">4 Hours (Transit)</option>
                  <option value="24">Tomorrow (Delivery)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-zinc-400 mb-1 font-medium">Link to Load (Optional)</label>
              <select
                value={relatedLoadId}
                onChange={(e) => setRelatedLoadId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              >
                <option value="">No Load Linked (General Task)</option>
                {loads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.refNumber} ({l.originCity}, {l.originState} → {l.destinationCity}, {l.destinationState})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              {isSubmitting && <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
              <span>{isSubmitting ? "Adding Reminder..." : "Add Reminder"}</span>
            </button>
          </form>
        </div>

        {/* Task List */}
        <div className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Active Tasks & Reminders ({filteredTasks.length})</h3>
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-muted-foreground" />
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              >
                <option value="ALL">All Tasks</option>
                <option value="PENDING">Pending Only</option>
                <option value="COMPLETED">Completed Only</option>
              </select>
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={4} />
          ) : filteredTasks.length === 0 ? (
            <div className="p-8 text-center rounded-xl border border-dashed border-border bg-navy-900/30 text-xs text-zinc-500">
              {filter === "ALL"
                ? "No follow-up tasks recorded yet. Create your first reminder above."
                : `No ${filter.toLowerCase()} tasks found.`}
            </div>
          ) : (
            <div className="border border-border rounded-xl bg-navy-900/40 divide-y divide-border/60 overflow-hidden">
              {filteredTasks.map((task) => (
                <div
                  key={task.id}
                  className={`p-3.5 flex items-center justify-between gap-3 text-xs transition-colors ${
                    task.status === "COMPLETED" ? "bg-navy-950/40 opacity-70" : "hover:bg-navy-850/40"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      onClick={() => handleToggleTaskStatus(task)}
                      aria-label="Toggle task completion"
                      className="text-zinc-400 hover:text-primary transition-colors shrink-0 cursor-pointer"
                    >
                      {task.status === "COMPLETED" ? (
                        <CheckSquare className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Square className="w-4 h-4 text-zinc-500" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-medium truncate ${
                            task.status === "COMPLETED"
                              ? "line-through text-zinc-500"
                              : "text-white"
                          }`}
                        >
                          {task.title}
                        </span>
                        {(task.load?.refNumber || task.relatedLoadRef) && (
                          <span className="px-1.5 py-0.2 rounded text-[10px] bg-primary/15 text-primary border border-primary/30 font-mono">
                            {task.load?.refNumber || task.relatedLoadRef}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-zinc-400 mt-0.5">
                        <Clock className="w-3 h-3 text-zinc-500" />
                        <span>Due: {new Date(task.dueAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                        <span>•</span>
                        <span>CT (Chicago)</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        task.priority === "URGENT"
                          ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                          : task.priority === "HIGH"
                          ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                          : "bg-navy-800 text-zinc-300 border-border"
                      }`}
                    >
                      {task.priority}
                    </span>

                    <button
                      onClick={() => setTaskToDelete(task)}
                      aria-label="Delete task"
                      className="p-1 rounded hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 transition-colors"
                      title="Delete Task"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(taskToDelete)}
        onClose={() => setTaskToDelete(null)}
        onConfirm={handleDeleteTask}
        title="Delete Reminder?"
        description={`Are you sure you want to delete task "${taskToDelete?.title}"?`}
        confirmLabel="Delete Task"
        cancelLabel="Keep Task"
        variant="danger"
        loading={isDeleting}
      />
    </div>
  );
}
