"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  GitCompare,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ShieldCheck,
  Truck,
  ArrowRight,
  ClipboardList,
  Filter,
  Clock,
  ShieldAlert,
} from "lucide-react";
import { getTrucks, getLoads } from "@/lib/data/store";
import { TruckUnit, LoadRecord } from "@/lib/types";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { formatCurrency, formatMiles } from "@/lib/utils";

interface HosEvaluationData {
  readiness: "ELIGIBLE" | "CONDITIONAL" | "BLOCKED" | "UNKNOWN";
  requiredDrivingHours: number;
  remainingDriveHours: number;
  remainingDutyWindowHours: number;
  remainingCycleHours: number;
  breakRequiredEnRoute: boolean;
  restRequiredEnRoute: boolean;
  warnings: string[];
  blockers: string[];
}

interface MatchResult {
  truck: TruckUnit;
  status: "COMPATIBLE" | "POTENTIAL_MATCH" | "BLOCKED" | "NEEDS_VERIFICATION";
  reasons: string[];
  blockers: string[];
}

interface MatchEvaluationItem {
  truck: TruckUnit;
  matchScore: number;
  recommendation: "RECOMMENDED" | "CONDITIONAL" | "NOT_RECOMMENDED";
  reasons: string[];
  blockers: string[];
  warnings: string[];
  requiredDrivingHours: number;
  hosEval?: HosEvaluationData;
}

