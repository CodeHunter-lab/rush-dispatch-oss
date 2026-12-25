"use client";

import React, { useState, useEffect } from "react";
import {
  Radio,
  Truck,
  Users,
  Navigation,
  RefreshCw,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Clock,
  Shield,
  Activity,
  Compass,
  Gauge,
  Fuel,
  MapPin,
  ExternalLink,
  Plus,
  Power,
  Sliders,
  Check,
  X,
  Zap,
} from "lucide-react";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";

interface TruckLocation {
  truckId: string;
  unitNumber: string;
  vin?: string | null;
  equipmentType: string;
  status: string;
  latitude?: number | null;
  longitude?: number | null;
  lastLocationTime?: string | null;
  lastLocationAddress?: string | null;
  movementStatus: string;
  telematicsSource: string;
  isStale: boolean;
  isSimulated: boolean;
  hasGps: boolean;
  driver?: {
    id: string;
    fullName: string;
    phone: string;
    isAvailable: boolean;
  } | null;
  activeLoad?: {
    id: string;
    refNumber: string;
    originCity: string;
    originState: string;
    destinationCity: string;
    destinationState: string;
    status: string;
  } | null;
  providerMapping?: {
    id: string;
    provider: string;
    externalVehicleId: string;
  } | null;
}

interface TelematicsConnectionItem {
  id: string;
  provider: string;
  displayName?: string | null;
  status: string;
  isMock: boolean;
  hasApiKey: boolean;
  lastSyncAt?: string | null;
  lastError?: string | null;
  observationCount: number;
}

interface TelematicsAlertItem {
  id: string;
  alertType: string;
  severity: string;
  title: string;
  message: string;
  status: string;
  createdAt: string;
  truck?: { unitNumber: string; lastLocationAddress?: string | null } | null;
  driver?: { fullName: string } | null;
}

interface DriverHosInfo {
  driverId: string;
  driverName: string;
  currentStatus: string;
  clocks: {
    drivingHoursRemaining: number;
    dutyWindowHoursRemaining: number;
    cycleHoursRemaining: number;
    hoursUntilBreakRequired: number;
  };
}

