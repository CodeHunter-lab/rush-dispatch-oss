"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  Truck,
  ClipboardList,
  AlertTriangle,
  Clock,
  DollarSign,
  TrendingUp,
  ArrowRight,
  Plus,
  CheckCircle2,
  RefreshCw,
  HelpCircle,
  Users,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Activity,
  BarChart3,
  Receipt,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
} from "recharts";
import { MetricCard } from "@/components/ui/MetricCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatCurrency, formatMiles } from "@/lib/utils";

type WidgetId = "kpis" | "charts" | "fleet_drivers" | "active_loads" | "tasks_activity";

interface WidgetConfig {
  id: WidgetId;
  label: string;
  visible: boolean;
}

const DEFAULT_WIDGETS: WidgetConfig[] = [
  { id: "kpis", label: "Operational KPIs", visible: true },
  { id: "charts", label: "Revenue & Shipment Breakdown", visible: true },
  { id: "fleet_drivers", label: "Fleet Utilization & Driver Availability", visible: true },
  { id: "active_loads", label: "Active & Pending Loads", visible: true },
  { id: "tasks_activity", label: "Pending Tasks & Recent Activity", visible: true },
];

const WIDGET_STORAGE_KEY = "rush_dashboard_widgets_v1";

export default function DashboardPage() {
  const [trucks, setTrucks] = useState<any[]>([]);
  const [loads, setLoads] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [dateRange, setDateRange] = useState<"ALL" | "7D" | "30D" | "90D">("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Customizable widget arrangement
  const [widgets, setWidgets] = useState<WidgetConfig[]>(DEFAULT_WIDGETS);
  const [customizing, setCustomizing] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(WIDGET_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length === DEFAULT_WIDGETS.length) {
          setWidgets(parsed);
        }
      }
    } catch {
      // Ignore invalid localStorage
    }
  }, []);

  const saveWidgets = (next: WidgetConfig[]) => {
    setWidgets(next);
    try {
      localStorage.setItem(WIDGET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const toggleWidget = (id: WidgetId) => {
    saveWidgets(widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)));
  };

  const moveWidget = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= widgets.length) return;
    const copy = [...widgets];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    saveWidgets(copy);
  };

  const fetchDashboardData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    setError(null);
    try {
      const [tRes, lRes, dRes, tkRes, aRes, iRes] = await Promise.all([
        fetch("/api/trucks"),
        fetch("/api/loads"),
        fetch("/api/drivers"),
        fetch("/api/tasks"),
        fetch("/api/analytics"),
        fetch("/api/financials/invoices"),
      ]);

      if (!tRes.ok || !lRes.ok) {
        throw new Error("Unable to load core fleet or load records from database.");
      }

      const [tData, lData, dData, tkData, aData, iData] = await Promise.all([
        tRes.json(),
        lRes.json(),
        dRes.ok ? dRes.json() : [],
        tkRes.ok ? tkRes.json() : [],
        aRes.ok ? aRes.json() : null,
        iRes.ok ? iRes.json() : [],
      ]);

      setTrucks(Array.isArray(tData) ? tData : []);
      setLoads(Array.isArray(lData) ? lData : []);
      setDrivers(Array.isArray(dData) ? dData : []);
      setTasks(Array.isArray(tkData) ? tkData : []);
      setAnalytics(aData);
      setInvoices(Array.isArray(iData) ? iData : []);
    } catch (err: any) {
      setError(err?.message || "Failed to load dashboard data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
    const onDataChanged = () => fetchDashboardData();
    window.addEventListener("rush-data-changed", onDataChanged);
    return () => window.removeEventListener("rush-data-changed", onDataChanged);
  }, [fetchDashboardData]);

  // Apply date and status filters to loads
  const filteredLoads = useMemo(() => {
    const now = Date.now();
    const cutoffMs =
      dateRange === "7D"
        ? 7 * 86400000
        : dateRange === "30D"
        ? 30 * 86400000
        : dateRange === "90D"
        ? 90 * 86400000
        : null;

    return loads.filter((l) => {
      if (statusFilter !== "ALL" && l.status !== statusFilter) return false;
      if (cutoffMs) {
        const created = new Date(l.createdAt || l.pickupDate).getTime();
        if (Number.isFinite(created) && now - created > cutoffMs) return false;
      }
      return true;
    });
  }, [loads, dateRange, statusFilter]);

  // Derived real metrics
  const availableTrucks = useMemo(
    () => trucks.filter((t) => t.status === "AVAILABLE").length,
    [trucks]
  );
  const activeTrucks = useMemo(
    () => trucks.filter((t) => t.status === "DISPATCHED" || t.status === "IN_TRANSIT" || t.status === "RESERVED").length,
    [trucks]
  );
  const utilizationPct = trucks.length > 0 ? Math.round((activeTrucks / trucks.length) * 100) : 0;

  const activeLoads = useMemo(
    () =>
      filteredLoads.filter((l) =>
        ["UNDER_REVIEW", "BOOKED", "DISPATCHED", "IN_TRANSIT"].includes(l.status)
      ),
    [filteredLoads]
  );

  const bookedRevenue = useMemo(
    () =>
      filteredLoads
        .filter((l) => ["BOOKED", "DISPATCHED", "IN_TRANSIT", "DELIVERED", "INVOICED", "PAID"].includes(l.status))
        .reduce((sum, l) => sum + (l.finalRate || l.offeredRate || 0), 0),
    [filteredLoads]
  );

  const totalLoadedMiles = useMemo(
    () => filteredLoads.reduce((sum, l) => sum + (l.loadedMiles || 0), 0),
    [filteredLoads]
  );
  const avgRpm = totalLoadedMiles > 0 ? bookedRevenue / totalLoadedMiles : 0;

  const unpaidInvoices = useMemo(
    () => invoices.filter((inv) => inv.status !== "PAID" && inv.status !== "CANCELLED"),
    [invoices]
  );
  const unpaidTotal = useMemo(
    () => unpaidInvoices.reduce((sum, inv) => sum + (inv.amount || 0), 0),
    [unpaidInvoices]
  );

  const availableDrivers = useMemo(
    () => drivers.filter((d) => d.isAvailable),
    [drivers]
  );

  const pendingTasks = useMemo(
    () => tasks.filter((t) => t.status !== "COMPLETED" && t.status !== "CANCELLED"),
    [tasks]
  );

  // Chart Data: Shipment Status Breakdown
  const statusChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredLoads.forEach((l) => {
      counts[l.status] = (counts[l.status] || 0) + 1;
    });
    return Object.entries(counts).map(([status, count]) => ({
      status: status.replace(/_/g, " "),
      count,
    }));
  }, [filteredLoads]);

  // Chart Data: Revenue & Margin by Load (chronological up to 8 most recent booked/completed loads)
  const revenueTrendData = useMemo(() => {
    return filteredLoads
      .filter((l) => (l.finalRate || l.offeredRate || 0) > 0)
      .slice(0, 8)
      .reverse()
      .map((l) => {
        const rev = Number(l.finalRate || l.offeredRate || 0);
        const estCost = Math.round((l.loadedMiles || 0) * 1.65); // Baseline operational cost estimate
        return {
          ref: l.refNumber,
          revenue: rev,
          estCost,
          margin: rev - estCost,
        };
      });
  }, [filteredLoads]);

  // Recent Activity derived from real load status & invoice timestamps
  const recentActivity = useMemo(() => {
    const events: Array<{ id: string; title: string; subtitle: string; time: string; tone: string }> = [];
    loads.slice(0, 5).forEach((l) => {
      events.push({
        id: `load-${l.id}`,
        title: `Load ${l.refNumber} — ${l.status.replace(/_/g, " ")}`,
        subtitle: `${l.originCity}, ${l.originState} → ${l.destinationCity}, ${l.destinationState} (${formatCurrency(l.finalRate || l.offeredRate || 0)})`,
        time: new Date(l.updatedAt || l.createdAt).toLocaleDateString(),
        tone: l.status === "PAID" || l.status === "DELIVERED" ? "text-emerald-400" : "text-primary",
      });
    });
    invoices.slice(0, 3).forEach((inv) => {
      events.push({
        id: `inv-${inv.id}`,
        title: `Invoice #${inv.invoiceNumber} — ${inv.status}`,
        subtitle: `${inv.customerName} • ${formatCurrency(inv.amount)}`,
        time: new Date(inv.updatedAt || inv.createdAt).toLocaleDateString(),
        tone: inv.status === "PAID" ? "text-emerald-400" : "text-amber-400",
      });
    });
    return events.slice(0, 6);
  }, [loads, invoices]);

  const isBrandNewAccount = !loading && trucks.length === 0 && loads.length === 0;

  return (
    <div className="space-y-6 animate-fade-slide">
      {/* Top Banner: Dispatcher Operational Status */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Executive Dispatch Console
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              Live DB Scoped
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Real-time fleet utilization, broker load pipeline, trip profitability, and pending alerts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fetchDashboardData(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-card hover:bg-secondary border border-border text-foreground text-xs font-medium transition-colors"
            title="Refresh dashboard records"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => setCustomizing((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              customizing
                ? "bg-primary/15 border-primary text-primary"
                : "bg-card hover:bg-secondary border-border text-foreground"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Customize Widgets</span>
          </button>

          <Link
            href="/loads"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-sm transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Intake Load</span>
          </Link>
          <Link
            href="/fleet"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-card hover:bg-secondary border border-border text-foreground text-xs font-semibold transition-colors"
          >
            <Truck className="w-3.5 h-3.5 text-primary" />
            <span>Add Truck</span>
          </Link>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/70 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-muted-foreground">Date Range:</span>
          {(["ALL", "7D", "30D", "90D"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setDateRange(r)}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                dateRange === r
                  ? "bg-primary text-primary-foreground font-semibold"
                  : "bg-secondary/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              {r === "ALL" ? "All Time" : `Last ${r}`}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="dash-status-filter" className="font-semibold text-muted-foreground">
            Load Status:
          </label>
          <select
            id="dash-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-8 px-2.5 rounded-md bg-background border border-border text-foreground text-xs focus:outline-none focus:border-primary"
          >
            <option value="ALL">All Statuses</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="BOOKED">Booked</option>
            <option value="DISPATCHED">Dispatched</option>
            <option value="IN_TRANSIT">In Transit</option>
            <option value="DELIVERED">Delivered</option>
            <option value="INVOICED">Invoiced</option>
            <option value="PAID">Paid</option>
          </select>
        </div>
      </div>

      {/* Widget Customization Panel */}
      {customizing && (
        <div className="rounded-xl border border-primary/40 bg-primary/5 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-foreground">
              Customize Dashboard Widget Visibility &amp; Order
            </span>
            <button
              type="button"
              onClick={() => saveWidgets(DEFAULT_WIDGETS)}
              className="text-xs text-primary hover:underline font-medium"
            >
              Reset Default Layout
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {widgets.map((w, idx) => (
              <div
                key={w.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border bg-card text-xs"
              >
                <button
                  type="button"
                  onClick={() => toggleWidget(w.id)}
                  className="flex items-center gap-1.5 text-left truncate font-medium text-foreground"
                >
                  {w.visible ? (
                    <Eye className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  )}
                  <span className="truncate">{w.label}</span>
                </button>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => moveWidget(idx, -1)}
                    disabled={idx === 0}
                    className="p-1 rounded hover:bg-secondary disabled:opacity-30"
                    title="Move earlier"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveWidget(idx, 1)}
                    disabled={idx === widgets.length - 1}
                    className="p-1 rounded hover:bg-secondary disabled:opacity-30"
                    title="Move later"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-destructive">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchDashboardData(true)}
            className="px-3 py-1 rounded-md bg-destructive text-white text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {/* Clean Slate Onboarding Notice */}
      {isBrandNewAccount && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 sm:p-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                <h2 className="text-sm font-bold text-foreground">
                  Welcome Dispatcher — Clean Operational Slate
                </h2>
              </div>
              <p className="text-xs text-muted-foreground max-w-2xl leading-relaxed">
                Your workspace is connected to the live database with zero records. No fictitious numbers or phantom
                trucks are fabricated. Start by registering your first truck unit or intaking a broker load.
              </p>
            </div>
            <Link
              href="/learning"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-card border border-border text-foreground text-xs font-medium hover:bg-secondary transition-colors self-start"
            >
              <HelpCircle className="w-3.5 h-3.5 text-emerald-400" />
              <span>Trucking Guide</span>
            </Link>
          </div>
        </div>
      )}

      {/* Loading Skeletons */}
      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-xl border border-border bg-card/60 animate-pulse p-4" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="h-64 rounded-xl border border-border bg-card/60 animate-pulse" />
            <div className="h-64 rounded-xl border border-border bg-card/60 animate-pulse" />
          </div>
        </div>
      ) : (
        /* Render Visible Widgets in User-Customized Order */
        <div className="space-y-6">
          {widgets
            .filter((w) => w.visible)
            .map((w) => {
              if (w.id === "kpis") {
                return (
                  <div key="kpis" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <MetricCard
                      title="Fleet Utilization"
                      value={`${utilizationPct}%`}
                      subtitle={`${activeTrucks} active / ${availableTrucks} available (${trucks.length} total)`}
                      icon={Truck}
                      iconColor="text-primary"
                      provenance="VERIFIED_FACT"
                    />
                    <MetricCard
                      title="Active Load Pipeline"
                      value={activeLoads.length}
                      subtitle={`${filteredLoads.length} total loads (${formatMiles(totalLoadedMiles)})`}
                      icon={ClipboardList}
                      iconColor="text-info"
                      provenance="VERIFIED_FACT"
                    />
                    <MetricCard
                      title="Booked Load Revenue"
                      value={formatCurrency(bookedRevenue)}
                      subtitle={`Avg RPM: ${formatCurrency(avgRpm)}/mi`}
                      icon={DollarSign}
                      iconColor="text-success"
                      provenance="VERIFIED_FACT"
                    />
                    <MetricCard
                      title="Pending Invoices & Tasks"
                      value={formatCurrency(unpaidTotal)}
                      subtitle={`${unpaidInvoices.length} unpaid invoices • ${pendingTasks.length} open tasks`}
                      icon={Receipt}
                      iconColor="text-warning"
                      provenance="VERIFIED_FACT"
                    />
                  </div>
                );
              }

              if (w.id === "charts") {
                return (
                  <div key="charts" className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Revenue & Profitability Trend */}
                    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-emerald-400" />
                            <span>Load Revenue vs. Est. Operating Cost</span>
                          </h2>
                          <p className="text-[11px] text-muted-foreground">
                            Database-backed load rates vs. $1.65/mi baseline operating cost
                          </p>
                        </div>
                        <Link
                          href="/analytics"
                          className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                        >
                          <span>Full Analytics</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      </div>
                      {revenueTrendData.length === 0 ? (
                        <EmptyState
                          icon={BarChart3}
                          title="No Rated Loads Yet"
                          description="Add loads with offered or final rates to visualize revenue and margin trends."
                        />
                      ) : (
                        <div className="h-56 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={revenueTrendData}>
                              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--separator))" />
                              <XAxis dataKey="ref" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                              <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: "hsl(var(--popover))",
                                  borderColor: "hsl(var(--border))",
                                  color: "hsl(var(--foreground))",
                                  fontSize: "12px",
                                  borderRadius: "8px",
                                }}
                              />
                              <Area
                                type="monotone"
                                dataKey="revenue"
                                name="Revenue ($)"
                                stroke="#1FB981"
                                strokeWidth={2}
                                fill="#1FB981"
                                fillOpacity={0.2}
                              />
                              <Area
                                type="monotone"
                                dataKey="margin"
                                name="Est. Margin ($)"
                                stroke="#7DE6B1"
                                strokeWidth={1.5}
                                fill="#7DE6B1"
                                fillOpacity={0.1}
                              />
                              <Area
                                type="monotone"
                                dataKey="estCost"
                                name="Est. Cost ($)"
                                stroke="#E6B45A"
                                strokeWidth={1.5}
                                fill="#E6B45A"
                                fillOpacity={0.12}
                              />
                            </AreaChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>

                    {/* Shipment Status Breakdown */}
                    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                            <BarChart3 className="w-4 h-4 text-primary" />
                            <span>Shipment Status Breakdown</span>
                          </h2>
                          <p className="text-[11px] text-muted-foreground">
                            Distribution across intake, dispatch, delivery, and billing stages
                          </p>
                        </div>
                        <Link
                          href="/dispatch-board"
                          className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                        >
                          <span>Dispatch Board</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      </div>
                      {statusChartData.length === 0 ? (
                        <EmptyState
                          icon={ClipboardList}
                          title="No Shipments Recorded"
                          description="Intake your first broker load to see pipeline stage counts."
                        />
                      ) : (
                        <div className="h-56 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={statusChartData}>
                              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--separator))" />
                              <XAxis dataKey="status" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: "hsl(var(--popover))",
                                  borderColor: "hsl(var(--border))",
                                  color: "hsl(var(--foreground))",
                                  fontSize: "12px",
                                  borderRadius: "8px",
                                }}
                              />
                              <Bar dataKey="count" name="Loads" fill="#1FB981" radius={[4, 4, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              if (w.id === "fleet_drivers") {
                return (
                  <div key="fleet_drivers" className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Fleet Utilization Widget */}
                    <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                          <Truck className="w-4 h-4 text-primary" />
                          <span>Fleet Status ({trucks.length} Units)</span>
                        </h2>
                        <Link href="/fleet" className="text-xs text-primary hover:underline">
                          Manage Fleet →
                        </Link>
                      </div>
                      {trucks.length === 0 ? (
                        <EmptyState
                          icon={Truck}
                          title="No Trucks Registered"
                          description="Add tractor or trailer units to track capacity and availability."
                        />
                      ) : (
                        <div className="divide-y divide-border/60">
                          {trucks.slice(0, 5).map((t) => (
                            <div key={t.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                              <div>
                                <div className="font-semibold text-foreground">
                                  Unit #{t.unitNumber} — {t.name}
                                </div>
                                <div className="text-muted-foreground text-[11px]">
                                  {t.equipmentType} • {t.currentLocationCity}, {t.currentLocationState}
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                                  t.status === "AVAILABLE"
                                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                    : t.status === "MAINTENANCE"
                                    ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                                    : "bg-primary/15 text-primary border-primary/30"
                                }`}
                              >
                                {t.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Driver Availability & HOS Widget */}
                    <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                          <Users className="w-4 h-4 text-emerald-400" />
                          <span>Driver Availability ({availableDrivers.length}/{drivers.length})</span>
                        </h2>
                        <Link href="/drivers" className="text-xs text-primary hover:underline">
                          Driver Records →
                        </Link>
                      </div>
                      {drivers.length === 0 ? (
                        <EmptyState
                          icon={Users}
                          title="No Drivers Onboarded"
                          description="Register drivers to monitor FMCSA HOS readiness and dispatch availability."
                        />
                      ) : (
                        <div className="divide-y divide-border/60">
                          {drivers.slice(0, 5).map((d) => (
                            <div key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                              <div>
                                <div className="font-semibold text-foreground">{d.fullName}</div>
                                <div className="text-muted-foreground text-[11px]">
                                  {d.homeBase} •{" "}
                                  {d.hosStatus
                                    ? `${d.hosStatus.drivingHoursRemaining}h drive / ${d.hosStatus.dutyWindowHoursRemaining}h window`
                                    : "No HOS logs"}
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                                  d.isAvailable
                                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                    : "bg-secondary text-muted-foreground border-border"
                                }`}
                              >
                                {d.isAvailable ? "AVAILABLE" : "UNAVAILABLE"}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              if (w.id === "active_loads") {
                return (
                  <div key="active_loads" className="rounded-xl border border-border bg-card p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                        <ClipboardList className="w-4 h-4 text-primary" />
                        <span>Active &amp; Pending Loads ({activeLoads.length})</span>
                      </h2>
                      <Link href="/loads" className="text-xs text-primary hover:underline">
                        View Load Board →
                      </Link>
                    </div>
                    {activeLoads.length === 0 ? (
                      <EmptyState
                        icon={ClipboardList}
                        title="No Active Loads"
                        description="Intake a broker load or adjust your date/status filters."
                      />
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="border-b border-border text-muted-foreground uppercase text-[10px]">
                            <tr>
                              <th className="py-2 pr-3">Ref #</th>
                              <th className="py-2 pr-3">Brokerage</th>
                              <th className="py-2 pr-3">Lane</th>
                              <th className="py-2 pr-3">Miles</th>
                              <th className="py-2 pr-3">Rate</th>
                              <th className="py-2">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/50">
                            {activeLoads.slice(0, 6).map((l) => (
                              <tr key={l.id} className="hover:bg-secondary/30 transition-colors">
                                <td className="py-2.5 pr-3 font-semibold text-foreground">{l.refNumber}</td>
                                <td className="py-2.5 pr-3 text-muted-foreground">{l.brokerageCompany}</td>
                                <td className="py-2.5 pr-3 text-foreground">
                                  {l.originCity}, {l.originState} → {l.destinationCity}, {l.destinationState}
                                </td>
                                <td className="py-2.5 pr-3 text-muted-foreground tabular-nums">{formatMiles(l.loadedMiles || 0)}</td>
                                <td className="py-2.5 pr-3 font-semibold text-success tabular-nums">
                                  {formatCurrency(l.finalRate || l.offeredRate || 0)}
                                </td>
                                <td className="py-2.5">
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/15 text-primary border border-primary/30">
                                    {l.status.replace(/_/g, " ")}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              }

              if (w.id === "tasks_activity") {
                return (
                  <div key="tasks_activity" className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Pending Tasks & Alerts */}
                    <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                          <Clock className="w-4 h-4 text-amber-400" />
                          <span>Pending Tasks &amp; Alerts ({pendingTasks.length})</span>
                        </h2>
                        <Link href="/tasks" className="text-xs text-primary hover:underline">
                          All Tasks →
                        </Link>
                      </div>
                      {pendingTasks.length === 0 ? (
                        <EmptyState
                          icon={CheckCircle2}
                          title="All Caught Up"
                          description="No pending dispatch tasks or broker follow-ups."
                        />
                      ) : (
                        <div className="divide-y divide-border/60">
                          {pendingTasks.slice(0, 5).map((tk) => (
                            <div key={tk.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                              <div>
                                <div className="font-semibold text-foreground">{tk.title}</div>
                                <div className="text-[11px] text-muted-foreground">
                                  Due: {new Date(tk.dueAt).toLocaleString()}
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  tk.priority === "HIGH" || tk.priority === "URGENT"
                                    ? "bg-red-500/15 text-red-400 border border-red-500/30"
                                    : "bg-secondary text-muted-foreground"
                                }`}
                              >
                                {tk.priority}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Recent Activity Feed */}
                    <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                          <Activity className="w-4 h-4 text-primary" />
                          <span>Recent Operational Activity</span>
                        </h2>
                        <span className="text-[11px] text-muted-foreground">
                          {analytics ? `${analytics.totalLoads} loads tracked` : "Live DB"}
                        </span>
                      </div>
                      {recentActivity.length === 0 ? (
                        <EmptyState
                          icon={Activity}
                          title="No Recent Activity"
                          description="Operational events appear automatically as loads and invoices are updated."
                        />
                      ) : (
                        <div className="divide-y divide-border/60">
                          {recentActivity.map((ev) => (
                            <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                              <div>
                                <div className={`font-semibold ${ev.tone}`}>{ev.title}</div>
                                <div className="text-[11px] text-muted-foreground">{ev.subtitle}</div>
                              </div>
                              <span className="text-[10px] text-muted-foreground shrink-0">{ev.time}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              return null;
            })}
        </div>
      )}
    </div>
  );
}
