"use client";

import React, { useState, useEffect } from "react";
import { Calculator, DollarSign, TrendingUp, AlertTriangle, ShieldCheck, HelpCircle, Copy, Check, Sliders } from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { formatCurrency, formatMiles } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";

export default function EconomicsPage() {
  const { toast } = useToast();
  const [agreedRate, setAgreedRate] = useState<number>(2450);
  const [loadedMiles, setLoadedMiles] = useState<number>(750);
  const [deadheadMiles, setDeadheadMiles] = useState<number>(65);

  const [fuelMpg, setFuelMpg] = useState<number>(6.5);
  const [dieselPrice, setDieselPrice] = useState<number>(4.1);
  const [driverPayPerMile, setDriverPayPerMile] = useState<number>(0.65);
  const [maintenancePerMile, setMaintenancePerMile] = useState<number>(0.2);
  const [insurancePerMile, setInsurancePerMile] = useState<number>(0.18);
  const [tollsMisc, setTollsMisc] = useState<number>(60);
  const [isCopied, setIsCopied] = useState(false);

  // Load configured system defaults if present
  useEffect(() => {
    try {
      const stored = localStorage.getItem("rush_settings");
      if (stored) {
        const s = JSON.parse(stored);
        if (s.defaultDiesel) setDieselPrice(parseFloat(s.defaultDiesel));
        if (s.defaultMpg) setFuelMpg(parseFloat(s.defaultMpg));
        if (s.driverPayPerMile) setDriverPayPerMile(parseFloat(s.driverPayPerMile));
      }
    } catch {
      // Fallback to initial state
    }
  }, []);

  // Formulas
  const totalMiles = loadedMiles + deadheadMiles;
  const ratePerLoadedMile = loadedMiles > 0 ? agreedRate / loadedMiles : 0;
  const ratePerTotalMile = totalMiles > 0 ? agreedRate / totalMiles : 0;

  const estimatedFuelGallons = fuelMpg > 0 ? totalMiles / fuelMpg : 0;
  const estimatedFuelCost = estimatedFuelGallons * dieselPrice;
  const driverCost = totalMiles * driverPayPerMile;
  const maintenanceCost = totalMiles * maintenancePerMile;
  const insuranceCost = totalMiles * insurancePerMile;

  const totalEstimatedCost =
    estimatedFuelCost + driverCost + maintenanceCost + insuranceCost + tollsMisc;
  const estimatedGrossMargin = agreedRate - totalEstimatedCost;
  const marginPercentage = agreedRate > 0 ? (estimatedGrossMargin / agreedRate) * 100 : 0;

  const handleCopyBreakdown = () => {
    const text = `RUSH DISPATCH TRIP ECONOMICS
Gross Revenue: ${formatCurrency(agreedRate)}
Total Miles: ${totalMiles} mi (${loadedMiles} loaded + ${deadheadMiles} deadhead)
True RPM: $${ratePerTotalMile.toFixed(2)}/mi
Projected Cost: ${formatCurrency(totalEstimatedCost)}
Estimated Gross Margin: ${formatCurrency(estimatedGrossMargin)} (${marginPercentage.toFixed(1)}%)`;

    navigator.clipboard.writeText(text);
    setIsCopied(true);
    toast.info("Trip economic projection copied to clipboard");
    setTimeout(() => setIsCopied(false), 2000);
  };

  const handleApplyDefaults = () => {
    try {
      const stored = localStorage.getItem("rush_settings");
      if (stored) {
        const s = JSON.parse(stored);
        if (s.defaultDiesel) setDieselPrice(parseFloat(s.defaultDiesel));
        if (s.defaultMpg) setFuelMpg(parseFloat(s.defaultMpg));
        if (s.driverPayPerMile) setDriverPayPerMile(parseFloat(s.driverPayPerMile));
        toast.success("Applied settings defaults to cost parameters");
      } else {
        setDieselPrice(4.1);
        setFuelMpg(6.5);
        setDriverPayPerMile(0.65);
        toast.info("Applied baseline cost parameters");
      }
    } catch {
      toast.info("Reset to baseline cost assumptions");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">Trip Economics & Profitability Engine</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 8
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Transparent cost modeling before accepting a load. Protects your carrier from loss-making freight.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleApplyDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 border border-border text-zinc-300 text-xs font-medium transition-colors"
            title="Load default costs from settings"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Load Defaults</span>
          </button>
          <button
            onClick={handleCopyBreakdown}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-sm transition-colors"
          >
            {isCopied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
            <span>{isCopied ? "Copied" : "Copy Projection"}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Inputs: Revenue & Mileage */}
        <div className="rounded-xl border border-border bg-navy-900/60 p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-400" />
            <span>Revenue & Distance Parameters</span>
          </h3>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-zinc-400 mb-1">Agreed Gross Rate ($)</label>
              <input
                type="number"
                value={agreedRate}
                onChange={(e) => setAgreedRate(parseFloat(e.target.value) || 0)}
                className="w-full h-9 px-3 rounded-lg bg-navy-950 border border-border text-white text-sm font-bold text-emerald-400 focus:outline-none focus:border-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-zinc-400 mb-1">Loaded Miles</label>
                <input
                  type="number"
                  value={loadedMiles}
                  onChange={(e) => setLoadedMiles(parseFloat(e.target.value) || 0)}
                  className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Deadhead Miles</label>
                <input
                  type="number"
                  value={deadheadMiles}
                  onChange={(e) => setDeadheadMiles(parseFloat(e.target.value) || 0)}
                  className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 space-y-1.5 pt-2">
              <div className="flex justify-between text-zinc-400">
                <span>Total Billable + Empty Miles:</span>
                <span className="font-semibold text-white">{formatMiles(totalMiles)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Rate Per Loaded Mile:</span>
                <span className="font-semibold text-primary">${ratePerLoadedMile.toFixed(2)}/mi</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Rate Per Total Mile (True RPM):</span>
                <span className="font-semibold text-emerald-400">${ratePerTotalMile.toFixed(2)}/mi</span>
              </div>
            </div>
          </div>
        </div>

        {/* Middle Inputs: Operating Costs */}
        <div className="rounded-xl border border-border bg-navy-900/60 p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Calculator className="w-4 h-4 text-primary" />
            <span>Operating Cost Parameters</span>
          </h3>

          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-zinc-400 mb-1">Diesel Price ($/gal)</label>
                <input
                  type="number"
                  step="0.05"
                  value={dieselPrice}
                  onChange={(e) => setDieselPrice(parseFloat(e.target.value) || 0)}
                  className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Truck Fuel Economy (MPG)</label>
                <input
                  type="number"
                  step="0.1"
                  value={fuelMpg}
                  onChange={(e) => setFuelMpg(parseFloat(e.target.value) || 0)}
                  className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-zinc-400 mb-1">Driver Pay ($/mi)</label>
                <input
                  type="number"
                  step="0.05"
                  value={driverPayPerMile}
                  onChange={(e) => setDriverPayPerMile(parseFloat(e.target.value) || 0)}
                  className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Maintenance ($/mi)</label>
                <input
                  type="number"
                  step="0.02"
                  value={maintenancePerMile}
                  onChange={(e) => setMaintenancePerMile(parseFloat(e.target.value) || 0)}
                  className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-zinc-400 mb-1">Insurance / Fixed ($/mi)</label>
                <input
                  type="number"
                  step="0.02"
                  value={insurancePerMile}
                  onChange={(e) => setInsurancePerMile(parseFloat(e.target.value) || 0)}
                  className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Tolls & Accessorials ($)</label>
                <input
                  type="number"
                  value={tollsMisc}
                  onChange={(e) => setTollsMisc(parseFloat(e.target.value) || 0)}
                  className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Outputs: Profitability Breakdown */}
        <div className="rounded-xl border border-border bg-navy-900/60 p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center justify-between">
            <span className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-purple-400" />
              <span>Projected Trip Margin</span>
            </span>
            <ProvenanceBadge source="CALCULATED" size="sm" />
          </h3>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 space-y-1.5">
              <div className="flex justify-between text-zinc-400">
                <span>Estimated Fuel Expense:</span>
                <span className="text-white font-medium">{formatCurrency(estimatedFuelCost)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Driver Compensation:</span>
                <span className="text-white font-medium">{formatCurrency(driverCost)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Maintenance Allocation:</span>
                <span className="text-white font-medium">{formatCurrency(maintenanceCost)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Insurance / Tolls:</span>
                <span className="text-white font-medium">{formatCurrency(insuranceCost + tollsMisc)}</span>
              </div>
              <div className="pt-2 border-t border-navy-800 flex justify-between font-semibold text-rose-400">
                <span>Total Estimated Trip Cost:</span>
                <span>{formatCurrency(totalEstimatedCost)}</span>
              </div>
            </div>

            <div
              className={`p-4 rounded-xl border ${
                estimatedGrossMargin >= 0
                  ? "bg-emerald-500/10 border-emerald-500/30"
                  : "bg-rose-500/10 border-rose-500/30"
              }`}
            >
              <div className="text-xs text-zinc-300 font-medium">Estimated Gross Margin</div>
              <div
                className={`text-2xl font-bold mt-1 ${
                  estimatedGrossMargin >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {formatCurrency(estimatedGrossMargin)}
              </div>
              <div className="text-[11px] text-zinc-400 mt-1">
                Margin: {marginPercentage.toFixed(1)}% of gross revenue
              </div>
            </div>

            <p className="text-[11px] text-zinc-500 leading-normal">
              Disclaimer: Estimated gross margin is a projection based on configured assumptions. Net profit will depend on actual fuel purchase receipts, scales, and detention settlements.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
