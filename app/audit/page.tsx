"use client";

import React, { useEffect, useState, useCallback } from "react";
import { ShieldCheck, Download, RefreshCw, Search, Filter } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";

interface AuditRecord {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  detailsJson: string | null;
  createdAt: string;
  user?: { name: string | null; email: string } | null;
}

export default function AuditLogsPage() {
  const [events, setEvents] = useState<AuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [entityFilter, setEntityFilter] = useState("ALL");
  const [actionFilter, setActionFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: "100" });
      if (entityFilter !== "ALL") params.set("entityType", entityFilter);
      if (actionFilter !== "ALL") params.set("action", actionFilter);
      const res = await fetch(`/api/audit-logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setEvents(Array.isArray(data) ? data : []);
      }
    } finally {
      setLoading(false);
    }
  }, [entityFilter, actionFilter]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const filtered = events.filter((ev) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      ev.entityType.toLowerCase().includes(q) ||
      ev.entityId.toLowerCase().includes(q) ||
      ev.action.toLowerCase().includes(q) ||
      (ev.detailsJson || "").toLowerCase().includes(q) ||
      (ev.user?.email || "").toLowerCase().includes(q)
    );
  });

  const handleExportCsv = () => {
    const params = new URLSearchParams({ format: "csv", limit: "200" });
    if (entityFilter !== "ALL") params.set("entityType", entityFilter);
    if (actionFilter !== "ALL") params.set("action", actionFilter);
    window.location.href = `/api/audit-logs?${params.toString()}`;
  };

  return (
    <div className="space-y-6 animate-fade-slide">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Security &amp; Operational Audit Trail
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Immutable Log
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Organization-scoped audit history for fleet, load, invoice, and authentication actions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchLogs}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-card hover:bg-secondary border border-border text-xs font-medium text-foreground transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary hover:opacity-90 text-white text-xs font-semibold shadow-sm transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by entity ID, actor, or details..."
            className="w-full h-8 pl-8 pr-3 rounded-md bg-background border border-border text-foreground focus:outline-none focus:border-primary"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-muted-foreground" />
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="h-8 px-2.5 rounded-md bg-background border border-border text-foreground"
          >
            <option value="ALL">All Entities</option>
            <option value="LOAD">LOAD</option>
            <option value="TRUCK">TRUCK</option>
            <option value="DRIVER">DRIVER</option>
            <option value="INVOICE">INVOICE</option>
            <option value="USER">USER</option>
          </select>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-8 px-2.5 rounded-md bg-background border border-border text-foreground"
          >
            <option value="ALL">All Actions</option>
            <option value="CREATE">CREATE</option>
            <option value="UPDATE">UPDATE</option>
            <option value="ASSIGN">ASSIGN</option>
            <option value="STATUS_CHANGE">STATUS_CHANGE</option>
            <option value="DELETE">DELETE</option>
            <option value="LOGIN">LOGIN</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 rounded bg-secondary/40 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ShieldCheck}
              title="No Audit Events Found"
              description="Audit events are automatically recorded as you create, assign, and update operational records."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-border bg-secondary/40 text-muted-foreground uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Entity</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Actor</th>
                  <th className="py-2.5 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {filtered.map((ev) => (
                  <tr key={ev.id} className="hover:bg-secondary/20 transition-colors">
                    <td className="py-2.5 px-4 text-muted-foreground whitespace-nowrap">
                      {new Date(ev.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-foreground">
                      {ev.entityType} <span className="text-muted-foreground font-normal">({ev.entityId.slice(0, 10)})</span>
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/15 text-primary border border-primary/30">
                        {ev.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-foreground">{ev.user?.email || "System"}</td>
                    <td className="py-2.5 px-4 text-muted-foreground max-w-md truncate font-mono text-[11px]">
                      {ev.detailsJson || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
