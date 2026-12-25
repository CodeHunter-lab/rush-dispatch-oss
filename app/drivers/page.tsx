"use client";

import React, { useState, useEffect } from "react";
import {
  Users,
  Plus,
  ShieldCheck,
  Phone,
  Mail,
  Truck,
  Search,
  CheckCircle2,
  XCircle,
  Edit2,
  Trash2,
  MapPin,
  AlertCircle,
  Clock,
  ShieldAlert,
  AlertTriangle,
  Timer,
} from "lucide-react";
import { DriverRecord, TruckUnit } from "@/lib/types";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { CardSkeleton } from "@/components/ui/Skeleton";

export default function DriversPage() {
  const { toast } = useToast();
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [trucks, setTrucks] = useState<TruckUnit[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<DriverRecord | null>(null);
  const [driverToDelete, setDriverToDelete] = useState<DriverRecord | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form states
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [homeBase, setHomeBase] = useState("");
  const [assignedTruckId, setAssignedTruckId] = useState("");
  const [licenseVerified, setLicenseVerified] = useState(true);
  const [medicalCertVerified, setMedicalCertVerified] = useState(true);
  const [notes, setNotes] = useState("");

  // HOS Driver Configuration
  const [hosRuleSet, setHosRuleSet] = useState<"70_8" | "60_7">("70_8");
  const [isShortHaul, setIsShortHaul] = useState(false);
  const [hasSleeperBerth, setHasSleeperBerth] = useState(true);
  const [adverseConditionsActive, setAdverseConditionsActive] = useState(false);

  // Duty Log Modal States
  const [isLogModalOpen, setIsLogModalOpen] = useState(false);
  const [loggingDriver, setLoggingDriver] = useState<DriverRecord | null>(null);
  const [logStatus, setLogStatus] = useState<"OFF_DUTY" | "SLEEPER_BERTH" | "DRIVING" | "ON_DUTY_NOT_DRIVING">("DRIVING");
  const [logStartTime, setLogStartTime] = useState("");
  const [logEndTime, setLogEndTime] = useState("");
  const [logCity, setLogCity] = useState("");
  const [logState, setLogState] = useState("");
  const [logRemarks, setLogRemarks] = useState("");
  const [logIsSimulated, setLogIsSimulated] = useState(true);
  const [isSubmittingLog, setIsSubmittingLog] = useState(false);

  const refreshDrivers = async () => {
    setLoading(true);
    try {
      const [driversRes, trucksRes] = await Promise.all([
        fetch("/api/drivers"),
        fetch("/api/trucks"),
      ]);

      if (driversRes.ok) {
        const driversData = await driversRes.json();
        setDrivers(driversData);
        try {
          localStorage.setItem("rush_drivers", JSON.stringify(driversData));
        } catch {}
      } else {
        const err = await driversRes.json().catch(() => ({}));
        throw new Error(err.error || "Failed to load drivers");
      }

      if (trucksRes.ok) {
        const trucksData = await trucksRes.json();
        setTrucks(trucksData);
      }
    } catch (err: any) {
      console.error("Error loading driver data:", err);
      toast.error("Could not load drivers", err.message || "Failed to fetch drivers from database");
      try {
        const cached = localStorage.getItem("rush_drivers");
        if (cached) setDrivers(JSON.parse(cached));
      } catch {}
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshDrivers();
    const handleStorageChange = () => refreshDrivers();
    window.addEventListener("rush-data-changed", handleStorageChange);
    return () => window.removeEventListener("rush-data-changed", handleStorageChange);
  }, []);

  const toDateTimeLocal = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const openAddModal = () => {
    setEditingDriver(null);
    setFullName("");
    setPhone("");
    setEmail("");
    setHomeBase("Chicago, IL");
    setAssignedTruckId(trucks[0]?.id || "");
    setLicenseVerified(true);
    setMedicalCertVerified(true);
    setNotes("");
    setHosRuleSet("70_8");
    setIsShortHaul(false);
    setHasSleeperBerth(true);
    setAdverseConditionsActive(false);
    setIsModalOpen(true);
  };

  const openEditModal = (driver: DriverRecord) => {
    setEditingDriver(driver);
    setFullName(driver.fullName);
    setPhone(driver.phone);
    setEmail(driver.email || "");
    setHomeBase(driver.homeBase);
    setAssignedTruckId(driver.assignedTruckId || "");
    setLicenseVerified(driver.licenseVerified);
    setMedicalCertVerified(driver.medicalCertVerified);
    setNotes(driver.notes || "");
    setHosRuleSet(driver.hosRuleSet || "70_8");
    setIsShortHaul(Boolean(driver.isShortHaul));
    setHasSleeperBerth(driver.hasSleeperBerth !== false);
    setAdverseConditionsActive(Boolean(driver.adverseConditionsActive));
    setIsModalOpen(true);
  };

  const openDutyLogModal = (driver: DriverRecord) => {
    setLoggingDriver(driver);
    setLogStatus("DRIVING");
    setLogStartTime(toDateTimeLocal(new Date()));
    setLogEndTime("");
    setLogCity(driver.currentLocation ? driver.currentLocation.split(",")[0]?.trim() || "" : "");
    setLogState(driver.currentLocation ? driver.currentLocation.split(",")[1]?.trim() || "" : "");
    setLogRemarks("");
    setLogIsSimulated(true);
    setIsLogModalOpen(true);
  };

  const handleSubmitDutyLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loggingDriver) return;
    setIsSubmittingLog(true);

    try {
      const payload = {
        status: logStatus,
        startTime: new Date(logStartTime).toISOString(),
        endTime: logEndTime ? new Date(logEndTime).toISOString() : null,
        locationCity: logCity.trim() || null,
        locationState: logState.trim() || null,
        remarks: logRemarks.trim() || null,
        isSimulated: logIsSimulated,
        dataSource: logIsSimulated ? "SIMULATED" : "MANUAL",
      };

      const res = await fetch(`/api/drivers/${loggingDriver.id}/duty-logs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to log duty status.");
      }

      toast.success("Duty Status Logged", `Updated HOS duty status for ${loggingDriver.fullName}.`);
      setIsLogModalOpen(false);
      window.dispatchEvent(new Event("rush-data-changed"));
      await refreshDrivers();
    } catch (err: any) {
      toast.error("Logging Failed", err?.message || "Could not save duty log.");
    } finally {
      setIsSubmittingLog(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!fullName.trim() || !phone.trim() || !homeBase.trim()) {
      toast.error("Missing required fields", "Driver Name, Phone, and Home Base are required.");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        homeBase: homeBase.trim(),
        assignedTruckId: assignedTruckId || null,
        licenseVerified,
        medicalCertVerified,
        notes: notes.trim() || undefined,
        hosRuleSet,
        isShortHaul,
        hasSleeperBerth,
        adverseConditionsActive,
      };

      if (editingDriver) {
        const res = await fetch(`/api/drivers/${editingDriver.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to update driver profile.");
        }

        toast.success("Driver Profile Updated", `${fullName.trim()} details have been saved.`);
      } else {
        const res = await fetch("/api/drivers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to register driver.");
        }

        toast.success(
          "Driver Registered",
          `${fullName.trim()} registered in persistent database.`
        );
      }

      window.dispatchEvent(new Event("rush-data-changed"));
      setIsModalOpen(false);
      await refreshDrivers();
    } catch (err: any) {
      toast.error("Operation Failed", err?.message || "Could not save driver record.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteDriver = async () => {
    if (!driverToDelete) return;
    setIsDeleting(true);

    try {
      const res = await fetch(`/api/drivers/${driverToDelete.id}`, {
        method: "DELETE",
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not delete driver record.");
      }

      toast.success("Driver Removed", `${driverToDelete.fullName} has been removed from persistent storage.`);
      setDriverToDelete(null);
      window.dispatchEvent(new Event("rush-data-changed"));
      await refreshDrivers();
    } catch (err: any) {
      toast.error("Deletion Failed", err?.message || "Could not delete driver record.");
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredDrivers = drivers.filter((d) => {
    const assignedUnit = d.assignedTruck?.unitNumber || d.assignedTruckUnit || "";
    return (
      d.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      d.homeBase.toLowerCase().includes(searchTerm.toLowerCase()) ||
      assignedUnit.toLowerCase().includes(searchTerm.toLowerCase())
    );
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">Driver Records & Compliance</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 3
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Maintain driver contact details, CDL and DOT medical verification, and equipment assignments.
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Driver</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search driver by name, home base, unit #..."
          className="w-full h-9 pl-9 pr-4 rounded-lg bg-navy-950 border border-border text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:border-primary"
        />
      </div>

      {/* Driver List or Empty State */}
      {loading ? (
        <CardSkeleton count={3} />
      ) : filteredDrivers.length === 0 ? (
        <EmptyState
          icon={Users}
          title={searchTerm ? "No Matching Drivers Found" : "No Driver Records Saved"}
          description={
            searchTerm
              ? `No drivers matched "${searchTerm}". Try a different name or staging city.`
              : "Register professional drivers with verified CDL credentials to pair with tractor units."
          }
          actionLabel={searchTerm ? "Clear Search" : "Register First Driver"}
          onAction={() => {
            if (searchTerm) {
              setSearchTerm("");
            } else {
              openAddModal();
            }
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDrivers.map((driver) => (
            <div
              key={driver.id}
              className="rounded-xl border border-border bg-navy-900/40 p-4 space-y-3 hover:border-primary/40 transition-all flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white text-sm">{driver.fullName}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                        driver.isAvailable
                          ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                          : "bg-amber-500/15 text-amber-400 border-amber-500/30"
                      }`}
                    >
                      {driver.isAvailable ? "STANDBY" : "ON ROUTE"}
                    </span>
                  </div>
                  <ProvenanceBadge source="VERIFIED_FACT" size="sm" />
                </div>

                <div className="p-2.5 rounded-lg bg-navy-950 border border-navy-800 text-xs space-y-1.5">
                  <div className="flex items-center gap-2 text-zinc-300">
                    <Phone className="w-3.5 h-3.5 text-primary" />
                    <span>{driver.phone}</span>
                  </div>
                  {driver.email && (
                    <div className="flex items-center gap-2 text-zinc-400">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <span className="truncate">{driver.email}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-zinc-400">
                    <MapPin className="w-3.5 h-3.5 text-purple-400" />
                    <span>Home Base: {driver.homeBase}</span>
                  </div>
                  {(driver.assignedTruck?.unitNumber || driver.assignedTruckUnit) && (
                    <div className="flex items-center gap-2 text-highlight font-medium pt-1 border-t border-navy-800/80">
                      <Truck className="w-3.5 h-3.5 text-primary" />
                      <span>Paired with Unit #{driver.assignedTruck?.unitNumber || driver.assignedTruckUnit}</span>
                    </div>
                  )}
                </div>

                {/* Compliance Verification Tags */}
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                      driver.licenseVerified
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                        : "bg-rose-500/10 text-rose-400 border-rose-500/30"
                    }`}
                  >
                    {driver.licenseVerified ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : (
                      <XCircle className="w-3 h-3" />
                    )}
                    <span>CDL Verified</span>
                  </span>

                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                      driver.medicalCertVerified
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                        : "bg-amber-500/10 text-amber-400 border-amber-500/30"
                    }`}
                  >
                    {driver.medicalCertVerified ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : (
                      <AlertCircle className="w-3 h-3" />
                    )}
                    <span>DOT Medical</span>
                  </span>
                </div>

                {/* HOS Real-Time Status & Clock Panel */}
                {driver.hosStatus && (
                  <div className="p-2.5 rounded-lg bg-navy-950/90 border border-navy-800 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-semibold text-white">
                        <Clock className="w-3.5 h-3.5 text-primary" />
                        <span>HOS Status:</span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          driver.hosStatus.currentStatus === "DRIVING"
                            ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                            : driver.hosStatus.currentStatus === "ON_DUTY_NOT_DRIVING"
                            ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                            : driver.hosStatus.currentStatus === "SLEEPER_BERTH"
                            ? "bg-indigo-500/15 text-indigo-400 border-indigo-500/30"
                            : "bg-zinc-500/15 text-zinc-400 border-zinc-500/30"
                        }`}
                      >
                        {driver.hosStatus.currentStatus?.replace(/_/g, " ")}
                      </span>
                    </div>

                    {/* 4 HOS Clocks */}
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      <div className="p-1.5 rounded bg-navy-900/60 border border-navy-800/80 flex justify-between">
                        <span className="text-zinc-400">Drive Left:</span>
                        <span className={`font-semibold ${driver.hosStatus.drivingHoursRemaining <= 1 ? "text-amber-400" : "text-white"}`}>
                          {driver.hosStatus.drivingHoursRemaining?.toFixed(1)}h / 11h
                        </span>
                      </div>
                      <div className="p-1.5 rounded bg-navy-900/60 border border-navy-800/80 flex justify-between">
                        <span className="text-zinc-400">Window:</span>
                        <span className={`font-semibold ${driver.hosStatus.dutyWindowHoursRemaining <= 1 ? "text-amber-400" : "text-white"}`}>
                          {driver.hosStatus.dutyWindowHoursRemaining?.toFixed(1)}h / 14h
                        </span>
                      </div>
                      <div className="p-1.5 rounded bg-navy-900/60 border border-navy-800/80 flex justify-between">
                        <span className="text-zinc-400">Cycle Left:</span>
                        <span className={`font-semibold ${driver.hosStatus.cycleHoursRemaining <= 5 ? "text-amber-400" : "text-white"}`}>
                          {driver.hosStatus.cycleHoursRemaining?.toFixed(1)}h / {driver.hosStatus.cycleLimitMinutes ? Math.round(driver.hosStatus.cycleLimitMinutes / 60) : 70}h
                        </span>
                      </div>
                      <div className="p-1.5 rounded bg-navy-900/60 border border-navy-800/80 flex justify-between">
                        <span className="text-zinc-400">30m Break:</span>
                        <span className="font-semibold text-white">
                          {driver.hosStatus.exceptionsApplied?.shortHaul
                            ? "Waived"
                            : driver.hosStatus.hoursUntilBreakRequired <= 0
                            ? "Required"
                            : `${driver.hosStatus.hoursUntilBreakRequired?.toFixed(1)}h`}
                        </span>
                      </div>
                    </div>

                    {/* HOS Badges and Alerts */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                      {driver.hosStatus.warnings?.includes("SIMULATED_LOGS_ACTIVE") && (
                        <span className="px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/30">
                          Simulated Logs (Non-Certified)
                        </span>
                      )}
                      {!driver.hosStatus.isCompliant && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 border border-rose-500/30 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />
                          <span>HOS Violation: {driver.hosStatus.violations?.[0]?.replace(/_/g, " ") || "Non-compliant"}</span>
                        </span>
                      )}
                      {driver.hosStatus.exceptionsApplied?.adverseConditions && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                          +2h Adverse Conditions
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {driver.notes && (
                  <div className="text-[11px] text-zinc-400 italic bg-navy-950/40 p-2 rounded border border-navy-800/60">
                    "{driver.notes}"
                  </div>
                )}
              </div>

              {/* Card Footer Actions */}
              <div className="flex items-center justify-between pt-3 border-t border-border/60">
                <button
                  onClick={() => openDutyLogModal(driver)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-navy-800 hover:bg-navy-700 text-primary hover:text-highlight text-[11px] font-semibold border border-blue-500/20 transition-colors cursor-pointer"
                  title="Log Duty Status / HOS Event"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Log HOS</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => openEditModal(driver)}
                    className="p-1.5 rounded hover:bg-navy-800 text-primary hover:text-highlight transition-colors"
                    title="Edit Driver Profile"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setDriverToDelete(driver)}
                    className="p-1.5 rounded hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 transition-colors"
                    title="Remove Driver"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Driver Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingDriver ? `Edit Driver: ${editingDriver.fullName}` : "Add New Driver"}
        description="Maintain contact safeguards, CDL qualification, and equipment pairing."
        icon={<Users className="w-5 h-5 text-primary" />}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-slate-300 text-xs font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmit}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 flex items-center gap-2 transition-all cursor-pointer"
            >
              {isSubmitting && (
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              )}
              <span>{isSubmitting ? "Saving..." : editingDriver ? "Save Changes" : "Register Driver"}</span>
            </button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Full Legal Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. John Doe"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Primary Phone *
              </label>
              <input
                type="tel"
                required
                placeholder="(555) 019-2834"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Email Address
              </label>
              <input
                type="email"
                placeholder="driver@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Home Base (City, ST) *
              </label>
              <input
                type="text"
                required
                placeholder="Chicago, IL"
                value={homeBase}
                onChange={(e) => setHomeBase(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Assigned Fleet Unit
            </label>
            <select
              value={assignedTruckId}
              onChange={(e) => setAssignedTruckId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
            >
              <option value="">No Unit Assigned (Unassigned Pool)</option>
              {trucks.map((t) => (
                <option key={t.id} value={t.id}>
                  Unit #{t.unitNumber} — {t.truckType} ({t.equipmentType})
                </option>
              ))}
            </select>
          </div>

          {/* HOS Configuration Section */}
          <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span>FMCSA Hours of Service (HOS) Configuration</span>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                HOS Cycle Rule Set
              </label>
              <select
                value={hosRuleSet}
                onChange={(e) => setHosRuleSet(e.target.value as "70_8" | "60_7")}
                className="w-full h-8 px-2.5 rounded-lg bg-navy-900 border border-border text-xs text-white focus:outline-none focus:border-primary"
              >
                <option value="70_8">70 Hours / 8 Days (Property-Carrying Standard)</option>
                <option value="60_7">60 Hours / 7 Days (Short Cycle)</option>
              </select>
            </div>

            <div className="space-y-2 pt-1 border-t border-navy-800/80">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={hasSleeperBerth}
                  onChange={(e) => setHasSleeperBerth(e.target.checked)}
                  className="rounded border-border text-blue-600 focus:ring-primary"
                />
                <span>Equipped with Sleeper Berth (Eligible for 8/2 and 7/3 Split Rest)</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={isShortHaul}
                  onChange={(e) => setIsShortHaul(e.target.checked)}
                  className="rounded border-border text-blue-600 focus:ring-primary"
                />
                <span>150-Air-Mile Short-Haul Exception (Waives mandatory 30m break)</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={adverseConditionsActive}
                  onChange={(e) => setAdverseConditionsActive(e.target.checked)}
                  className="rounded border-border text-blue-600 focus:ring-primary"
                />
                <span>Adverse Driving Conditions Active (+2h Drive & 14h Window Extension)</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border/60">
            <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
              <input
                type="checkbox"
                checked={licenseVerified}
                onChange={(e) => setLicenseVerified(e.target.checked)}
                className="rounded border-border text-blue-600 focus:ring-primary"
              />
              <span>CDL Class A Verified</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
              <input
                type="checkbox"
                checked={medicalCertVerified}
                onChange={(e) => setMedicalCertVerified(e.target.checked)}
                className="rounded border-border text-blue-600 focus:ring-primary"
              />
              <span>DOT Medical Card Active</span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Dispatcher / Operational Notes
            </label>
            <input
              type="text"
              placeholder="e.g. Clean record; experienced with reefer temperature monitoring."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </Modal>

      {/* Log Duty Status Modal */}
      {loggingDriver && (
        <Modal
          isOpen={isLogModalOpen}
          onClose={() => setIsLogModalOpen(false)}
          title={`Log HOS Duty Status: ${loggingDriver.fullName}`}
          description="Record or simulate a duty status transition compliant with FMCSA 49 CFR Part 395 rules."
          icon={<Clock className="w-5 h-5 text-primary" />}
          footer={
            <>
              <button
                type="button"
                disabled={isSubmittingLog}
                onClick={() => setIsLogModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-slate-300 text-xs font-semibold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmittingLog}
                onClick={handleSubmitDutyLog}
                className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 flex items-center gap-2 transition-all cursor-pointer"
              >
                {isSubmittingLog && (
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                )}
                <span>{isSubmittingLog ? "Recording..." : "Record Status Update"}</span>
              </button>
            </>
          }
        >
          <form onSubmit={handleSubmitDutyLog} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                New Duty Status *
              </label>
              <select
                value={logStatus}
                onChange={(e) => setLogStatus(e.target.value as any)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              >
                <option value="DRIVING">DRIVING (Behind the wheel)</option>
                <option value="ON_DUTY_NOT_DRIVING">ON DUTY (Not Driving - Inspection / Loading)</option>
                <option value="OFF_DUTY">OFF DUTY (Relieved of duty)</option>
                <option value="SLEEPER_BERTH">SLEEPER BERTH (Resting in berth)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Status Start Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={logStartTime}
                  onChange={(e) => setLogStartTime(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Status End Time (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={logEndTime}
                  onChange={(e) => setLogEndTime(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
                />
                <span className="text-[10px] text-zinc-500 mt-0.5 block">
                  Leave empty if this is the active ongoing status
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Location City
                </label>
                <input
                  type="text"
                  placeholder="e.g. Chicago"
                  value={logCity}
                  onChange={(e) => setLogCity(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Location State
                </label>
                <input
                  type="text"
                  placeholder="e.g. IL"
                  value={logState}
                  onChange={(e) => setLogState(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Remarks / Dispatcher Notes
              </label>
              <input
                type="text"
                placeholder="e.g. Pre-trip inspection complete, departing terminal."
                value={logRemarks}
                onChange={(e) => setLogRemarks(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>

            <div className="pt-2 border-t border-navy-800">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-purple-300">
                <input
                  type="checkbox"
                  checked={logIsSimulated}
                  onChange={(e) => setLogIsSimulated(e.target.checked)}
                  className="rounded border-border text-purple-600 focus:ring-purple-500"
                />
                <span>Simulated / Planning Entry (Labels as non-certified simulated data)</span>
              </label>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(driverToDelete)}
        onClose={() => setDriverToDelete(null)}
        onConfirm={handleDeleteDriver}
        title="Remove Driver Profile?"
        description={`Are you sure you want to remove ${driverToDelete?.fullName}? This driver will be unlinked from any assigned tractor unit.`}
        confirmLabel="Remove Driver"
        cancelLabel="Keep Profile"
        variant="danger"
        loading={isDeleting}
      />
    </div>
  );
}