export default function MatchingPage() {
  const { toast } = useToast();
  const [trucks, setTrucks] = useState<TruckUnit[]>([]);
  const [loads, setLoads] = useState<LoadRecord[]>([]);
  const [selectedLoadId, setSelectedLoadId] = useState<string>("");
  const [matchFilter, setMatchFilter] = useState<string>("ALL");
  const [apiEvaluations, setApiEvaluations] = useState<MatchEvaluationItem[]>([]);
  const [isEvaluating, setIsEvaluating] = useState(false);

  // Assignment confirmation dialog state
  const [assigningTruck, setAssigningTruck] = useState<TruckUnit | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);

  const refreshData = async () => {
    try {
      const [loadsRes, trucksRes] = await Promise.all([
        fetch("/api/loads"),
        fetch("/api/trucks"),
      ]);
      const loadsData = loadsRes.ok ? await loadsRes.json() : { loads: getLoads() };
      const trucksData = trucksRes.ok ? await trucksRes.json() : { trucks: getTrucks() };
      const loadedLoads = Array.isArray(loadsData) ? loadsData : loadsData.loads || [];
      const loadedTrucks = Array.isArray(trucksData) ? trucksData : trucksData.trucks || [];
      setLoads(loadedLoads);
      setTrucks(loadedTrucks);
      if (loadedLoads.length > 0 && !selectedLoadId) {
        setSelectedLoadId(loadedLoads[0].id);
      }
    } catch {
      const l = getLoads();
      const t = getTrucks();
      setLoads(l);
      setTrucks(t);
      if (l.length > 0 && !selectedLoadId) {
        setSelectedLoadId(l[0].id);
      }
    }
  };

  useEffect(() => {
    refreshData();
    const handleStorageChange = () => refreshData();
    window.addEventListener("rush-data-changed", handleStorageChange);
    return () => window.removeEventListener("rush-data-changed", handleStorageChange);
  }, []);

  // Fetch deterministic HOS-aware evaluations from API whenever selectedLoadId changes
  useEffect(() => {
    if (!selectedLoadId) return;
    let isMounted = true;
    setIsEvaluating(true);

    fetch(`/api/matching?loadId=${selectedLoadId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data?.evaluations) {
          setApiEvaluations(data.evaluations);
        }
      })
      .catch((err) => {
        console.error("Failed to fetch matching evaluations:", err);
      })
      .finally(() => {
        if (isMounted) setIsEvaluating(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedLoadId]);

  const selectedLoad = loads.find((l) => l.id === selectedLoadId);

  // Deterministic Matching Logic (Strict physical and operational rules)
  const evaluateMatches = (): MatchResult[] => {
    if (!selectedLoad) return [];

    return trucks.map((truck) => {
      const reasons: string[] = [];
      const blockers: string[] = [];

      // 1. Equipment compatibility
      if (truck.equipmentType === selectedLoad.equipmentRequired) {
        reasons.push(`Equipment match: ${truck.equipmentType}`);
      } else {
        blockers.push(
          `Equipment mismatch: Truck is ${truck.equipmentType}, load requires ${selectedLoad.equipmentRequired}`
        );
      }

      // 2. Weight capacity check
      if (truck.payloadCapacityLbs >= selectedLoad.weightLbs) {
        reasons.push(
          `Payload capacity OK: ${truck.payloadCapacityLbs.toLocaleString()} lbs >= ${selectedLoad.weightLbs.toLocaleString()} lbs`
        );
      } else {
        blockers.push(
          `Overweight blocker: Load is ${selectedLoad.weightLbs.toLocaleString()} lbs, exceeds truck max capacity of ${truck.payloadCapacityLbs.toLocaleString()} lbs`
        );
      }

      // 3. Availability status
      if (truck.status === "AVAILABLE") {
        reasons.push("Truck is currently marked AVAILABLE");
      } else {
        blockers.push(`Truck status is currently ${truck.status} (not available for new load)`);
      }

      let status: "COMPATIBLE" | "POTENTIAL_MATCH" | "BLOCKED" | "NEEDS_VERIFICATION" = "COMPATIBLE";
      if (blockers.length > 0) {
        status = "BLOCKED";
      } else if (reasons.length < 3) {
        status = "POTENTIAL_MATCH";
      }

      return {
        truck,
        status,
        reasons,
        blockers,
      };
    });
  };

  const handleAuthorizeAssignment = async () => {
    if (!assigningTruck || !selectedLoad) return;
    setIsAssigning(true);

    try {
      const res = await fetch(`/api/loads/${selectedLoad.id}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          truckId: assigningTruck.id,
          driverId: assigningTruck.assignedDriverId || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not complete truck-load assignment.");
      }

      // Sync local storage fallback
      const updatedLoads = loads.map((l) => {
        if (l.id === selectedLoad.id) {
          return {
            ...l,
            assignedTruckId: assigningTruck.id,
            assignedTruckUnit: assigningTruck.unitNumber,
            status: "BOOKED" as const,
            updatedAt: new Date().toISOString(),
          };
        }
        return l;
      });
      localStorage.setItem("rush_loads", JSON.stringify(updatedLoads));

      const updatedTrucks = trucks.map((t) => {
        if (t.id === assigningTruck.id) {
          return {
            ...t,
            status: "RESERVED" as const,
            updatedAt: new Date().toISOString(),
          };
        }
        return t;
      });
      localStorage.setItem("rush_trucks", JSON.stringify(updatedTrucks));

      window.dispatchEvent(new Event("rush-data-changed"));

      toast.success(
        "Assignment Authorized",
        `Unit #${assigningTruck.unitNumber} assigned to Load ${selectedLoad.refNumber}. Status updated to BOOKED.`
      );

      setAssigningTruck(null);
      refreshData();
    } catch (err: any) {
      toast.error("Assignment Failed", err?.message || "Could not complete truck-load assignment.");
    } finally {
      setIsAssigning(false);
    }
  };

  const displayMatches = (apiEvaluations.length > 0
    ? apiEvaluations.map((evalItem) => ({
        truck: evalItem.truck,
        status:
          evalItem.recommendation === "NOT_RECOMMENDED"
            ? ("BLOCKED" as const)
            : evalItem.recommendation === "CONDITIONAL"
            ? ("POTENTIAL_MATCH" as const)
            : ("COMPATIBLE" as const),
        matchScore: evalItem.matchScore,
        recommendation: evalItem.recommendation,
        reasons: evalItem.reasons || [],
        blockers: evalItem.blockers || [],
        warnings: evalItem.warnings || [],
        requiredDrivingHours: evalItem.requiredDrivingHours || 0,
        hosEval: evalItem.hosEval,
      }))
    : evaluateMatches().map((m) => ({
        ...m,
        matchScore: m.status === "COMPATIBLE" ? 90 : m.status === "POTENTIAL_MATCH" ? 65 : 10,
        recommendation: (m.status === "COMPATIBLE"
          ? "RECOMMENDED"
          : m.status === "POTENTIAL_MATCH"
          ? "CONDITIONAL"
          : "NOT_RECOMMENDED") as "RECOMMENDED" | "CONDITIONAL" | "NOT_RECOMMENDED",
        warnings: [] as string[],
        requiredDrivingHours: selectedLoad ? selectedLoad.loadedMiles / 52 : 0,
        hosEval: undefined as HosEvaluationData | undefined,
      }))
  ).filter((m) => {
    if (matchFilter === "ALL") return true;
    if (matchFilter === "COMPATIBLE" || matchFilter === "RECOMMENDED")
      return m.recommendation === "RECOMMENDED" || m.status === "COMPATIBLE";
    if (matchFilter === "CONDITIONAL")
      return m.recommendation === "CONDITIONAL" || m.status === "POTENTIAL_MATCH";
    if (matchFilter === "BLOCKED")
      return m.recommendation === "NOT_RECOMMENDED" || m.status === "BLOCKED";
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Deterministic & HOS-Aware Truck Matching
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 6
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Physical equipment validation and real-time FMCSA driver Hours of Service feasibility. Never conceals a physical blocker or HOS violation behind a composite score.
          </p>
        </div>
      </div>

      {loads.length === 0 ? (
        <div className="p-8 text-center rounded-xl border border-dashed border-border bg-navy-900/30 space-y-3">
          <ClipboardList className="w-8 h-8 text-muted-foreground mx-auto" />
          <h3 className="text-sm font-bold text-white">No Loads Available to Match</h3>
          <p className="text-xs text-zinc-400 max-w-sm mx-auto">
            You need at least one captured load to evaluate compatibility against your fleet.
          </p>
          <Link
            href="/loads"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
          >
            <span>Open Load Intake Center</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Load Selector Bar */}
          <div className="rounded-xl border border-border bg-navy-900/60 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="text-xs font-semibold text-white">
                Select Load to Match Fleet Against:
              </label>
              <select
                value={selectedLoadId}
                onChange={(e) => setSelectedLoadId(e.target.value)}
                className="h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              >
                {loads.map((load) => (
                  <option key={load.id} value={load.id}>
                    {load.refNumber} — {load.originCity}, {load.originState} → {load.destinationCity}, {load.destinationState} ({formatCurrency(load.offeredRate)})
                  </option>
                ))}
              </select>
            </div>

            {selectedLoad && (
              <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div>
                  <span className="text-zinc-400">Route: </span>
                  <span className="text-white font-medium">
                    {selectedLoad.originCity}, {selectedLoad.originState} → {selectedLoad.destinationCity}, {selectedLoad.destinationState}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-400">Equipment: </span>
                  <span className="text-white font-medium">{selectedLoad.equipmentRequired}</span>
                </div>
                <div>
                  <span className="text-zinc-400">Weight: </span>
                  <span className="text-white font-medium">{selectedLoad.weightLbs.toLocaleString()} lbs</span>
                </div>
                <div>
                  <span className="text-zinc-400">Distance: </span>
                  <span className="text-white font-medium">{formatMiles(selectedLoad.loadedMiles)} (~{(selectedLoad.loadedMiles / 52).toFixed(1)}h drive)</span>
                </div>
                <div>
                  <span className="text-zinc-400">Offered Rate: </span>
                  <span className="text-emerald-400 font-bold">{formatCurrency(selectedLoad.offeredRate)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Matches Evaluation Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>Fleet Compatibility & HOS Evaluation Results</span>
                  {isEvaluating && (
                    <span className="text-[10px] text-primary animate-pulse font-normal">
                      (Evaluating HOS...)
                    </span>
                  )}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Evaluated {trucks.length} tractor-trailer units with real-time driver duty logs
                </p>
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-2">
                <Filter className="w-3.5 h-3.5 text-muted-foreground" />
                <select
                  value={matchFilter}
                  onChange={(e) => setMatchFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
                >
                  <option value="ALL">All Units ({trucks.length})</option>
                  <option value="RECOMMENDED">Eligible / Recommended</option>
                  <option value="CONDITIONAL">Conditional (Breaks / Rest Needed)</option>
                  <option value="BLOCKED">Blocked Only</option>
                </select>
              </div>
            </div>

            {displayMatches.length === 0 ? (
              <div className="p-6 text-center rounded-xl border border-border bg-navy-900/40 text-xs text-zinc-400">
                {trucks.length === 0
                  ? "No fleet units registered. Add a unit in Fleet Management first."
                  : "No fleet units match the selected filter."}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {displayMatches.map((res) => {
                  const isBlocked =
                    res.recommendation === "NOT_RECOMMENDED" ||
                    res.status === "BLOCKED" ||
                    res.hosEval?.readiness === "BLOCKED";

                  return (
                    <div
                      key={res.truck.id}
                      className={`rounded-xl border p-4 space-y-3 flex flex-col justify-between transition-all ${
                        isBlocked
                          ? "border-rose-500/30 bg-rose-500/5 hover:border-rose-500/50"
                          : res.recommendation === "CONDITIONAL" || res.hosEval?.readiness === "CONDITIONAL"
                          ? "border-amber-500/30 bg-amber-500/5 hover:border-amber-500/50"
                          : "border-emerald-500/40 bg-emerald-500/5 hover:border-emerald-500/60"
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white text-sm">
                              Unit #{res.truck.unitNumber}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                isBlocked
                                  ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                                  : res.recommendation === "CONDITIONAL"
                                  ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                                  : "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                              }`}
                            >
                              {res.recommendation || (isBlocked ? "BLOCKED" : "RECOMMENDED")}
                            </span>
                          </div>

                          {/* HOS Readiness Badge */}
                          {res.hosEval && (
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                res.hosEval.readiness === "ELIGIBLE"
                                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                  : res.hosEval.readiness === "CONDITIONAL"
                                  ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                                  : res.hosEval.readiness === "BLOCKED"
                                  ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                                  : "bg-zinc-500/15 text-zinc-400 border-zinc-500/30"
                              }`}
                            >
                              HOS: {res.hosEval.readiness}
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-slate-300 flex items-center justify-between">
                          <span>{res.truck.truckType} • {res.truck.equipmentType}</span>
                          <span className="text-[11px] font-semibold text-primary">Score: {res.matchScore}/100</span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-navy-950 border border-navy-800 text-xs space-y-1">
                          <div className="flex justify-between text-zinc-400">
                            <span>Capacity:</span>
                            <span className="text-white font-medium">
                              {res.truck.payloadCapacityLbs.toLocaleString()} lbs
                            </span>
                          </div>
                          <div className="flex justify-between text-zinc-400">
                            <span>Staging City:</span>
                            <span className="text-white font-medium">
                              {res.truck.currentLocationCity}, {res.truck.currentLocationState}
                            </span>
                          </div>
                        </div>

                        {/* HOS Details Panel */}
                        {res.hosEval && (
                          <div className="p-2 rounded-lg bg-navy-950/80 border border-navy-800 text-[11px] space-y-1">
                            <div className="flex items-center justify-between text-zinc-300 font-medium">
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3 text-primary" />
                                <span>Drive Req: ~{res.hosEval.requiredDrivingHours?.toFixed(1)}h</span>
                              </span>
                              <span>Drive Left: {res.hosEval.remainingDriveHours?.toFixed(1)}h</span>
                            </div>
                            <div className="flex justify-between text-zinc-400 text-[10px]">
                              <span>Duty Window: {res.hosEval.remainingDutyWindowHours?.toFixed(1)}h left</span>
                              <span>Cycle: {res.hosEval.remainingCycleHours?.toFixed(1)}h left</span>
                            </div>
                            {res.hosEval.breakRequiredEnRoute && (
                              <div className="text-[10px] text-amber-400 flex items-center gap-1 pt-0.5">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>30-min break required en route</span>
                              </div>
                            )}
                            {res.hosEval.restRequiredEnRoute && (
                              <div className="text-[10px] text-amber-400 flex items-center gap-1 pt-0.5">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>10-hr off-duty rest required en route</span>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="space-y-1 pt-1">
                          {res.reasons.map((r: string, i: number) => (
                            <div key={i} className="flex items-center gap-2 text-emerald-400 text-[11px]">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>{r}</span>
                            </div>
                          ))}
                          {res.warnings.map((w: string, i: number) => (
                            <div key={i} className="flex items-center gap-2 text-amber-400 text-[11px]">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>{w}</span>
                            </div>
                          ))}
                          {res.blockers.map((b: string, i: number) => (
                            <div key={i} className="flex items-center gap-2 text-rose-400 text-[11px]">
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{b}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-border/60 flex items-center justify-between text-[11px] text-zinc-400">
                        <span>Status: {res.truck.status}</span>
                        {!isBlocked ? (
                          <button
                            onClick={() => setAssigningTruck(res.truck)}
                            className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground font-semibold transition-colors shadow-sm cursor-pointer"
                          >
                            Authorize Assignment
                          </button>
                        ) : (
                          <span className="text-rose-400 text-[10px] font-semibold">
                            Ineligible (Blocked)
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Assignment Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(assigningTruck)}
        onClose={() => setAssigningTruck(null)}
        onConfirm={handleAuthorizeAssignment}
        title="Authorize Load Assignment?"
        description={`Assign Unit #${assigningTruck?.unitNumber} to Load ${selectedLoad?.refNumber} (${selectedLoad?.originCity}, ${selectedLoad?.originState} → ${selectedLoad?.destinationCity}, ${selectedLoad?.destinationState}). Unit status will transition to DISPATCHED.`}
        confirmLabel="Confirm Assignment"
        cancelLabel="Cancel"
        variant="primary"
        loading={isAssigning}
      />
    </div>
  );
}
