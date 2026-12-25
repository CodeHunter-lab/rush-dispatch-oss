"use client";

import React, { useState, useEffect } from "react";
import {
  BarChart3,
  TrendingUp,
  Download,
  RefreshCw,
  Truck,
  Package,
  DollarSign,
  Route,
  CheckCircle2,
  PieChart,
  Layers,
} from "lucide-react";
import { getTrucks, getLoads } from "@/lib/data/store";
import { TruckUnit, LoadRecord } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { formatCurrency, formatMiles } from "@/lib/utils";

export default function AnalyticsPage() {
  const { toast } = useToast();
  const [trucks, setTrucks] = useState<TruckUnit[]>([]);
  const [loads, setLoads] = useState<LoadRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = () => {
    setLoading(true);
    try {
      const storedTrucks = localStorage.getItem("rush_trucks");
      const storedLoads = localStorage.getItem("rush_loads");

      const tList = storedTrucks ? JSON.parse(storedTrucks) : getTrucks();
      const lList = storedLoads ? JSON.parse(storedLoads) : getLoads();

      setTrucks(tList);
      setLoads(lList);
    } catch {
      setTrucks(getTrucks());
      setLoads(getLoads());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const handleStorageChange = () => loadData();
    window.addEventListener("rush-data-changed", handleStorageChange);
    return () => window.removeEventListener("rush-data-changed", handleStorageChange);
  }, []);

  const handleRefresh = () => {
    loadData();
    toast.info("Analytics recalculated from live dispatch store");
  };

  const handleExportCSV = () => {
    if (trucks.length === 0 && loads.length === 0) {
      toast.warning("No operational data available to export");
      return;
    }

    try {
      // Build CSV lines
      const csvRows: string[] = [
        "Record Type,Identifier,Status,Equipment / Details,Origin / Base,Destination / Location,Rate ($),Miles,RPM ($/mi)",
      ];

      // Trucks
      trucks.forEach((t) => {
        csvRows.push(
          `Truck,Unit #${t.unitNumber},${t.status},${t.equipmentType},"${t.homeBaseCity}, ${t.homeBaseState}","${t.currentLocationCity}, ${t.currentLocationState}",-,${t.maxDeadheadMiles} max DH,-`
        );
      });

      // Loads
      loads.forEach((l) => {
        const rpm = l.loadedMiles && l.offeredRate ? (l.offeredRate / l.loadedMiles).toFixed(2) : "-";
        csvRows.push(
          `Load,${l.refNumber},${l.status},${l.equipmentRequired},"${l.originCity}, ${l.originState}","${l.destinationCity}, ${l.destinationState}",${l.offeredRate || 0},${l.loadedMiles || 0},${rpm}`
        );
      });

      const csvString = "data:text/csv;charset=utf-8," + encodeURIComponent(csvRows.join("\n"));
      const downloadAnchor = document.createElement("a");
      downloadAnchor.setAttribute("href", csvString);
      downloadAnchor.setAttribute(
        "download",
        `rush-dispatch-analytics-${new Date().toISOString().split("T")[0]}.csv`
      );
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();

      toast.success("Operational analytics exported successfully as CSV");
    } catch {
      toast.error("Failed to export analytics data");
    }
  };

  // Fleet Metrics
  const totalTrucks = trucks.length;
  const availableTrucks = trucks.filter((t) => t.status === "AVAILABLE").length;
  const dispatchedTrucks = trucks.filter(
    (t) => t.status === "DISPATCHED" || t.status === "IN_TRANSIT"
  ).length;
  const maintenanceTrucks = trucks.filter((t) => t.status === "UNDER_MAINTENANCE").length;
  const fleetUtilizationPct = totalTrucks > 0 ? Math.round((dispatchedTrucks / totalTrucks) * 100) : 0;

  // Equipment Breakdown
  const equipmentBreakdown = {
    DRY_VAN: trucks.filter((t) => t.equipmentType === "DRY_VAN").length,
    REEFER: trucks.filter((t) => t.equipmentType === "REEFER").length,
    FLATBED: trucks.filter((t) => t.equipmentType === "FLATBED").length,
    STEP_DECK: trucks.filter((t) => t.equipmentType === "STEP_DECK").length,
  };

  // Load Metrics
  const totalLoads = loads.length;
  const bookedLoads = loads.filter((l) => l.status === "BOOKED" || l.status === "MATCHED").length;
  const inTransitLoads = loads.filter(
    (l) => l.status === "DISPATCHED" || l.status === "IN_TRANSIT" || l.status === "AT_PICKUP"
  ).length;
  const deliveredLoads = loads.filter((l) => l.status === "DELIVERED" || l.status === "PAID").length;

  const totalRevenue = loads.reduce((sum, l) => sum + (l.offeredRate || 0), 0);
  const avgRatePerLoad = totalLoads > 0 ? totalRevenue / totalLoads : 0;

  const totalLoadedMiles = loads.reduce((sum, l) => sum + (l.loadedMiles || 0), 0);
  const avgTrueRpm = totalLoadedMiles > 0 ? totalRevenue / totalLoadedMiles : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">Load History & Fleet Analytics</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 16
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Data-backed reporting on historic RPM, lane performance, fleet utilization, and verified equipment efficiency.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 border border-border text-zinc-300 text-xs font-medium transition-colors"
            title="Recalculate metrics from store"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Recalculate</span>
          </button>
          <button
            onClick={handleExportCSV}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-sm transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-border bg-navy-900/40 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Fleet Utilization</span>
            <Truck className="w-4 h-4 text-primary" />
          </div>
          <div className="text-2xl font-bold text-white">{fleetUtilizationPct}%</div>
          <div className="text-[11px] text-zinc-400">
            {dispatchedTrucks} of {totalTrucks} units active / dispatched
          </div>
        </div>

        <div className="rounded-xl border border-border bg-navy-900/40 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Average Revenue / Load</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-400">{formatCurrency(avgRatePerLoad)}</div>
          <div className="text-[11px] text-zinc-400">Across {totalLoads} recorded loads</div>
        </div>

        <div className="rounded-xl border border-border bg-navy-900/40 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Fleet True Average RPM</span>
            <TrendingUp className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold text-purple-400">
            ${avgTrueRpm.toFixed(2)}<span className="text-xs font-normal text-zinc-400">/mi</span>
          </div>
          <div className="text-[11px] text-zinc-400">{formatMiles(totalLoadedMiles)} total loaded miles</div>
        </div>

        <div className="rounded-xl border border-border bg-navy-900/40 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Completed / In-Transit</span>
            <Package className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-amber-400">
            {inTransitLoads + deliveredLoads}
          </div>
          <div className="text-[11px] text-zinc-400">{deliveredLoads} fully delivered</div>
        </div>
      </div>

      {/* Fleet Distribution & Equipment Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Equipment Distribution */}
        <div className="rounded-xl border border-border bg-navy-900/40 p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <PieChart className="w-4 h-4 text-primary" />
            <span>Trailer Equipment Distribution</span>
          </h3>

          <div className="space-y-3 text-xs">
            {Object.entries(equipmentBreakdown).map(([type, count]) => {
              const pct = totalTrucks > 0 ? Math.round((count / totalTrucks) * 100) : 0;
              return (
                <div key={type} className="space-y-1">
                  <div className="flex justify-between items-center text-zinc-300">
                    <span className="font-medium">{type.replace("_", " ")}</span>
                    <span className="font-mono text-zinc-400">
                      {count} units ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-navy-950 overflow-hidden">
                    <div
                      className="h-full bg-blue-500 rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Fleet Availability State */}
        <div className="rounded-xl border border-border bg-navy-900/40 p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-400" />
            <span>Current Fleet Availability Status</span>
          </h3>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 space-y-1">
              <span className="text-zinc-400">Available For Dispatch</span>
              <div className="text-xl font-bold text-emerald-400">{availableTrucks}</div>
              <span className="text-[10px] text-zinc-500">Ready to book loads</span>
            </div>

            <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 space-y-1">
              <span className="text-zinc-400">Active / In-Transit</span>
              <div className="text-xl font-bold text-primary">{dispatchedTrucks}</div>
              <span className="text-[10px] text-zinc-500">Currently under dispatch</span>
            </div>

            <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 space-y-1">
              <span className="text-zinc-400">Under Maintenance</span>
              <div className="text-xl font-bold text-amber-400">{maintenanceTrucks}</div>
              <span className="text-[10px] text-zinc-500">Shop / PM servicing</span>
            </div>

            <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 space-y-1">
              <span className="text-zinc-400">Total Registered Fleet</span>
              <div className="text-xl font-bold text-white">{totalTrucks}</div>
              <span className="text-[10px] text-zinc-500">Managed power units</span>
            </div>
          </div>
        </div>
      </div>

      {/* Lane Performance Summary */}
      <div className="rounded-xl border border-border bg-navy-900/40 p-5 space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Route className="w-4 h-4 text-purple-400" />
          <span>Active Freight Lanes & Rate Realization</span>
        </h3>

        {loads.length === 0 ? (
          <div className="text-center py-8 text-xs text-zinc-500">
            No active loads recorded yet. Capture loads to view lane economics.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-950/80 border-b border-border text-zinc-400 font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-2.5 px-3">Lane (Origin → Destination)</th>
                  <th className="py-2.5 px-3">Equipment</th>
                  <th className="py-2.5 px-3">Distance</th>
                  <th className="py-2.5 px-3">Offered Rate</th>
                  <th className="py-2.5 px-3">True RPM</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {loads.map((load) => {
                  const rpm =
                    load.loadedMiles && load.offeredRate
                      ? (load.offeredRate / load.loadedMiles).toFixed(2)
                      : "0.00";
                  return (
                    <tr key={load.id} className="hover:bg-navy-800/30 transition-colors">
                      <td className="py-2.5 px-3 font-medium text-white">
                        {load.originCity}, {load.originState} → {load.destinationCity},{" "}
                        {load.destinationState}
                      </td>
                      <td className="py-2.5 px-3 text-zinc-300">
                        {load.equipmentRequired.replace("_", " ")}
                      </td>
                      <td className="py-2.5 px-3 text-zinc-400">
                        {load.loadedMiles ? formatMiles(load.loadedMiles) : "-"}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-emerald-400">
                        {load.offeredRate ? formatCurrency(load.offeredRate) : "-"}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-primary">
                        ${rpm}/mi
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-navy-950 border border-border text-zinc-300">
                          {load.status.replace("_", " ")}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
