"use client";

import React, { useState } from "react";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";
import { TimezoneBar } from "./TimezoneBar";
import { Truck, ClipboardList } from "lucide-react";
import { addLoad } from "@/lib/data/store";
import { EquipmentType } from "@/lib/types";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { toast } = useToast();
  const [modalType, setModalType] = useState<"truck" | "load" | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Quick Truck form state
  const [unitNumber, setUnitNumber] = useState("");
  const [truckType, setTruckType] = useState("Sleeper Cab Semi");
  const [equipmentType, setEquipmentType] = useState<EquipmentType>("DRY_VAN");
  const [payloadCapacity, setPayloadCapacity] = useState("45000");
  const [currentCity, setCurrentCity] = useState("Dallas");
  const [currentState, setCurrentState] = useState("TX");
  const [homeBaseCity, setHomeBaseCity] = useState("Chicago");
  const [homeBaseState, setHomeBaseState] = useState("IL");

  // Quick Load form state
  const [refNumber, setRefNumber] = useState("");
  const [brokerage, setBrokerage] = useState("");
  const [originCity, setOriginCity] = useState("");
  const [originState, setOriginState] = useState("IL");
  const [destCity, setDestCity] = useState("");
  const [destState, setDestState] = useState("TX");
  const [offeredRate, setOfferedRate] = useState("");
  const [loadedMiles, setLoadedMiles] = useState("");
  const [rawText, setRawText] = useState("");

  const handleAddTruckSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitNumber.trim()) {
      toast.error("Unit Number is required", "Please enter a valid tractor or fleet identifier.");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        unitNumber: unitNumber.trim(),
        name: `Unit #${unitNumber.trim()}`,
        truckType,
        equipmentType,
        trailerType: equipmentType === "DRY_VAN" ? "53ft Dry Van Standard" : "53ft Reefer",
        payloadCapacityLbs: parseInt(payloadCapacity, 10) || 45000,
        currentLocationCity: currentCity.trim(),
        currentLocationState: currentState.trim().toUpperCase(),
        homeBaseCity: homeBaseCity.trim(),
        homeBaseState: homeBaseState.trim().toUpperCase(),
        status: "AVAILABLE",
        maxDeadheadMiles: 120,
        fuelMpg: 6.5,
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
        `Fleet Unit #${unitNumber.trim()} Registered`,
        `Available for dispatch out of ${currentCity}, ${currentState.toUpperCase()}.`
      );

      setModalType(null);
      setUnitNumber("");
      window.dispatchEvent(new Event("rush-data-changed"));
    } catch (err: any) {
      toast.error("Failed to register fleet unit", err?.message || "An unexpected error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddLoadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refNumber.trim() || !originCity.trim() || !destCity.trim()) {
      toast.error(
        "Missing required fields",
        "Reference Number, Origin City, and Destination City are mandatory."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        refNumber: refNumber.trim(),
        brokerName: "Broker Rep",
        brokerageCompany: brokerage.trim() || "Independent Brokerage",
        rawListingText: rawText || "Direct broker dispatch entry",
        originCity: originCity.trim(),
        originState: originState.trim().toUpperCase() || "US",
        destinationCity: destCity.trim(),
        destinationState: destState.trim().toUpperCase() || "US",
        pickupDate: new Date().toISOString().split("T")[0],
        deliveryDate: new Date(Date.now() + 86400000).toISOString().split("T")[0],
        equipmentRequired: "DRY_VAN",
        commodity: "General Freight",
        weightLbs: 38000,
        loadedMiles: parseFloat(loadedMiles) || 0,
        loadedMilesProvenance: "USER_PROVIDED",
        offeredRate: parseFloat(offeredRate) || 0,
        rateProvenance: "USER_PROVIDED",
        stopsCount: 2,
        status: "UNDER_REVIEW",
      };

      const res = await fetch("/api/loads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save load draft");
      }

      addLoad(data);

      toast.success(
        `Load Ref #${refNumber.trim()} Captured`,
        `${originCity}, ${originState.toUpperCase()} → ${destCity}, ${destState.toUpperCase()}`
      );

      setModalType(null);
      setRefNumber("");
      setOriginCity("");
      setDestCity("");
      setOfferedRate("");
      setLoadedMiles("");
      setRawText("");
      setBrokerage("");
      window.dispatchEvent(new Event("rush-data-changed"));
    } catch (err: any) {
      toast.error("Failed to save load draft", err?.message || "An unexpected error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground antialiased overflow-x-hidden">
      {/* Live Clocks: US Timezones & Dispatcher Pakistan Time */}
      <TimezoneBar />

      {/* Main Top Header */}
      <Header
        onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
        onOpenQuickAction={(action) => {
          if (action === "truck") setModalType("truck");
          if (action === "load") setModalType("load");
        }}
      />

      {/* Body Area with Collapsible Sidebar & Content */}
      <div className="flex-1 flex overflow-hidden">
        <Sidebar mobileOpen={mobileMenuOpen} onCloseMobile={() => setMobileMenuOpen(false)} />

        <main className="flex-1 overflow-y-auto bg-navy-950/40 p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>

      {/* Quick Add Truck Modal */}
      <Modal
        isOpen={modalType === "truck"}
        onClose={() => setModalType(null)}
        title="Add New Fleet Unit"
        description="Register tractor or trailer capacity for deterministic dispatch matching."
        icon={<Truck className="w-5 h-5 text-primary" />}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setModalType(null)}
              className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-slate-300 text-xs font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleAddTruckSubmit}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 flex items-center gap-2 transition-all cursor-pointer"
            >
              {isSubmitting && (
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              )}
              <span>{isSubmitting ? "Registering..." : "Register Unit"}</span>
            </button>
          </>
        }
      >
        <form onSubmit={handleAddTruckSubmit} className="space-y-4">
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
                <option value="REEFER">53' Reefer (Refrigerated)</option>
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
                Home Base City/State
              </label>
              <div className="grid grid-cols-3 gap-1">
                <input
                  type="text"
                  value={homeBaseCity}
                  onChange={(e) => setHomeBaseCity(e.target.value)}
                  placeholder="Chicago"
                  className="col-span-2 h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
                />
                <input
                  type="text"
                  value={homeBaseState}
                  onChange={(e) => setHomeBaseState(e.target.value)}
                  placeholder="IL"
                  maxLength={2}
                  className="h-9 px-2 text-center rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary uppercase"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Current Staging Location
            </label>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={currentCity}
                onChange={(e) => setCurrentCity(e.target.value)}
                placeholder="Dallas"
                className="col-span-2 h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
              <input
                type="text"
                value={currentState}
                onChange={(e) => setCurrentState(e.target.value)}
                placeholder="TX"
                maxLength={2}
                className="h-9 px-2 text-center rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary uppercase"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Quick Add Load Modal */}
      <Modal
        isOpen={modalType === "load"}
        onClose={() => setModalType(null)}
        title="Quick Enter Broker Load"
        description="Capture rate, equipment requirement, and route origins for load matching."
        icon={<ClipboardList className="w-5 h-5 text-primary" />}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setModalType(null)}
              className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-slate-300 text-xs font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleAddLoadSubmit}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 flex items-center gap-2 transition-all cursor-pointer"
            >
              {isSubmitting && (
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              )}
              <span>{isSubmitting ? "Saving..." : "Save Load Draft"}</span>
            </button>
          </>
        }
      >
        <form onSubmit={handleAddLoadSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Load Reference / ID *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. CHR-99201"
                value={refNumber}
                onChange={(e) => setRefNumber(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Brokerage Company
              </label>
              <input
                type="text"
                placeholder="e.g. C.H. Robinson, TQL"
                value={brokerage}
                onChange={(e) => setBrokerage(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Origin (City, State) *
              </label>
              <div className="grid grid-cols-3 gap-1">
                <input
                  type="text"
                  required
                  placeholder="Chicago"
                  value={originCity}
                  onChange={(e) => setOriginCity(e.target.value)}
                  className="col-span-2 h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
                />
                <input
                  type="text"
                  required
                  placeholder="IL"
                  maxLength={2}
                  value={originState}
                  onChange={(e) => setOriginState(e.target.value)}
                  className="h-9 px-2 text-center rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary uppercase"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Destination (City, State) *
              </label>
              <div className="grid grid-cols-3 gap-1">
                <input
                  type="text"
                  required
                  placeholder="Dallas"
                  value={destCity}
                  onChange={(e) => setDestCity(e.target.value)}
                  className="col-span-2 h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
                />
                <input
                  type="text"
                  required
                  placeholder="TX"
                  maxLength={2}
                  value={destState}
                  onChange={(e) => setDestState(e.target.value)}
                  className="h-9 px-2 text-center rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary uppercase"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Offered Rate ($)
              </label>
              <input
                type="number"
                placeholder="e.g. 2400"
                value={offeredRate}
                onChange={(e) => setOfferedRate(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Loaded Miles (Broker estimate)
              </label>
              <input
                type="number"
                placeholder="e.g. 920"
                value={loadedMiles}
                onChange={(e) => setLoadedMiles(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-xs text-white focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Pasted Broker Listing / Notes
            </label>
            <textarea
              rows={2}
              placeholder="Paste raw email, text or DAT/Truckstop excerpt..."
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              className="w-full p-2.5 rounded-lg bg-navy-950 border border-border text-xs text-white placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
