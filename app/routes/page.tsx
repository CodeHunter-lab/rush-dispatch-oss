"use client";

import React, { useState } from "react";
import { Navigation, MapPin, Gauge, ShieldAlert, ArrowRight, CheckCircle2, Copy, Check } from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { formatMiles } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";

export default function RoutesPage() {
  const { toast } = useToast();
  const [truckCity, setTruckCity] = useState("Chicago, IL");
  const [pickupCity, setPickupCity] = useState("Gary, IN");
  const [deliveryCity, setDeliveryCity] = useState("Atlanta, GA");
  const [deadheadMiles, setDeadheadMiles] = useState<number>(32);
  const [loadedMiles, setLoadedMiles] = useState<number>(710);
  const [provenance, setProvenance] = useState<"USER_PROVIDED" | "ESTIMATE">("USER_PROVIDED");
  const [isCopied, setIsCopied] = useState(false);

  const totalMiles = deadheadMiles + loadedMiles;
  const deadheadPercentage = totalMiles > 0 ? (deadheadMiles / totalMiles) * 100 : 0;

  const handleVerifyRoute = () => {
    if (!truckCity.trim() || !pickupCity.trim() || !deliveryCity.trim()) {
      toast.error("Please provide valid origin and delivery locations");
      return;
    }
    if (loadedMiles <= 0) {
      toast.warning("Loaded transit distance must be greater than 0 miles");
      return;
    }

    setProvenance("USER_PROVIDED");
    toast.success(`Route verified: ${deadheadMiles} mi deadhead + ${loadedMiles} mi loaded (${totalMiles} total)`);
  };

  const handleCopySummary = () => {
    const summary = `RUSH DISPATCH ROUTE VERIFICATION
Staging: ${truckCity}
Pickup: ${pickupCity} (Deadhead: ${deadheadMiles} mi)
Delivery: ${deliveryCity} (Loaded: ${loadedMiles} mi)
Total Distance: ${totalMiles} mi (${deadheadPercentage.toFixed(1)}% deadhead ratio)
Provenance: ${provenance}`;

    navigator.clipboard.writeText(summary);
    setIsCopied(true);
    toast.info("Route details copied to clipboard");
    setTimeout(() => setIsCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">Route, Mileage & Deadhead Engine</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 7
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Maintain strict provenance between broker-claimed miles, actual driving miles, and truck staging deadhead.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 border border-border text-zinc-300 text-xs font-medium transition-colors"
          >
            {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{isCopied ? "Copied" : "Copy Itinerary"}</span>
          </button>
          <button
            onClick={handleVerifyRoute}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-sm transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Verify Route</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Route Input Form */}
        <div className="lg:col-span-2 rounded-xl border border-border bg-navy-900/60 p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Navigation className="w-4 h-4 text-primary" />
            <span>Trip Leg Distance Verification</span>
          </h3>

          <div className="space-y-3 text-xs">
            <div className="p-3.5 rounded-lg bg-navy-950 border border-navy-800 space-y-2.5">
              <span className="font-semibold text-amber-400">Leg 1: Empty Deadhead (Truck Staging → Shipper Pickup)</span>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-400 mb-1">Current Truck Location</label>
                  <input
                    type="text"
                    value={truckCity}
                    onChange={(e) => setTruckCity(e.target.value)}
                    className="w-full h-8 px-2.5 rounded bg-navy-900 border border-border text-white text-xs focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Pickup Location</label>
                  <input
                    type="text"
                    value={pickupCity}
                    onChange={(e) => setPickupCity(e.target.value)}
                    className="w-full h-8 px-2.5 rounded bg-navy-900 border border-border text-white text-xs focus:outline-none focus:border-primary"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-zinc-400">Deadhead Distance:</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    value={deadheadMiles}
                    onChange={(e) => setDeadheadMiles(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-20 h-7 px-2 text-right rounded bg-navy-900 border border-border text-white text-xs focus:outline-none focus:border-primary font-semibold text-amber-400"
                  />
                  <span className="text-zinc-400">miles</span>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-navy-950 border border-navy-800 space-y-2.5">
              <span className="font-semibold text-primary">Leg 2: Loaded Transit (Shipper Pickup → Receiver Delivery)</span>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-400 mb-1">Pickup Location</label>
                  <input
                    type="text"
                    value={pickupCity}
                    disabled
                    className="w-full h-8 px-2.5 rounded bg-navy-900/60 border border-border text-zinc-400 text-xs cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Delivery Destination</label>
                  <input
                    type="text"
                    value={deliveryCity}
                    onChange={(e) => setDeliveryCity(e.target.value)}
                    className="w-full h-8 px-2.5 rounded bg-navy-900 border border-border text-white text-xs focus:outline-none focus:border-primary"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-zinc-400">Loaded Distance:</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    value={loadedMiles}
                    onChange={(e) => setLoadedMiles(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-20 h-7 px-2 text-right rounded bg-navy-900 border border-border text-white text-xs focus:outline-none focus:border-primary font-semibold text-primary"
                  />
                  <span className="text-zinc-400">miles</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Distance Summary & Provenance */}
        <div className="rounded-xl border border-border bg-navy-900/60 p-5 space-y-4">
          <h3 className="text-sm font-bold text-white">Route Provenance Summary</h3>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 flex justify-between items-center">
              <span className="text-zinc-400">Deadhead Miles</span>
              <span className="font-bold text-amber-400">{formatMiles(deadheadMiles)}</span>
            </div>
            <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 flex justify-between items-center">
              <span className="text-zinc-400">Loaded Miles</span>
              <span className="font-bold text-primary">{formatMiles(loadedMiles)}</span>
            </div>
            <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 flex justify-between items-center">
              <span className="text-white font-semibold">Total Trip Miles</span>
              <span className="font-bold text-white text-sm">{formatMiles(totalMiles)}</span>
            </div>
            <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 flex justify-between items-center">
              <span className="text-zinc-400">Deadhead Ratio</span>
              <span className={`font-semibold ${deadheadPercentage > 20 ? "text-amber-400" : "text-emerald-400"}`}>
                {deadheadPercentage.toFixed(1)}%
              </span>
            </div>

            <div className="pt-2">
              <span className="block text-[11px] text-zinc-400 mb-1">Distance Provenance:</span>
              <ProvenanceBadge source={provenance} size="md" />
            </div>

            <div className="p-3 rounded-lg bg-primary/10 border border-blue-500/20 text-[11px] text-highlight space-y-1">
              <div className="font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Zero Fabrication Rule</span>
              </div>
              <p>
                Driving miles are recorded as User-Provided or Routing Provider. Never confused with straight-line distance.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
