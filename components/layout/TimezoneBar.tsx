"use client";

import React, { useState, useEffect } from "react";
import { Clock, Globe } from "lucide-react";

interface ZoneInfo {
  label: string;
  code: string;
  iana: string;
  sublabel: string;
}

const ZONES: ZoneInfo[] = [
  { label: "Pakistan (Your Local)", code: "PKT", iana: "Asia/Karachi", sublabel: "Karachi / Lahore" },
  { label: "US Eastern", code: "ET", iana: "America/New_York", sublabel: "New York / Atlanta" },
  { label: "US Central", code: "CT", iana: "America/Chicago", sublabel: "Chicago / Dallas" },
  { label: "US Mountain", code: "MT", iana: "America/Denver", sublabel: "Denver" },
  { label: "US Pacific", code: "PT", iana: "America/Los_Angeles", sublabel: "LA / Seattle" },
];

export const TimezoneBar: React.FC = () => {
  const [time, setTime] = useState<Date | null>(null);

  useEffect(() => {
    setTime(new Date());
    const interval = setInterval(() => {
      setTime(new Date());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const formatZoneTime = (iana: string) => {
    if (!time) return "--:--:--";
    try {
      return new Intl.DateTimeFormat("en-US", {
        timeZone: iana,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      }).format(time);
    } catch {
      return "--:--:--";
    }
  };

  const getMarketStatus = () => {
    if (!time) return { text: "Checking...", active: false };
    try {
      const etHour = parseInt(
        new Intl.DateTimeFormat("en-US", {
          timeZone: "America/New_York",
          hour: "numeric",
          hour12: false,
        }).format(time),
        10
      );
      const etDay = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        weekday: "short",
      }).format(time);

      const isWeekend = etDay === "Sat" || etDay === "Sun";
      const isMarketHours = !isWeekend && etHour >= 7 && etHour < 18;

      if (isMarketHours) {
        return { text: "US Market Active (07:00–18:00 ET)", active: true };
      }
      return { text: "US Market After Hours", active: false };
    } catch {
      return { text: "US Market Normal", active: false };
    }
  };

  const marketStatus = getMarketStatus();

  return (
    <div className="w-full bg-navy-950/95 border-b border-separator px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2 text-muted-foreground">
        <div className="flex items-center gap-1.5 font-medium">
          <Globe className="w-3.5 h-3.5 text-primary" />
          <span className="font-semibold text-foreground">US Trucking Market Clocks</span>
        </div>
        <span className="text-border">|</span>
        <div className="flex items-center gap-1.5">
          <span
            className={`w-2 h-2 rounded-full ${
              marketStatus.active ? "bg-success animate-pulse" : "bg-muted-foreground"
            }`}
          />
          <span className={marketStatus.active ? "text-success font-medium" : "text-muted-foreground"}>
            {marketStatus.text}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        {ZONES.map((zone) => (
          <div key={zone.code} className="flex items-center gap-1.5">
            <span
              className={`font-semibold px-1.5 py-0.5 rounded text-[10px] ${
                zone.code === "PKT"
                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                  : "bg-navy-800 text-slate-300 border border-navy-700"
              }`}
            >
              {zone.code}
            </span>
            <span className="font-mono text-white tracking-wide">
              {formatZoneTime(zone.iana)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
