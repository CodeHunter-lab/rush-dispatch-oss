"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Settings, Shield, Globe, Database, Key, Sliders, Check, RotateCcw, CreditCard, Layers, Palette } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useTheme, THEME_OPTIONS, ACCENT_OPTIONS } from "@/components/theme/ThemeProvider";

const DEFAULT_SETTINGS = {
  defaultDiesel: "4.10",
  defaultMpg: "6.5",
  defaultMaxDh: "150",
  driverPayPerMile: "0.65",
  factoringRate: "3.0",
  primaryTimezone: "America/Chicago",
};

export default function SettingsPage() {
  const { toast } = useToast();
  const { theme, accent, setTheme, setAccent, resetTheme } = useTheme();
  const [defaultDiesel, setDefaultDiesel] = useState(DEFAULT_SETTINGS.defaultDiesel);
  const [defaultMpg, setDefaultMpg] = useState(DEFAULT_SETTINGS.defaultMpg);
  const [defaultMaxDh, setDefaultMaxDh] = useState(DEFAULT_SETTINGS.defaultMaxDh);
  const [driverPayPerMile, setDriverPayPerMile] = useState(DEFAULT_SETTINGS.driverPayPerMile);
  const [factoringRate, setFactoringRate] = useState(DEFAULT_SETTINGS.factoringRate);
  const [primaryTimezone, setPrimaryTimezone] = useState(DEFAULT_SETTINGS.primaryTimezone);

  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem("rush_settings");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.defaultDiesel) setDefaultDiesel(parsed.defaultDiesel);
        if (parsed.defaultMpg) setDefaultMpg(parsed.defaultMpg);
        if (parsed.defaultMaxDh) setDefaultMaxDh(parsed.defaultMaxDh);
        if (parsed.driverPayPerMile) setDriverPayPerMile(parsed.driverPayPerMile);
        if (parsed.factoringRate) setFactoringRate(parsed.factoringRate);
        if (parsed.primaryTimezone) setPrimaryTimezone(parsed.primaryTimezone);
      }
    } catch {
      // Fallback to defaults
    }
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    const settingsData = {
      defaultDiesel,
      defaultMpg,
      defaultMaxDh,
      driverPayPerMile,
      factoringRate,
      primaryTimezone,
    };

    try {
      localStorage.setItem("rush_settings", JSON.stringify(settingsData));
      window.dispatchEvent(new Event("rush-data-changed"));
      toast.success("Operational settings and defaults saved");
    } catch {
      toast.error("Failed to save settings to storage");
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setDefaultDiesel(DEFAULT_SETTINGS.defaultDiesel);
    setDefaultMpg(DEFAULT_SETTINGS.defaultMpg);
    setDefaultMaxDh(DEFAULT_SETTINGS.defaultMaxDh);
    setDriverPayPerMile(DEFAULT_SETTINGS.driverPayPerMile);
    setFactoringRate(DEFAULT_SETTINGS.factoringRate);
    setPrimaryTimezone(DEFAULT_SETTINGS.primaryTimezone);

    try {
      localStorage.setItem("rush_settings", JSON.stringify(DEFAULT_SETTINGS));
      window.dispatchEvent(new Event("rush-data-changed"));
      toast.info("Settings restored to factory defaults");
    } catch {
      // Ignore
    }
    setIsResetConfirmOpen(false);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">System Settings & Defaults</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
              Module 21
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Configure operational cost assumptions, default deadhead thresholds, factoring rates, and market timezone preferences.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsResetConfirmOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-900 hover:bg-navy-800 border border-border text-zinc-300 text-xs font-medium transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Defaults</span>
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-border/60 pb-3">
        <Link
          href="/settings"
          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary/15 text-primary border border-primary/30 flex items-center gap-1.5"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Operational Settings</span>
        </Link>
        <Link
          href="/settings/billing"
          className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5"
        >
          <CreditCard className="w-3.5 h-3.5" />
          <span>SaaS Billing & Subscriptions</span>
        </Link>
        <Link
          href="/settings/account"
          className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5"
        >
          <Shield className="w-3.5 h-3.5" />
          <span>Account &amp; Security</span>
        </Link>
        <Link
          href="/settings/integrations"
          className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Integrations & API Hub</span>
        </Link>
      </div>

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Operating Cost Defaults */}
        <div className="rounded-xl border border-border bg-navy-900/40 p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-primary" />
            <span>Default Operational Cost Assumptions</span>
          </h3>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-zinc-400 mb-1">Baseline Diesel Price ($/gal)</label>
              <input
                type="number"
                step="0.05"
                value={defaultDiesel}
                onChange={(e) => setDefaultDiesel(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-zinc-400 mb-1">Fleet Average Fuel Economy (MPG)</label>
              <input
                type="number"
                step="0.1"
                value={defaultMpg}
                onChange={(e) => setDefaultMpg(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-zinc-400 mb-1">Max Deadhead Threshold (miles)</label>
              <input
                type="number"
                value={defaultMaxDh}
                onChange={(e) => setDefaultMaxDh(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-zinc-400 mb-1">Standard Driver Pay ($/mile)</label>
              <input
                type="number"
                step="0.05"
                value={driverPayPerMile}
                onChange={(e) => setDriverPayPerMile(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-zinc-400 mb-1">Standard Factoring Fee %</label>
              <input
                type="number"
                step="0.25"
                value={factoringRate}
                onChange={(e) => setFactoringRate(e.target.value)}
                className="w-full h-8 px-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>

        {/* Remote Dispatcher Timezone & Provider Status */}
        <div className="rounded-xl border border-border bg-navy-900/40 p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-400" />
            <span>Timezone & Service Integrations</span>
          </h3>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-zinc-400 mb-1">Primary US Operational Market Timezone</label>
              <select
                value={primaryTimezone}
                onChange={(e) => setPrimaryTimezone(e.target.value)}
                className="w-full h-8 px-2 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
              >
                <option value="America/Chicago">US Central Time (CT) — Chicago/Dallas</option>
                <option value="America/New_York">US Eastern Time (ET) — New York/Atlanta</option>
                <option value="America/Denver">US Mountain Time (MT) — Denver</option>
                <option value="America/Los_Angeles">US Pacific Time (PT) — Los Angeles</option>
              </select>
            </div>

            <div className="p-3 rounded-lg bg-navy-950 border border-navy-800 space-y-2 pt-2">
              <div className="font-semibold text-white">External Service Status</div>
              <div className="flex justify-between items-center text-zinc-400">
                <span>Database Engine:</span>
                <span className="text-emerald-400 font-medium">Prisma / SQLite Active</span>
              </div>
              <div className="flex justify-between items-center text-zinc-400">
                <span>AI Provider:</span>
                <span className="text-zinc-400 font-medium">Configurable (Mock/OpenAI/Gemini)</span>
              </div>
              <div className="flex justify-between items-center text-zinc-400">
                <span>Routing Mileage Engine:</span>
                <span className="text-zinc-400 font-medium">Direct / User Verified Provenance</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-sm transition-all"
          >
            {isSaving ? "Saving..." : "Save System Settings"}
          </button>
        </div>
      </form>

      {/* Phase 20: Appearance, Theme & Accent Customization */}
      <section aria-labelledby="appearance-heading" className="rounded-xl border border-border bg-card p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div>
            <h2 id="appearance-heading" className="text-sm font-bold text-foreground flex items-center gap-2">
              <Palette className="w-4 h-4 text-primary" />
              <span>Workspace Theme &amp; Accent Appearance</span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Customize your dispatch console color scheme and accent palette. Saved automatically per browser.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetTheme();
              toast.info("Restored default Command Navy & Logistics Blue theme");
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border bg-secondary/50 hover:bg-secondary text-xs font-medium text-foreground transition-colors self-start sm:self-auto"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Theme</span>
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <div className="text-xs font-semibold text-foreground mb-2.5">Color Theme</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {THEME_OPTIONS.map((opt) => {
                const selected = theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setTheme(opt.id);
                      toast.success(`Theme switched to ${opt.label}`);
                    }}
                    aria-pressed={selected}
                    className={`text-left p-3.5 rounded-xl border transition-all ${
                      selected
                        ? "border-primary ring-2 ring-primary/30 bg-primary/5"
                        : "border-border hover:border-primary/40 bg-background/40"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div
                        className="w-12 h-7 rounded-md border border-black/15 flex items-center justify-center p-1 gap-1"
                        style={{ backgroundColor: opt.previewBg }}
                      >
                        <span
                          className="w-4 h-4 rounded-sm"
                          style={{ backgroundColor: opt.previewCard }}
                        />
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: opt.previewText }}
                        />
                      </div>
                      {selected && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-primary/15 text-primary">
                          <Check className="w-3 h-3" />
                          Active
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-bold text-foreground">{opt.label}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">{opt.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-foreground mb-2.5">Primary Accent Color</div>
            <div className="flex flex-wrap gap-2.5">
              {ACCENT_OPTIONS.map((opt) => {
                const selected = accent === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setAccent(opt.id);
                      toast.success(`Accent color updated to ${opt.label}`);
                    }}
                    aria-pressed={selected}
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all ${
                      selected
                        ? "border-primary ring-2 ring-primary/25 bg-primary/10 text-foreground font-semibold"
                        : "border-border hover:border-primary/40 bg-background/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/20 shrink-0"
                      style={{ backgroundColor: opt.swatch }}
                    />
                    <span>{opt.label}</span>
                    {selected && <Check className="w-3 h-3 text-primary" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Reset Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isResetConfirmOpen}
        onClose={() => setIsResetConfirmOpen(false)}
        onConfirm={handleReset}
        title="Reset System Settings"
        description="Are you sure you want to restore default cost and operational assumptions? Your custom rates will be replaced."
        confirmLabel="Reset to Defaults"
        variant="warning"
      />
    </div>
  );
}
