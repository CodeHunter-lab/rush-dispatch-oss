"use client";

import React, { useState, useEffect } from "react";
import {
  Truck,
  Plus,
  Search,
  Filter,
  MapPin,
  Gauge,
  MoreVertical,
  Trash2,
  Edit2,
  CheckCircle,
  AlertCircle,
  ShieldCheck,
} from "lucide-react";
import { TruckUnit, EquipmentType, TruckStatus } from "@/lib/types";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { CardSkeleton } from "@/components/ui/Skeleton";

export default function FleetPage() {
  const { toast } = useToast();
  const [trucks, setTrucks] = useState<TruckUnit[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingTruck, setEditingTruck] = useState<TruckUnit | null>(null);
  const [truckToDelete, setTruckToDelete] = useState<TruckUnit | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form state
  const [unitNumber, setUnitNumber] = useState("");
  const [name, setName] = useState("");
  const [truckType, setTruckType] = useState("Semi Sleeper");
  const [equipmentType, setEquipmentType] = useState<EquipmentType>("DRY_VAN");
  const [payloadCapacity, setPayloadCapacity] = useState("45000");
  const [currentCity, setCurrentCity] = useState("Dallas");
  const [currentState, setCurrentState] = useState("TX");
  const [homeBaseCity, setHomeBaseCity] = useState("Chicago");
  const [homeBaseState, setHomeBaseState] = useState("IL");
  const [status, setStatus] = useState<TruckStatus>("AVAILABLE");
  const [maxDeadhead, setMaxDeadhead] = useState("150");
  const [fuelMpg, setFuelMpg] = useState("6.5");
  const [notes, setNotes] = useState("");

  const refreshTrucks = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/trucks");
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to load fleet units from database");
      }
      const data = await res.json();
      setTrucks(data);
      // Sync with localStorage for any other client modules
      try {
        localStorage.setItem("rush_trucks", JSON.stringify(data));
      } catch {}
    } catch (err: any) {
      console.error("Error loading trucks:", err);
      toast.error("Could not load fleet", err.message || "Failed to fetch trucks from database");
      try {
        const cached = localStorage.getItem("rush_trucks");
        if (cached) {
          setTrucks(JSON.parse(cached));
        }
      } catch {}
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshTrucks();
    const handleStorageChange = () => refreshTrucks();
    window.addEventListener("rush-data-changed", handleStorageChange);
    return () => window.removeEventListener("rush-data-changed", handleStorageChange);
  }, []);

  const openAddModal = () => {
    setEditingTruck(null);
    setFormError(null);
    setUnitNumber("");
    setName("");
    setTruckType("Semi Sleeper");
    setEquipmentType("DRY_VAN");
    setPayloadCapacity("45000");
    setCurrentCity("Dallas");
    setCurrentState("TX");
    setHomeBaseCity("Chicago");
    setHomeBaseState("IL");
    setStatus("AVAILABLE");
    setMaxDeadhead("150");
    setFuelMpg("6.5");
    setNotes("");
    setIsAddModalOpen(true);
  };

  const openEditModal = (truck: TruckUnit) => {
    setEditingTruck(truck);
    setFormError(null);
    setUnitNumber(truck.unitNumber);
    setName(truck.name);
    setTruckType(truck.truckType);
    setEquipmentType(truck.equipmentType);
    setPayloadCapacity(truck.payloadCapacityLbs.toString());
    setCurrentCity(truck.currentLocationCity);
    setCurrentState(truck.currentLocationState);
    setHomeBaseCity(truck.homeBaseCity);
    setHomeBaseState(truck.homeBaseState);
    setStatus(truck.status);
    setMaxDeadhead(truck.maxDeadheadMiles.toString());
    setFuelMpg(truck.fuelMpg.toString());
    setNotes(truck.notes || "");
    setIsAddModalOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!unitNumber.trim()) {
      const msg = "Unit Number is required. Enter an identifying tractor/unit number.";
      setFormError(msg);
      toast.error("Unit Number is required", "Enter an identifying tractor/unit number.");
      return;
    }

    if (currentState.trim().length < 2 || homeBaseState.trim().length < 2) {
      const msg = "Please enter a valid 2-letter state code (e.g. TX, IL).";
      setFormError(msg);
      toast.error("State code required", msg);
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingTruck) {
        const payload = {
          name: name.trim() || `Unit #${unitNumber.trim()}`,
          truckType,
          equipmentType,
          trailerType: equipmentType === "DRY_VAN" ? "53ft Dry Van Standard" : "53ft Reefer",
          payloadCapacityLbs: parseInt(payloadCapacity, 10) || 45000,
          currentLocationCity: currentCity.trim(),
          currentLocationState: currentState.trim().toUpperCase(),
          homeBaseCity: homeBaseCity.trim(),
          homeBaseState: homeBaseState.trim().toUpperCase(),
          status,
          maxDeadheadMiles: parseInt(maxDeadhead, 10) || 150,
          fuelMpg: parseFloat(fuelMpg) || 6.5,
          notes: notes.trim() || undefined,
        };

        const res = await fetch(`/api/trucks/${editingTruck.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to update fleet unit.");
        }

        toast.success(
          `Unit #${unitNumber.trim()} Updated`,
          `Status is now ${status} staged in ${currentCity}, ${currentState.toUpperCase()}.`
        );
      } else {
        const payload = {
          unitNumber: unitNumber.trim(),
          name: name.trim() || `Unit #${unitNumber.trim()}`,
          truckType,
          equipmentType,
          trailerType: equipmentType === "DRY_VAN" ? "53ft Dry Van Standard" : "53ft Reefer",
          payloadCapacityLbs: parseInt(payloadCapacity, 10) || 45000,
          currentLocationCity: currentCity.trim(),
          currentLocationState: currentState.trim().toUpperCase(),
          homeBaseCity: homeBaseCity.trim(),
          homeBaseState: homeBaseState.trim().toUpperCase(),
          status,
          maxDeadheadMiles: parseInt(maxDeadhead, 10) || 150,
          fuelMpg: parseFloat(fuelMpg) || 6.5,
          notes: notes.trim() || undefined,
        };

        const res = await fetch("/api/trucks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to register fleet unit.");
        }

        toast.success(
          `Unit #${unitNumber.trim()} Registered`,
          "Successfully registered truck in database."
        );
      }

      window.dispatchEvent(new Event("rush-data-changed"));
      setIsAddModalOpen(false);
      await refreshTrucks();
    } catch (err: any) {
      const msg = err?.message || "Could not save truck details.";
      setFormError(msg);
      toast.error("Operation Failed", msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteTruck = async () => {
    if (!truckToDelete) return;
    setIsDeleting(true);

    try {
      const res = await fetch(`/api/trucks/${truckToDelete.id}`, {
        method: "DELETE",
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not delete fleet unit.");
      }

      toast.success(
        `Unit #${truckToDelete.unitNumber} Removed`,
        "The fleet unit has been deleted from persistent storage."
      );
      setTruckToDelete(null);
      window.dispatchEvent(new Event("rush-data-changed"));
      await refreshTrucks();
    } catch (err: any) {
      toast.error("Deletion Failed", err?.message || "Could not delete fleet unit.");
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredTrucks = trucks.filter((truck) => {
    const matchesFilter = filterType === "ALL" || truck.equipmentType === filterType;
    const matchesSearch =
      truck.unitNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      truck.currentLocationCity.toLowerCase().includes(searchTerm.toLowerCase()) ||
      truck.currentLocationState.toLowerCase().includes(searchTerm.toLowerCase()) ||
      truck.truckType.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">Fleet & Equipment Management</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 2
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Maintain semi-trucks, trailer equipment specs, driver pairings, operating regions, and fuel profiles.
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Fleet Unit</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search unit number, location, staging city, truck type..."
            className="w-full h-9 pl-9 pr-4 rounded-lg bg-navy-950 border border-border text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:border-primary"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-muted-foreground" />
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
          >
            <option value="ALL">All Equipment Types</option>
            <option value="DRY_VAN">53' Dry Van</option>
            <option value="REEFER">53' Reefer</option>
            <option value="FLATBED">Flatbed</option>
            <option value="STEP_DECK">Step Deck</option>
            <option value="POWER_ONLY">Power Only</option>
            <option value="BOX_TRUCK">Box Truck</option>
          </select>
        </div>
      </div>

      {/* Fleet Listing or Empty State */}
      {loading ? (
        <CardSkeleton count={3} />
      ) : filteredTrucks.length === 0 ? (
        <EmptyState
          icon={Truck}
          title={searchTerm ? "No Matching Fleet Units" : "No Fleet Units Registered"}
          description={
            searchTerm
              ? `No fleet units matched "${searchTerm}". Try adjusting your search query or equipment filter.`
              : "Register your tractor-trailer units with payload capacities and specs to enable deterministic load matching."
          }
          actionLabel={searchTerm ? "Clear Filters" : "Add First Fleet Unit"}
          onAction={() => {
            if (searchTerm) {
              setSearchTerm("");
              setFilterType("ALL");
            } else {
              openAddModal();
            }
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTrucks.map((truck) => (
            <div
              key={truck.id}
              className="rounded-xl border border-border bg-navy-900/40 p-4 space-y-3 hover:border-primary/40 transition-all flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white text-sm">Unit #{truck.unitNumber}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                        truck.status === "AVAILABLE"
                          ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                          : truck.status === "DISPATCHED"
                          ? "bg-primary/15 text-primary border-primary/30"
                          : "bg-amber-500/15 text-amber-400 border-amber-500/30"
                      }`}
                    >
                      {truck.status}
                    </span>
                  </div>
                  <ProvenanceBadge source="VERIFIED_FACT" size="sm" />
                </div>

                <div className="text-xs text-slate-300 font-medium">
                  {truck.truckType} • {truck.equipmentType}
                </div>

                <div className="p-2.5 rounded-lg bg-navy-950 border border-navy-800 text-xs space-y-1.5">
                  <div className="flex items-center justify-between text-zinc-400">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-primary" />
                      <span>Staging City:</span>
                    </span>
                    <span className="text-white font-medium">
                      {truck.currentLocationCity}, {truck.currentLocationState}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-zinc-400">
                    <span className="flex items-center gap-1">
                      <Gauge className="w-3.5 h-3.5 text-purple-400" />
                      <span>Payload Cap:</span>
                    </span>
                    <span className="text-white font-medium">
                      {truck.payloadCapacityLbs.toLocaleString()} lbs
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-zinc-400">
                    <span>Max Deadhead:</span>
                    <span className="text-white font-medium">{truck.maxDeadheadMiles} mi</span>
                  </div>
                </div>

                {truck.notes && (
                  <div className="text-[11px] text-zinc-400 italic bg-navy-950/40 p-2 rounded border border-navy-800/60">
                    "{truck.notes}"
                  </div>
                )}
              </div>

              {/* Card Footer Actions */}
              <div className="flex items-center justify-between pt-3 border-t border-border/60 text-[11px] text-zinc-400">
                <span>Base: {truck.homeBaseCity}, {truck.homeBaseState}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => openEditModal(truck)}
                    aria-label={`Edit Unit ${truck.unitNumber}`}
                    className="p-1 rounded hover:bg-navy-800 hover:text-white transition-colors"
                    title="Edit Unit Specs"
                  >
                    <Edit2 className="w-3.5 h-3.5 text-primary" />
                  </button>
                  <button
                    onClick={() => setTruckToDelete(truck)}
                    aria-label={`Delete Unit ${truck.unitNumber}`}
                    className="p-1 rounded hover:bg-rose-500/20 hover:text-rose-400 transition-colors"
                    title="Remove Unit"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-zinc-500 hover:text-rose-400" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Fleet Unit Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={editingTruck ? `Edit Unit #${editingTruck.unitNumber}` : "Add New Fleet Unit"}
        description="Configure tractor specifications, equipment type, staging location, and payload limit."
        icon={<Truck className="w-5 h-5 text-primary" />}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsAddModalOpen(false)}
              className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-slate-300 text-xs font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleFormSubmit}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 flex items-center gap-2 transition-all cursor-pointer"
            >
              {isSubmitting && (
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              )}
              <span>{isSubmitting ? "Saving..." : editingTruck ? "Save Changes" : "Register Unit"}</span>
            </button>
          </>
        }
      >
        <form onSubmit={handleFormSubmit} className="space-y-4">
          {formError && (
            <div role="alert" className="p-3 rounded-lg bg-destructive/10 border border-destructive/40 text-xs text-destructive flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Unit Number *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. 101, T-440"
                value={unitNumber}
                onChange={(e) => setUnitNumber(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Equipment Type
              </label>
              <select
                value={equipmentType}
                onChange={(e) => setEquipmentType(e.target.value as EquipmentType)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              >
                <option value="DRY_VAN">53' Dry Van</option>
                <option value="REEFER">53' Reefer</option>
                <option value="FLATBED">Flatbed</option>
                <option value="STEP_DECK">Step Deck</option>
                <option value="POWER_ONLY">Power Only</option>
                <option value="BOX_TRUCK">Box Truck</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Truck Model / Type
              </label>
              <input
                type="text"
                placeholder="e.g. Freightliner Cascadia"
                value={truckType}
                onChange={(e) => setTruckType(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TruckStatus)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              >
                <option value="AVAILABLE">AVAILABLE</option>
                <option value="RESERVED">RESERVED</option>
                <option value="DISPATCHED">DISPATCHED</option>
                <option value="IN_TRANSIT">IN TRANSIT</option>
                <option value="UNDER_MAINTENANCE">UNDER MAINTENANCE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Payload Capacity (lbs)
              </label>
              <input
                type="number"
                value={payloadCapacity}
                onChange={(e) => setPayloadCapacity(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Max Deadhead (miles)
              </label>
              <input
                type="number"
                value={maxDeadhead}
                onChange={(e) => setMaxDeadhead(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Current Staging Location
              </label>
              <div className="grid grid-cols-3 gap-1">
                <input
                  type="text"
                  required
                  placeholder="Dallas"
                  value={currentCity}
                  onChange={(e) => setCurrentCity(e.target.value)}
                  className="col-span-2 h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
                />
                <input
                  type="text"
                  required
                  placeholder="TX"
                  maxLength={2}
                  value={currentState}
                  onChange={(e) => setCurrentState(e.target.value)}
                  className="h-9 px-2 text-center rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary uppercase"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Home Base City/State
              </label>
              <div className="grid grid-cols-3 gap-1">
                <input
                  type="text"
                  required
                  placeholder="Chicago"
                  value={homeBaseCity}
                  onChange={(e) => setHomeBaseCity(e.target.value)}
                  className="col-span-2 h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
                />
                <input
                  type="text"
                  required
                  placeholder="IL"
                  maxLength={2}
                  value={homeBaseState}
                  onChange={(e) => setHomeBaseState(e.target.value)}
                  className="h-9 px-2 text-center rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary uppercase"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Dispatcher Notes
            </label>
            <input
              type="text"
              placeholder="e.g. New tires installed; preferred driver assigned."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(truckToDelete)}
        onClose={() => setTruckToDelete(null)}
        onConfirm={handleDeleteTruck}
        title="Remove Fleet Unit?"
        description={`Are you sure you want to remove Unit #${truckToDelete?.unitNumber} (${truckToDelete?.truckType})? This tractor will no longer be considered for automated matching.`}
        confirmLabel="Remove Unit"
        cancelLabel="Keep Unit"
        variant="danger"
        loading={isDeleting}
      />
    </div>
  );
}
