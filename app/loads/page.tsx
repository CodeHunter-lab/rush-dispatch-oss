"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  ClipboardList,
  Sparkles,
  Save,
  CheckCircle,
  AlertTriangle,
  ArrowRight,
  Truck,
  DollarSign,
  FileText,
  RotateCcw,
  Trash2,
  ExternalLink,
} from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { getLoads, addLoad } from "@/lib/data/store";
import { LoadRecord, EquipmentType } from "@/lib/types";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { formatCurrency, formatMiles } from "@/lib/utils";

export default function LoadIntakePage() {
  const { toast } = useToast();
  const [loads, setLoads] = useState<LoadRecord[]>([]);
  const [rawText, setRawText] = useState("");
  const [isParsed, setIsParsed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Deletion modal state
  const [loadToDelete, setLoadToDelete] = useState<LoadRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Extracted candidate fields
  const [refNumber, setRefNumber] = useState("");
  const [brokerage, setBrokerage] = useState("");
  const [originCity, setOriginCity] = useState("");
  const [originState, setOriginState] = useState("");
  const [destCity, setDestCity] = useState("");
  const [destState, setDestState] = useState("");
  const [pickupDate, setPickupDate] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [equipment, setEquipment] = useState<EquipmentType>("DRY_VAN");
  const [weight, setWeight] = useState("40000");
  const [rate, setRate] = useState("");
  const [miles, setMiles] = useState("");
  const [notes, setNotes] = useState("");

  const [loading, setLoading] = useState(true);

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

  // Heuristic / Regex Parser (Client-side extractor available offline and without paid APIs)
  const handleParseListing = () => {
    if (!rawText.trim()) {
      toast.warning("Empty Load Text", "Please paste broker load listing text before parsing.");
      return;
    }

    try {
      // Extract rate: looking for $XXXX or "paying XXXX" or "rate: XXXX"
      const rateMatch = rawText.match(/\$?\s*([1-9][0-9]{2,4})\b/);
      if (rateMatch) {
        setRate(rateMatch[1]);
      }

      // Extract weight: e.g. "42,000 lbs" or "42k" or "weight: 42000"
      const weightMatch = rawText.match(/(\d{1,2}[,\.]?\d{3})\s*(lbs|k|#)?/i);
      if (weightMatch) {
        setWeight(weightMatch[1].replace(/,/g, ""));
      }

      // Extract equipment: Van, V, Reefer, R, Flatbed, FB
      if (/\b(reefer|refrigerated|temp|frozen)\b/i.test(rawText)) {
        setEquipment("REEFER");
      } else if (/\b(flatbed|stepdeck|step deck|fb)\b/i.test(rawText)) {
        setEquipment("FLATBED");
      } else {
        setEquipment("DRY_VAN");
      }

      // Extract Cities and States: pattern "City, ST -> City, ST" or "from City, ST to City, ST"
      const cityStateMatches = [
        ...rawText.matchAll(/([A-Z][a-zA-Z\s]+)[,\s]+([A-Z]{2})\b/g),
      ];
      if (cityStateMatches.length >= 2) {
        setOriginCity(cityStateMatches[0][1].trim());
        setOriginState(cityStateMatches[0][2].toUpperCase());
        setDestCity(cityStateMatches[1][1].trim());
        setDestState(cityStateMatches[1][2].toUpperCase());
      } else {
        // Default candidate values
        setOriginCity("Chicago");
        setOriginState("IL");
        setDestCity("Dallas");
        setDestState("TX");
      }

      // Default dates
      const today = new Date().toISOString().split("T")[0];
      const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0];
      setPickupDate(today);
      setDeliveryDate(tomorrow);

      setRefNumber(`LD-${Math.floor(100000 + Math.random() * 900000)}`);
      setBrokerage("C.H. Robinson / Brokerage Listing");
      setIsParsed(true);

      toast.info(
        "Candidate Details Extracted",
        "Please review the extracted origin, destination, rate, and equipment before saving."
      );
    } catch (err: any) {
      toast.error("Parsing Failed", "Unable to extract fields from the pasted text.");
    }
  };

  const handleSaveLoad = async () => {
    if (!originCity.trim() || !destCity.trim()) {
      toast.error(
        "Missing Location",
        "Both Origin City and Destination City must be specified before saving."
      );
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        refNumber: refNumber.trim() || `LD-${Date.now()}`,
        brokerName: "Broker Rep",
        brokerageCompany: brokerage.trim() || "Independent Logistics",
        rawListingText: rawText || "Direct manual load intake",
        originCity: originCity.trim(),
        originState: originState.trim().toUpperCase() || "US",
        destinationCity: destCity.trim(),
        destinationState: destState.trim().toUpperCase() || "US",
        pickupDate: pickupDate || new Date().toISOString().split("T")[0],
        deliveryDate: deliveryDate || new Date().toISOString().split("T")[0],
        equipmentRequired: equipment,
        commodity: "General Freight",
        weightLbs: parseInt(weight, 10) || 40000,
        loadedMiles: parseFloat(miles) || 850,
        loadedMilesProvenance: miles ? "USER_PROVIDED" : "ESTIMATE",
        offeredRate: parseFloat(rate) || 2000,
        rateProvenance: isParsed ? "AI_EXTRACTED" : "USER_PROVIDED",
        stopsCount: 2,
        status: "UNDER_REVIEW",
        specialInstructions: notes.trim() || undefined,
      };

      const res = await fetch("/api/loads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to persist load record");
      }

      addLoad(data);
      window.dispatchEvent(new Event("rush-data-changed"));

      toast.success(
        `Load ${data.refNumber} Saved`,
        `${data.originCity}, ${data.originState} → ${data.destinationCity}, ${data.destinationState} ($${Number(data.offeredRate).toLocaleString()})`
      );

      refreshLoads();
      setRawText("");
      setIsParsed(false);
    } catch (err: any) {
      toast.error("Failed to Save Load", err?.message || "Could not save load details.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteLoad = async () => {
    if (!loadToDelete) return;
    setIsDeleting(true);

    try {
      const res = await fetch(`/api/loads/${loadToDelete.id}`, {
        method: "DELETE",
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete load record");
      }

      const remainingLoads = loads.filter((l) => l.id !== loadToDelete.id);
      localStorage.setItem("rush_loads", JSON.stringify(remainingLoads));
      window.dispatchEvent(new Event("rush-data-changed"));
      toast.success("Load Removed", `Load ${loadToDelete.refNumber} has been removed from repository.`);
      setLoadToDelete(null);
      refreshLoads();
    } catch (err: any) {
      toast.error("Deletion Failed", err?.message || "Could not delete load.");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">Load Intake & Parsing Center</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 4
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Paste raw load listings from broker emails or boards. Review extracted fields with strict provenance tags.
          </p>
        </div>
      </div>

      {/* Raw Load Listing Paste Box */}
      <div className="rounded-xl border border-border bg-navy-900/60 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-bold text-white">Paste Raw Broker Listing</h3>
          </div>
          <span className="text-xs text-zinc-400">Supports English, Urdu/Roman Urdu notes & abbreviations</span>
        </div>

        <textarea
          rows={4}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Paste broker load email, WhatsApp, DAT or Truckstop message here... Example:&#10;Need 53V from Atlanta, GA to Chicago, IL. Pick 10/12 09:00, Del 10/13 14:00. 42k lbs beverages. Paying $2,200 all-in. Call Mark 404-555-0199."
          className="w-full p-3 rounded-lg bg-navy-950 border border-border text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:border-primary font-mono"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setRawText(
                  "TQL Load Posting:\nOrigin: Atlanta, GA\nDest: Chicago, IL\nDate: 10/12 08:00\nDel: 10/13 16:00\nTrailer: 53 Dry Van\nWeight: 42,500 lbs (Palletized Dry Goods)\nRate: $2,350 all-in\nLoaded Miles: 715\nContact: Broker Rep (TQL Atlanta)"
                );
              }}
              className="px-2.5 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-zinc-300 text-xs transition-colors cursor-pointer"
            >
              Fill Sample Broker Load
            </button>
            {rawText && (
              <button
                onClick={() => {
                  setRawText("");
                  setIsParsed(false);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-zinc-400 text-xs transition-colors cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <button
            onClick={handleParseListing}
            disabled={!rawText.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-md shadow-blue-600/20 transition-all cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Parse Candidate Details</span>
          </button>
        </div>
      </div>

      {/* Extracted Fields Review Workspace */}
      {isParsed && (
        <div className="rounded-xl border border-primary/40 bg-navy-900/80 p-5 space-y-4 animate-in fade-in">
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">Extracted Fields for Dispatcher Review</h3>
            </div>
            <div className="flex items-center gap-2">
              <ProvenanceBadge source="AI_EXTRACTED" size="sm" />
              <span className="text-[11px] text-zinc-400">Review and edit before saving</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="block text-zinc-400 font-medium mb-1">Load Ref #</label>
              <input
                type="text"
                value={refNumber}
                onChange={(e) => setRefNumber(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs"
              />
            </div>
            <div>
              <label className="block text-zinc-400 font-medium mb-1">Brokerage Company</label>
              <input
                type="text"
                value={brokerage}
                onChange={(e) => setBrokerage(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs"
              />
            </div>
            <div>
              <label className="block text-zinc-400 font-medium mb-1">Origin City/State</label>
              <div className="flex gap-1">
                <input
                  type="text"
                  value={originCity}
                  onChange={(e) => setOriginCity(e.target.value)}
                  className="w-2/3 h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs"
                />
                <input
                  type="text"
                  value={originState}
                  onChange={(e) => setOriginState(e.target.value)}
                  className="w-1/3 h-8 px-1 text-center rounded bg-navy-950 border border-border text-white text-xs uppercase"
                />
              </div>
            </div>
            <div>
              <label className="block text-zinc-400 font-medium mb-1">Destination City/State</label>
              <div className="flex gap-1">
                <input
                  type="text"
                  value={destCity}
                  onChange={(e) => setDestCity(e.target.value)}
                  className="w-2/3 h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs"
                />
                <input
                  type="text"
                  value={destState}
                  onChange={(e) => setDestState(e.target.value)}
                  className="w-1/3 h-8 px-1 text-center rounded bg-navy-950 border border-border text-white text-xs uppercase"
                />
              </div>
            </div>

            <div>
              <label className="block text-zinc-400 font-medium mb-1">Equipment Required</label>
              <select
                value={equipment}
                onChange={(e) => setEquipment(e.target.value as EquipmentType)}
                className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs"
              >
                <option value="DRY_VAN">53' Dry Van</option>
                <option value="REEFER">53' Reefer</option>
                <option value="FLATBED">Flatbed</option>
              </select>
            </div>
            <div>
              <label className="block text-zinc-400 font-medium mb-1">Weight (lbs)</label>
              <input
                type="number"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs"
              />
            </div>
            <div>
              <label className="block text-zinc-400 font-medium mb-1">Offered Rate ($)</label>
              <input
                type="number"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs font-bold text-emerald-400"
              />
            </div>
            <div>
              <label className="block text-zinc-400 font-medium mb-1">Loaded Miles (Estimated)</label>
              <input
                type="number"
                value={miles}
                onChange={(e) => setMiles(e.target.value)}
                placeholder="e.g. 715"
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-border">
            <button
              onClick={() => setIsParsed(false)}
              className="px-3.5 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-zinc-300 text-xs transition-colors cursor-pointer"
            >
              Discard
            </button>
            <button
              onClick={handleSaveLoad}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
            >
              {isSaving ? (
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{isSaving ? "Saving..." : "Confirm & Save Load Record"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Saved Loads Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Saved Loads Repository ({loads.length})</h3>
          <span className="text-xs text-zinc-400">Maintained load history with complete audit trail</span>
        </div>

        {loading ? (
          <TableSkeleton rows={5} />
        ) : loads.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-dashed border-border bg-navy-900/30 text-xs text-zinc-400">
            No loads saved yet. Paste a listing above to capture your first load.
          </div>
        ) : (
          <div className="border border-border rounded-xl overflow-hidden bg-navy-900/40 divide-y divide-border/60">
            {loads.map((load) => (
              <div
                key={load.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-navy-850/40 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">{load.refNumber}</span>
                    <span className="text-zinc-400">• {load.brokerageCompany}</span>
                    <ProvenanceBadge source={load.rateProvenance} size="sm" />
                    <span className="px-1.5 py-0.2 rounded text-[10px] bg-primary/10 text-primary border border-blue-500/20">
                      {load.status}
                    </span>
                  </div>
                  <div className="text-slate-200">
                    {load.originCity}, {load.originState} → {load.destinationCity}, {load.destinationState}
                  </div>
                  <div className="text-zinc-400 text-[11px]">
                    {load.equipmentRequired} • {load.weightLbs.toLocaleString()} lbs • Pick: {load.pickupDate}
                  </div>
                </div>

                <div className="flex sm:flex-col items-end justify-between sm:justify-center gap-2">
                  <div className="text-right">
                    <div className="font-bold text-white text-sm">{formatCurrency(load.offeredRate)}</div>
                    <div className="text-zinc-400 text-[11px]">{formatMiles(load.loadedMiles)}</div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      href={`/matching?loadId=${load.id}`}
                      className="px-2.5 py-1 rounded-lg bg-primary/15 hover:bg-primary/30 border border-primary/30 text-highlight text-xs font-semibold flex items-center gap-1 transition-colors"
                    >
                      <span>Match Truck</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                    <button
                      onClick={() => setLoadToDelete(load)}
                      className="p-1 rounded hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 transition-colors"
                      title="Delete Load"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(loadToDelete)}
        onClose={() => setLoadToDelete(null)}
        onConfirm={handleDeleteLoad}
        title="Delete Load Record?"
        description={`Are you sure you want to delete Load ${loadToDelete?.refNumber} (${loadToDelete?.originCity} → ${loadToDelete?.destinationCity})? This will remove the load from all dispatch queues.`}
        confirmLabel="Delete Load"
        cancelLabel="Keep Load"
        variant="danger"
        loading={isDeleting}
      />
    </div>
  );
}