export default function FleetTrackingPage() {
  const { toast } = useToast();
  const [locations, setLocations] = useState<TruckLocation[]>([]);
  const [connections, setConnections] = useState<TelematicsConnectionItem[]>([]);
  const [alerts, setAlerts] = useState<TelematicsAlertItem[]>([]);
  const [hosData, setHosData] = useState<Record<string, DriverHosInfo>>({});
  const [selectedTruckId, setSelectedTruckId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);

  // Connect form state
  const [connectProvider, setConnectProvider] = useState<'MOCK' | 'SAMSARA' | 'MOTIVE' | 'GEOTAB'>('MOCK');
  const [connectDisplayName, setConnectDisplayName] = useState('');
  const [connectApiKey, setConnectApiKey] = useState('');
  const [connectApiSecret, setConnectApiSecret] = useState('');
  const [connectDatabase, setConnectDatabase] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);

  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    try {
      setLoading(true);
      const [locRes, connRes, alertRes, hosRes] = await Promise.all([
        fetch('/api/telematics/locations'),
        fetch('/api/telematics/connections'),
        fetch('/api/telematics/alerts?status=ACTIVE'),
        fetch('/api/telematics/hos'),
      ]);

      if (locRes.ok) {
        const data = await locRes.json();
        setLocations(data.locations || []);
        if (data.locations && data.locations.length > 0 && !selectedTruckId) {
          setSelectedTruckId(data.locations[0].truckId);
        }
      }

      if (connRes.ok) {
        const data = await connRes.json();
        setConnections(data.connections || []);
      }

      if (alertRes.ok) {
        const data = await alertRes.json();
        setAlerts(data.alerts || []);
      }

      if (hosRes.ok) {
        const data = await hosRes.json();
        const map: Record<string, DriverHosInfo> = {};
        (data.drivers || []).forEach((d: DriverHosInfo) => {
          map[d.driverId] = d;
        });
        setHosData(map);
      }
    } catch {
      toast.error('Failed to load fleet tracking data');
    } finally {
      setLoading(false);
    }
  };

  const handleSyncAll = async () => {
    try {
      setSyncing(true);
      if (connections.length === 0) {
        toast.warning('No telematics providers connected. Connect Mock or Samsara first.');
        return;
      }

      for (const conn of connections) {
        if (conn.status === 'CONNECTED') {
          await fetch(`/api/telematics/connections/${conn.id}/sync`, { method: 'POST' });
        }
      }

      toast.success('Telematics synchronization complete');
      await loadAllData();
    } catch {
      toast.error('Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleConnectProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsConnecting(true);
      const payload: any = {
        provider: connectProvider,
        displayName: connectDisplayName || `${connectProvider} Gateway`,
        apiKey: connectApiKey || undefined,
        apiSecret: connectApiSecret || undefined,
        metadata: connectDatabase ? { database: connectDatabase } : undefined,
        isMock: connectProvider === 'MOCK',
      };

      const res = await fetch('/api/telematics/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Connection failed');
      }

      toast.success(`Connected ${connectProvider} successfully`);
      setIsConnectModalOpen(false);
      resetConnectForm();
      await loadAllData();
    } catch (err: any) {
      toast.error(err.message || 'Connection failed');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDismissAlert = async (alertId: string) => {
    try {
      await fetch(`/api/telematics/alerts/${alertId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'DISMISSED' }),
      });
      setAlerts((prev) => prev.filter((a) => a.id !== alertId));
      toast.info('Alert dismissed');
    } catch {
      toast.error('Failed to dismiss alert');
    }
  };

  const resetConnectForm = () => {
    setConnectProvider('MOCK');
    setConnectDisplayName('');
    setConnectApiKey('');
    setConnectApiSecret('');
    setConnectDatabase('');
  };

  const selectedTruck = locations.find((l) => l.truckId === selectedTruckId) || locations[0];
  const selectedDriverHos = selectedTruck?.driver?.id ? hosData[selectedTruck.driver.id] : null;

  // Metric counts
  const totalTracked = locations.filter((l) => l.hasGps).length;
  const movingCount = locations.filter((l) => l.movementStatus === 'MOVING').length;
  const stationaryCount = locations.filter((l) => l.movementStatus === 'STOPPED' || l.movementStatus === 'IDLE').length;
  const staleCount = locations.filter((l) => l.hasGps && l.isStale).length;

  // Map coordinates projection helper (US Continental bounding box: 24 to 50 Lat, -125 to -66 Lon)
  const projectToMap = (lat: number, lon: number) => {
    const minLat = 24.0;
    const maxLat = 50.0;
    const minLon = -125.0;
    const maxLon = -66.0;

    const x = ((lon - minLon) / (maxLon - minLon)) * 800;
    const y = ((maxLat - lat) / (maxLat - minLat)) * 480;

    return { x: Math.max(20, Math.min(780, x)), y: Math.max(20, Math.min(460, y)) };
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Disclaimers */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-border">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
              <Radio className="w-5 h-5 text-primary animate-pulse" />
              Fleet Telematics & GPS Intelligence
            </h1>
            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-950/70 border border-primary/30 text-highlight">
              Phase 8 Verified
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            Real-time GPS observations, FMCSA HOS clock reconciliation, and location-aware dispatch matching.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleSyncAll}
            disabled={syncing}
            className="px-3.5 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 border border-border transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-primary ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Fleet'}</span>
          </button>
          <button
            onClick={() => setIsConnectModalOpen(true)}
            className="px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Connect Telematics</span>
          </button>
        </div>
      </div>

      {/* Advisory Notice Banner */}
      <div className="bg-navy-900/80 border border-amber-500/30 rounded-lg p-3 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs text-zinc-300 leading-relaxed">
          <strong className="text-amber-300 font-medium">ELD Advisory Disclaimer:</strong> Rush Dispatch is an advisory dispatch copilot, not a certified electronic logging device (ELD). GPS positions, provider telematics imports, and HOS calculations are estimates. Drivers and carriers remain legally responsible for certified FMCSA 49 CFR Part 395 compliance.
        </div>
      </div>

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-navy-900 border border-border rounded-lg p-3 space-y-1">
          <div className="flex items-center justify-between text-zinc-400 text-xs">
            <span>Total Fleet</span>
            <Truck className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl font-bold text-white">{locations.length}</div>
          <div className="text-[11px] text-zinc-400">{totalTracked} with active GPS</div>
        </div>

        <div className="bg-navy-900 border border-border rounded-lg p-3 space-y-1">
          <div className="flex items-center justify-between text-zinc-400 text-xs">
            <span>Moving Units</span>
            <Activity className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-emerald-400">{movingCount}</div>
          <div className="text-[11px] text-emerald-400/80">&gt; 2 mph in transit</div>
        </div>

        <div className="bg-navy-900 border border-border rounded-lg p-3 space-y-1">
          <div className="flex items-center justify-between text-zinc-400 text-xs">
            <span>Stationary / Idle</span>
            <MapPin className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-xl font-bold text-amber-300">{stationaryCount}</div>
          <div className="text-[11px] text-zinc-400">At dock or rest stop</div>
        </div>

        <div className="bg-navy-900 border border-border rounded-lg p-3 space-y-1">
          <div className="flex items-center justify-between text-zinc-400 text-xs">
            <span>Stale GPS</span>
            <Clock className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-xl font-bold text-rose-400">{staleCount}</div>
          <div className="text-[11px] text-rose-400/80">&gt; 30 min since sync</div>
        </div>

        <div className="bg-navy-900 border border-border rounded-lg p-3 space-y-1">
          <div className="flex items-center justify-between text-zinc-400 text-xs">
            <span>Active Alerts</span>
            <AlertCircle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-xl font-bold text-amber-400">{alerts.length}</div>
          <div className="text-[11px] text-zinc-400">Needs review</div>
        </div>

        <div className="bg-navy-900 border border-border rounded-lg p-3 space-y-1">
          <div className="flex items-center justify-between text-zinc-400 text-xs">
            <span>Providers</span>
            <Zap className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-xl font-bold text-purple-300">{connections.length}</div>
          <div className="text-[11px] text-zinc-400">
            {connections.some((c) => c.isMock) ? 'Mock Mode Active' : 'Live Gateway'}
          </div>
        </div>
      </div>

      {/* Active Operational Alerts Drawer (if any) */}
      {alerts.length > 0 && (
        <div className="bg-navy-900 border border-amber-500/40 rounded-lg p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-300">
            <span className="flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-amber-400" />
              Active Telematics & HOS Warnings ({alerts.length})
            </span>
            <span className="text-[11px] text-zinc-400 font-normal">Click to acknowledge</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
            {alerts.slice(0, 4).map((alert) => (
              <div
                key={alert.id}
                className="bg-navy-950 border border-border rounded p-2.5 flex items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-semibold text-white flex items-center gap-2">
                    <span>{alert.title}</span>
                    <span className="px-1.5 py-0.2 rounded text-[10px] font-medium bg-amber-950 border border-amber-600/40 text-amber-300">
                      {alert.alertType}
                    </span>
                  </div>
                  <p className="text-zinc-400 text-[11px] leading-tight">{alert.message}</p>
                </div>
                <button
                  onClick={() => handleDismissAlert(alert.id)}
                  title="Dismiss alert"
                  className="text-zinc-400 hover:text-white p-1 rounded hover:bg-navy-800 transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5 text-zinc-400" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Tracking Workspace: Map + Details Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Interactive Vector Map (Col 8) */}
        <div className="lg:col-span-8 bg-navy-900 border border-border rounded-lg overflow-hidden flex flex-col min-h-[500px]">
          <div className="p-3 border-b border-border bg-navy-950/60 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-medium text-white">
              <Compass className="w-4 h-4 text-primary" />
              <span>Continental US Fleet Telematics Canvas</span>
              <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-950 border border-emerald-500/40 text-emerald-400 font-mono">
                OFFLINE LOCAL VECTOR
              </span>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping inline-block" />
                Moving
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                Idle
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
                Stopped
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                Stale GPS
              </span>
            </div>
          </div>

          {/* SVG Map Container */}
          <div className="relative flex-1 bg-navy-950 flex items-center justify-center p-4 overflow-hidden">
            <svg
              viewBox="0 0 800 480"
              className="w-full h-full max-h-[460px] select-none"
              style={{ filter: "drop-shadow(0 4px 6px rgba(0,0,0,0.4))" }}
            >
              {/* Subtle Grid Lines */}
              <defs>
                <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.03)" strokeWidth="1" />
                </pattern>
              </defs>
              <rect width="800" height="480" fill="url(#grid)" />

              {/* Simplified US Continental Outline */}
              <path
                d="M 120 70 L 220 65 L 340 70 L 460 60 L 580 80 L 680 90 L 730 140 L 710 220 L 740 310 L 680 380 L 640 430 L 620 420 L 590 350 L 500 360 L 410 420 L 360 410 L 320 370 L 250 380 L 150 350 L 80 280 L 70 160 Z"
                fill="#111827"
                stroke="#1E293B"
                strokeWidth="2"
              />

              {/* Key Interstate Freight Highway Corridors */}
              {/* I-80 (San Francisco to NYC) */}
              <path d="M 90 200 Q 350 170 710 160" fill="none" stroke="#1E293B" strokeWidth="1.5" strokeDasharray="3 3" />
              {/* I-10 (LA to Jacksonville) */}
              <path d="M 110 330 Q 420 370 690 340" fill="none" stroke="#1E293B" strokeWidth="1.5" strokeDasharray="3 3" />
              {/* I-35 (Laredo to Minneapolis) */}
              <path d="M 390 400 L 420 120" fill="none" stroke="#1E293B" strokeWidth="1.5" strokeDasharray="3 3" />
              {/* I-95 (Miami to Boston) */}
              <path d="M 640 430 Q 690 280 730 110" fill="none" stroke="#1E293B" strokeWidth="1.5" strokeDasharray="3 3" />

              {/* Major Freight Hub Labels */}
              <text x="440" y="160" fill="#475569" fontSize="10" fontFamily="sans-serif">Chicago (ORD)</text>
              <text x="380" y="340" fill="#475569" fontSize="10" fontFamily="sans-serif">Dallas (DFW)</text>
              <text x="560" y="290" fill="#475569" fontSize="10" fontFamily="sans-serif">Atlanta (ATL)</text>
              <text x="400" y="220" fill="#475569" fontSize="10" fontFamily="sans-serif">Kansas City (MCI)</text>

              {/* Render Truck Markers */}
              {locations
                .filter((l) => l.latitude && l.longitude)
                .map((trk) => {
                  const pos = projectToMap(trk.latitude!, trk.longitude!);
                  const isSelected = trk.truckId === selectedTruckId;

                  let pinColor = '#3B82F6'; // Default stopped
                  if (trk.isStale) pinColor = '#F43F5E';
                  else if (trk.movementStatus === 'MOVING') pinColor = '#10B981';
                  else if (trk.movementStatus === 'IDLE') pinColor = '#F59E0B';

                  return (
                    <g
                      key={trk.truckId}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      className="cursor-pointer transition-transform hover:scale-125"
                      onClick={() => setSelectedTruckId(trk.truckId)}
                    >
                      {/* Selection Ring */}
                      {isSelected && (
                        <circle r="16" fill="none" stroke="#60A5FA" strokeWidth="2" strokeDasharray="4 2" className="animate-spin" />
                      )}

                      {/* Radar Pulse for Moving Trucks */}
                      {trk.movementStatus === 'MOVING' && !trk.isStale && (
                        <circle r="12" fill={pinColor} opacity="0.3" className="animate-ping" />
                      )}

                      {/* Main Pin Dot */}
                      <circle r="8" fill={pinColor} stroke="#0B0F19" strokeWidth="2" />

                      {/* Unit Number Badge */}
                      <rect
                        x="-20"
                        y="-26"
                        width="40"
                        height="14"
                        rx="3"
                        fill="#0B0F19"
                        stroke={isSelected ? '#3B82F6' : '#334155'}
                        strokeWidth="1"
                      />
                      <text
                        x="0"
                        y="-16"
                        textAnchor="middle"
                        fill="#F8FAFC"
                        fontSize="9"
                        fontWeight="bold"
                        fontFamily="monospace"
                      >
                        {trk.unitNumber}
                      </text>
                    </g>
                  );
                })}
            </svg>

            {/* Offline Local Map Notice Badge */}
            <div className="absolute bottom-3 left-3 bg-navy-900/90 border border-border rounded px-2.5 py-1 text-[11px] text-zinc-400 flex items-center gap-1.5 shadow-lg">
              <Shield className="w-3.5 h-3.5 text-primary" />
              <span>Local Offline Vector Engine (Zero External Map Tokens Required)</span>
            </div>
          </div>
        </div>

        {/* Right: Selected Vehicle Details Drawer (Col 4) */}
        <div className="lg:col-span-4 space-y-4">
          {selectedTruck ? (
            <div className="bg-navy-900 border border-border rounded-lg p-4 space-y-4">
              {/* Header */}
              <div className="flex items-start justify-between pb-3 border-b border-border">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-white">{selectedTruck.unitNumber}</h2>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        selectedTruck.movementStatus === 'MOVING'
                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                          : selectedTruck.movementStatus === 'IDLE'
                          ? 'bg-amber-950 text-amber-300 border border-amber-500/30'
                          : 'bg-blue-950 text-highlight border border-primary/30'
                      }`}
                    >
                      {selectedTruck.movementStatus}
                    </span>
                    {selectedTruck.isSimulated && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-purple-950 text-purple-300 border border-purple-500/30 font-medium">
                        SIMULATED
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-zinc-400 mt-0.5">
                    {selectedTruck.equipmentType} • VIN: {selectedTruck.vin || 'N/A'}
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-[11px] text-zinc-400">Telematics Source</div>
                  <div className="text-xs font-semibold text-white">
                    {selectedTruck.providerMapping?.provider || selectedTruck.telematicsSource}
                  </div>
                </div>
              </div>

              {/* Driver & HOS Card */}
              <div className="bg-navy-950 border border-border rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400 font-medium flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-primary" />
                    Assigned Driver
                  </span>
                  <span className="text-white font-semibold">
                    {selectedTruck.driver?.fullName || 'Unassigned'}
                  </span>
                </div>

                {selectedDriverHos && (
                  <div className="pt-2 border-t border-border/60 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-400">Current Duty:</span>
                      <span className="font-semibold text-emerald-400">
                        {selectedDriverHos.currentStatus}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-center pt-1">
                      <div className="bg-navy-900 border border-border rounded p-1.5">
                        <div className="text-[10px] text-zinc-400">Drive Left</div>
                        <div className="text-xs font-bold text-white">
                          {selectedDriverHos.clocks.drivingHoursRemaining.toFixed(1)}h
                        </div>
                      </div>
                      <div className="bg-navy-900 border border-border rounded p-1.5">
                        <div className="text-[10px] text-zinc-400">Shift Left</div>
                        <div className="text-xs font-bold text-white">
                          {selectedDriverHos.clocks.dutyWindowHoursRemaining.toFixed(1)}h
                        </div>
                      </div>
                      <div className="bg-navy-900 border border-border rounded p-1.5">
                        <div className="text-[10px] text-zinc-400">Cycle Left</div>
                        <div className="text-xs font-bold text-white">
                          {selectedDriverHos.clocks.cycleHoursRemaining.toFixed(1)}h
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Live Location & Telemetry */}
              <div className="bg-navy-950 border border-border rounded-lg p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between text-zinc-400">
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-rose-400" />
                    Last Known Position
                  </span>
                  {selectedTruck.isStale && (
                    <span className="text-[10px] text-rose-400 font-semibold flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> Stale (&gt;30m)
                    </span>
                  )}
                </div>

                <div className="text-white font-medium">
                  {selectedTruck.lastLocationAddress || 'Unknown location'}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-zinc-400 font-mono">
                  <div>
                    Lat: <span className="text-white">{selectedTruck.latitude?.toFixed(4) || 'N/A'}</span>
                  </div>
                  <div>
                    Lon: <span className="text-white">{selectedTruck.longitude?.toFixed(4) || 'N/A'}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-border/60 flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Last Sync:</span>
                  <span className="text-white font-sans">
                    {selectedTruck.lastLocationTime
                      ? new Date(selectedTruck.lastLocationTime).toLocaleTimeString()
                      : 'Never'}
                  </span>
                </div>
              </div>

              {/* Active Load Association */}
              <div className="bg-navy-950 border border-border rounded-lg p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between text-zinc-400">
                  <span className="flex items-center gap-1.5">
                    <Navigation className="w-3.5 h-3.5 text-primary" />
                    Active Load Route
                  </span>
                  <span className="text-primary font-semibold font-mono">
                    {selectedTruck.activeLoad?.refNumber || 'No Active Load'}
                  </span>
                </div>

                {selectedTruck.activeLoad ? (
                  <div className="text-[11px] text-zinc-300">
                    {selectedTruck.activeLoad.originCity}, {selectedTruck.activeLoad.originState} →{' '}
                    {selectedTruck.activeLoad.destinationCity}, {selectedTruck.activeLoad.destinationState}
                  </div>
                ) : (
                  <div className="text-[11px] text-zinc-400">
                    Tractor is currently available or unassigned on board.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-navy-900 border border-border rounded-lg p-6 text-center text-xs text-zinc-400">
              Select a truck from the map or fleet list to inspect telemetry.
            </div>
          )}
        </div>
      </div>

      {/* Connect Telematics Provider Modal */}
      <Modal
        isOpen={isConnectModalOpen}
        onClose={() => setIsConnectModalOpen(false)}
        title="Connect Telematics & ELD Provider"
        description="Integrate with Samsara, Motive, Geotab, or enable the deterministic local simulation gateway."
        size="md"
        icon={<Radio className="w-5 h-5 text-primary" />}
        footer={
          <>
            <button
              type="button"
              disabled={isConnecting}
              onClick={() => setIsConnectModalOpen(false)}
              className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 disabled:opacity-50 text-slate-300 text-xs font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="connect-form"
              disabled={isConnecting}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              {isConnecting && <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
              <span>{isConnecting ? 'Validating...' : 'Connect Provider'}</span>
            </button>
          </>
        }
      >
        <form id="connect-form" onSubmit={handleConnectProvider} className="space-y-4 py-2 text-xs">
          <div>
            <label className="block text-zinc-400 mb-1 font-medium">Select Telematics Provider</label>
            <div className="grid grid-cols-2 gap-2">
              {(['MOCK', 'SAMSARA', 'MOTIVE', 'GEOTAB'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setConnectProvider(p)}
                  className={`p-2.5 rounded border text-left flex items-center justify-between transition-colors ${
                    connectProvider === p
                      ? 'border-blue-500 bg-blue-950/40 text-white'
                      : 'border-border bg-navy-950 text-zinc-400 hover:text-white'
                  }`}
                >
                  <span className="font-semibold">{p === 'MOCK' ? 'Mock Simulator' : p}</span>
                  {connectProvider === p && <Check className="w-3.5 h-3.5 text-primary" />}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-zinc-400 mb-1 font-medium">Connection Display Label</label>
            <input
              type="text"
              placeholder="e.g. Midwest Fleet Gateway"
              value={connectDisplayName}
              onChange={(e) => setConnectDisplayName(e.target.value)}
              className="w-full p-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
            />
          </div>

          {connectProvider === 'MOCK' ? (
            <div className="bg-navy-950 border border-primary/30 rounded p-3 text-zinc-300 text-[11px] leading-relaxed">
              <strong className="text-highlight">Deterministic Simulation:</strong> Provisions simulated US tractors (T-101 to T-104), realistic GPS coordinates on I-80/I-35 corridors, duty logs, and device statuses. Zero external API calls or real telemetry.
            </div>
          ) : (
            <>
              <div>
                <label className="block text-zinc-400 mb-1 font-medium">API Key or Access Token</label>
                <input
                  type="password"
                  required
                  placeholder={`Enter ${connectProvider} API token`}
                  value={connectApiKey}
                  onChange={(e) => setConnectApiKey(e.target.value)}
                  className="w-full p-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary font-mono"
                />
              </div>

              {connectProvider === 'GEOTAB' && (
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Database Name</label>
                  <input
                    type="text"
                    required
                    placeholder="MyGeotab database name"
                    value={connectDatabase}
                    onChange={(e) => setConnectDatabase(e.target.value)}
                    className="w-full p-2.5 rounded bg-navy-950 border border-border text-white text-xs focus:outline-none focus:border-primary"
                  />
                </div>
              )}
            </>
          )}
        </form>
      </Modal>
    </div>
  );
}
