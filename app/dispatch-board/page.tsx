"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  KanbanSquare,
  Calendar,
  Clock,
  AlertTriangle,
  Truck,
  MapPin,
  CheckCircle2,
  ArrowRight,
  Eye,
  FileText,
  Timer,
  ShieldAlert,
} from "lucide-react";
import { getLoads, getTrucks } from "@/lib/data/store";
import { LoadRecord, LoadStatus } from "@/lib/types";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { formatCurrency, formatMiles } from "@/lib/utils";
import {
  calculateTripFeasibility,
  TripFeasibilityResult,
} from "@/lib/scheduling/feasibility";

const STAGES: { id: LoadStatus; label: string; color: string; badge: string }[] = [
  { id: "UNDER_REVIEW", label: "Under Review / Rate Con", color: "border-amber-500/40", badge: "bg-amber-500/10 text-amber-400 border-amber-500/20" },
  { id: "MATCHED", label: "Matched / Assigned", color: "border-sky-500/40", badge: "bg-sky-500/10 text-sky-400 border-sky-500/20" },
  { id: "BOOKED", label: "Booked & Dispatched", color: "border-primary/40", badge: "bg-primary/10 text-primary border-blue-500/20" },
  { id: "IN_TRANSIT", label: "In Transit / Rolling", color: "border-purple-500/40", badge: "bg-purple-500/10 text-purple-400 border-purple-500/20" },
  { id: "DELIVERED", label: "Delivered / Completed", color: "border-emerald-500/40", badge: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" },
];

export default function DispatchBoardPage() {
  const { toast } = useToast();
  const [loads, setLoads] = useState<LoadRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [isTransitioning, setIsTransitioning] = useState(false);

  // Detailed modal state & feasibility
  const [selectedLoad, setSelectedLoad] = useState<LoadRecord | null>(null);
  const [detailedFeasibility, setDetailedFeasibility] = useState<TripFeasibilityResult | null>(null);
  const [loadingFeasibility, setLoadingFeasibility] = useState(false);

  // Transition confirmation dialog
  const [transitionTarget, setTransitionTarget] = useState<{
    load: LoadRecord;
    newStatus: LoadStatus;
    label: string;
  } | null>(null);

  const refreshLoads = async () => {
    try {
      const res = await fetch("/api/loads");
      if (res.ok) {
        const data = await res.json();
        setLoads(Array.isArray(data) ? data : data.loads || []);
      } else {
        setLoads(getLoads());
      }
    } catch {
      setLoads(getLoads());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshLoads();
    const handleStorageChange = () => refreshLoads();
    window.addEventListener("rush-data-changed", handleStorageChange);
    return () => window.removeEventListener("rush-data-changed", handleStorageChange);
  }, []);

  // Compute or fetch deterministic trip feasibility whenever a load is inspected
  useEffect(() => {
    if (!selectedLoad) {
      setDetailedFeasibility(null);
      return;
    }

    try {
      const initial = calculateTripFeasibility({
        id: selectedLoad.id,
        refNumber: selectedLoad.refNumber,
        originCity: selectedLoad.originCity,
        originState: selectedLoad.originState,
        destinationCity: selectedLoad.destinationCity,
        destinationState: selectedLoad.destinationState,
        pickupDate: selectedLoad.pickupDate,
        pickupTimeWindow: selectedLoad.pickupTimeWindow,
        deliveryDate: selectedLoad.deliveryDate,
        deliveryTimeWindow: selectedLoad.deliveryTimeWindow,
        loadedMiles: selectedLoad.loadedMiles,
      });
      setDetailedFeasibility(initial);
    } catch {}

    let isMounted = true;
    setLoadingFeasibility(true);

    fetch(`/api/loads/${selectedLoad.id}/feasibility`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data?.feasibility) {
          setDetailedFeasibility(data.feasibility);
        }
      })
      .catch((err) => {
        console.error("Feasibility fetch error:", err);
      })
      .finally(() => {
        if (isMounted) setLoadingFeasibility(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedLoad]);

  const handleConfirmTransition = async () => {
    if (!transitionTarget) return;
    const { load, newStatus, label } = transitionTarget;

    setIsTransitioning(true);
    try {
      const res = await fetch(`/api/loads/${load.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: newStatus,
          reason: `Dispatcher moved board column to ${label}`,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update status");
      }

      const updated = loads.map((l) =>
        l.id === load.id ? { ...l, status: newStatus, updatedAt: new Date().toISOString() } : l
      );

      localStorage.setItem("rush_loads", JSON.stringify(updated));
      window.dispatchEvent(new Event("rush-data-changed"));

      toast.success(
        `Status Updated: ${label}`,
        `Load ${load.refNumber} moved to ${label}. Board updated.`
      );

      setTransitionTarget(null);
      if (selectedLoad?.id === load.id) {
        setSelectedLoad({ ...selectedLoad, status: newStatus });
      }
      refreshLoads();
    } catch (err: any) {
      toast.error("Failed to Transition Status", err?.message || "Could not update load status.");
    } finally {
      setIsTransitioning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">Visual Dispatch Board & Calendar</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 12
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Real-time visual board tracking loads from booking confirmation through transit and clean delivery.
          </p>
        </div>

        <Link
          href="/loads"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 transition-all cursor-pointer"
        >
          <span>Intake New Load</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {STAGES.map((stage) => {
          const stageLoads = loads.filter((l) => l.status === stage.id);
          return (
            <div
              key={stage.id}
              className="rounded-xl border border-border bg-navy-900/40 p-4 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-border">
                  <span className="text-xs font-bold text-white tracking-tight">{stage.label}</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded font-bold border ${stage.badge}`}>
                    {stageLoads.length}
                  </span>
                </div>

                {stageLoads.length === 0 ? (
                  <div className="p-6 text-center text-xs text-zinc-500 border border-dashed border-border/60 rounded-lg">
                    No loads in this stage
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {stageLoads.map((load) => {
                      const feasibility = calculateTripFeasibility({
                        id: load.id,
                        refNumber: load.refNumber,
                        originCity: load.originCity,
                        originState: load.originState,
                        destinationCity: load.destinationCity,
                        destinationState: load.destinationState,
                        pickupDate: load.pickupDate,
                        pickupTimeWindow: load.pickupTimeWindow,
                        deliveryDate: load.deliveryDate,
                        deliveryTimeWindow: load.deliveryTimeWindow,
                        loadedMiles: load.loadedMiles,
                      });

                      return (
                        <div
                          key={load.id}
                          onClick={() => setSelectedLoad(load)}
                          className="p-3.5 rounded-lg bg-navy-950 border border-border/80 text-xs space-y-2 hover:border-blue-500/50 hover:bg-navy-900/60 transition-all cursor-pointer shadow-sm group"
                        >
                          <div className="flex justify-between items-start font-bold">
                            <div>
                              <span className="text-white group-hover:text-primary transition-colors">
                                {load.refNumber}
                              </span>
                              <div className="text-[11px] text-zinc-400 font-normal">{load.brokerageCompany}</div>
                            </div>
                            <span className="text-emerald-400 font-bold">{formatCurrency(load.offeredRate)}</span>
                          </div>

                          <div className="text-slate-300 text-[11px] flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-primary shrink-0" />
                            <span className="truncate">
                              {load.originCity}, {load.originState} → {load.destinationCity}, {load.destinationState}
                            </span>
                          </div>

                          {/* Feasibility Badge */}
                          <div className="flex items-center justify-between text-[10px] pt-1 border-t border-navy-800/80">
                            <span
                              className={`px-1.5 py-0.5 rounded font-semibold border ${
                                feasibility.feasibilityStatus === "FEASIBLE"
                                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                  : feasibility.feasibilityStatus === "TIGHT_SCHEDULE"
                                  ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                                  : feasibility.feasibilityStatus === "AT_RISK_LATE"
                                  ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                                  : feasibility.feasibilityStatus === "INFEASIBLE_HOURS_VIOLATION"
                                  ? "bg-red-500/20 text-red-300 border-red-500/40"
                                  : "bg-zinc-500/15 text-zinc-400 border-zinc-500/30"
                              }`}
                            >
                              {feasibility.feasibilityStatus === "FEASIBLE"
                                ? `On Schedule (+${feasibility.scheduleSlackHours.toFixed(1)}h)`
                                : feasibility.feasibilityStatus === "TIGHT_SCHEDULE"
                                ? `Tight (${feasibility.scheduleSlackHours.toFixed(1)}h)`
                                : feasibility.feasibilityStatus === "AT_RISK_LATE"
                                ? `At Risk (${feasibility.scheduleSlackHours.toFixed(1)}h)`
                                : feasibility.feasibilityStatus === "INFEASIBLE_HOURS_VIOLATION"
                                ? "HOS Infeasible"
                                : "Schedule Unset"}
                            </span>
                            <span className="text-zinc-500">{load.equipmentRequired}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Load Details Modal */}
      {selectedLoad && (
        <Modal
          isOpen={Boolean(selectedLoad)}
          onClose={() => setSelectedLoad(null)}
          title={`Load Details: ${selectedLoad.refNumber}`}
          description={`${selectedLoad.brokerageCompany} • ${selectedLoad.originCity}, ${selectedLoad.originState} → ${selectedLoad.destinationCity}, ${selectedLoad.destinationState}`}
          icon={<Truck className="w-5 h-5 text-primary" />}
          footer={
            <div className="flex items-center justify-between w-full">
              <button
                type="button"
                onClick={() => setSelectedLoad(null)}
                className="px-3.5 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                Close
              </button>

              <div className="flex items-center gap-2">
                {selectedLoad.status === "UNDER_REVIEW" && (
                  <button
                    onClick={() =>
                      setTransitionTarget({
                        load: selectedLoad,
                        newStatus: "BOOKED",
                        label: "Booked & Dispatched",
                      })
                    }
                    className="px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 transition-all cursor-pointer"
                  >
                    Advance to Booked
                  </button>
                )}

                {selectedLoad.status === "MATCHED" && (
                  <button
                    onClick={() =>
                      setTransitionTarget({
                        load: selectedLoad,
                        newStatus: "BOOKED",
                        label: "Booked & Dispatched",
                      })
                    }
                    className="px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 transition-all cursor-pointer"
                  >
                    Confirm Booking
                  </button>
                )}

                {selectedLoad.status === "BOOKED" && (
                  <button
                    onClick={() =>
                      setTransitionTarget({
                        load: selectedLoad,
                        newStatus: "IN_TRANSIT",
                        label: "In Transit / Rolling",
                      })
                    }
                    className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md shadow-purple-600/20 transition-all cursor-pointer"
                  >
                    Mark In Transit
                  </button>
                )}

                {selectedLoad.status === "IN_TRANSIT" && (
                  <button
                    onClick={() =>
                      setTransitionTarget({
                        load: selectedLoad,
                        newStatus: "DELIVERED",
                        label: "Delivered",
                      })
                    }
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
                  >
                    Mark Delivered (POD)
                  </button>
                )}
              </div>
            </div>
          }
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-navy-950 border border-navy-800">
              <div>
                <span className="text-zinc-400 block text-[11px]">Agreed / Offered Rate</span>
                <span className="text-base font-bold text-emerald-400">
                  {formatCurrency(selectedLoad.offeredRate)}
                </span>
              </div>
              <div>
                <span className="text-zinc-400 block text-[11px]">Loaded Distance</span>
                <span className="text-base font-bold text-white">
                  {formatMiles(selectedLoad.loadedMiles)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="text-zinc-400 block text-[11px]">Shipper Pickup</span>
                <span className="font-semibold text-white">
                  {selectedLoad.originCity}, {selectedLoad.originState}
                </span>
                <div className="text-zinc-500 text-[11px]">Date: {selectedLoad.pickupDate}</div>
              </div>
              <div>
                <span className="text-zinc-400 block text-[11px]">Receiver Delivery</span>
                <span className="font-semibold text-white">
                  {selectedLoad.destinationCity}, {selectedLoad.destinationState}
                </span>
                <div className="text-zinc-500 text-[11px]">Date: {selectedLoad.deliveryDate}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-navy-800">
              <div>
                <span className="text-zinc-400 block text-[11px]">Equipment Required</span>
                <span className="text-white font-medium">{selectedLoad.equipmentRequired}</span>
              </div>
              <div>
                <span className="text-zinc-400 block text-[11px]">Weight</span>
                <span className="text-white font-medium">{selectedLoad.weightLbs.toLocaleString()} lbs</span>
              </div>
            </div>

            {selectedLoad.assignedTruckUnit && (
              <div className="p-2.5 rounded-lg bg-primary/10 border border-blue-500/20 text-highlight">
                <span className="font-semibold">Assigned Fleet Unit: </span>
                <span>Unit #{selectedLoad.assignedTruckUnit}</span>
              </div>
            )}

            {/* Trip Feasibility & HOS Schedule Timeline */}
            {detailedFeasibility && (
              <div className="p-3.5 rounded-xl bg-navy-950 border border-navy-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-white">
                    <Timer className="w-4 h-4 text-primary" />
                    <span>Trip Feasibility & HOS Schedule Timeline</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      detailedFeasibility.feasibilityStatus === "FEASIBLE"
                        ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                        : detailedFeasibility.feasibilityStatus === "TIGHT_SCHEDULE"
                        ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                        : detailedFeasibility.feasibilityStatus === "AT_RISK_LATE"
                        ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                        : detailedFeasibility.feasibilityStatus === "INFEASIBLE_HOURS_VIOLATION"
                        ? "bg-red-500/20 text-red-300 border-red-500/40"
                        : "bg-zinc-500/15 text-zinc-400 border-zinc-500/30"
                    }`}
                  >
                    {detailedFeasibility.feasibilityStatus.replace(/_/g, " ")} ({detailedFeasibility.latenessRisk} RISK)
                  </span>
                </div>

                {/* Metric Overview */}
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div className="p-2 rounded bg-navy-900/60 border border-navy-800">
                    <span className="text-zinc-400 block text-[10px]">Schedule Slack</span>
                    <span
                      className={`font-bold ${
                        detailedFeasibility.scheduleSlackHours >= 3
                          ? "text-emerald-400"
                          : detailedFeasibility.scheduleSlackHours >= 0
                          ? "text-amber-400"
                          : "text-rose-400"
                      }`}
                    >
                      {detailedFeasibility.scheduleSlackHours >= 0 ? "+" : ""}
                      {detailedFeasibility.scheduleSlackHours.toFixed(1)} hrs
                    </span>
                  </div>
                  <div className="p-2 rounded bg-navy-900/60 border border-navy-800">
                    <span className="text-zinc-400 block text-[10px]">Total Transit Time</span>
                    <span className="font-bold text-white">
                      ~{detailedFeasibility.totalTransitHoursEstimated.toFixed(1)} hrs
                    </span>
                  </div>
                  <div className="p-2 rounded bg-navy-900/60 border border-navy-800">
                    <span className="text-zinc-400 block text-[10px]">Timezone Shift</span>
                    <span className="font-bold text-white">
                      {detailedFeasibility.timezoneShiftHours >= 0 ? "+" : ""}
                      {detailedFeasibility.timezoneShiftHours} hrs
                    </span>
                  </div>
                </div>

                {/* Transit Breakdown Hours */}
                <div className="p-2 rounded bg-navy-900/40 border border-navy-800/80 text-[11px] grid grid-cols-3 gap-2 text-zinc-400">
                  <div>Driving: <span className="text-white font-medium">{detailedFeasibility.drivingHoursEstimated.toFixed(1)}h</span></div>
                  <div>Mandatory Rest: <span className="text-white font-medium">{detailedFeasibility.mandatoryRestHoursEstimated.toFixed(1)}h</span></div>
                  <div>Facility Dwell: <span className="text-white font-medium">{detailedFeasibility.facilityDwellHoursEstimated.toFixed(1)}h</span></div>
                </div>

                {/* Timeline Milestones */}
                {detailedFeasibility.milestones && detailedFeasibility.milestones.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wider block">
                      Feasible Transit Milestones
                    </span>
                    <div className="space-y-1 text-[11px]">
                      {detailedFeasibility.milestones.map((m, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2 p-1.5 rounded bg-navy-900/30 border border-navy-800/60"
                        >
                          <div className="w-4 h-4 rounded-full bg-blue-500/20 text-primary flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5">
                            {m.step}
                          </div>
                          <div className="flex-1">
                            <div className="flex justify-between items-center">
                              <span className="font-medium text-white">{m.description}</span>
                              <span className="text-[10px] text-zinc-400">+{m.cumulativeHours.toFixed(1)}h</span>
                            </div>
                            <div className="text-[10px] text-zinc-500">
                              {new Date(m.timestamp).toLocaleString("en-US", {
                                month: "short",
                                day: "numeric",
                                hour: "numeric",
                                minute: "2-digit",
                                timeZoneName: "short",
                              })}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Disclaimers & Assumptions */}
                <div className="p-2 rounded bg-navy-900/40 border border-navy-800/60 text-[10px] text-zinc-400 space-y-1">
                  <div className="text-zinc-500 italic">
                    * Deterministic mathematical scheduling based on FMCSA 49 CFR Part 395 regulations, 52 mph highway cruising average, and 2-hour loading/unloading dwell allowances. Not a guaranteed real-time traffic ETA.
                  </div>
                </div>
              </div>
            )}

            {selectedLoad.specialInstructions && (
              <div className="pt-2 border-t border-navy-800">
                <span className="text-zinc-400 block text-[11px] mb-1">Special Instructions</span>
                <p className="text-slate-300 bg-navy-950 p-2.5 rounded border border-navy-800 italic">
                  "{selectedLoad.specialInstructions}"
                </p>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Status Transition Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(transitionTarget)}
        onClose={() => setTransitionTarget(null)}
        onConfirm={handleConfirmTransition}
        title={`Advance Load Status to ${transitionTarget?.label}?`}
        description={`Are you sure you want to transition Load ${transitionTarget?.load.refNumber} to "${transitionTarget?.label}"? This operational update will reflect on the board and active KPIs.`}
        confirmLabel="Confirm Transition"
        cancelLabel="Cancel"
        variant="primary"
        loading={isTransitioning}
      />
    </div>
  );
}
